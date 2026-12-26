import Foundation
import Network

/// A small CONNECT proxy on this phone, for SoundCloud only. Some internet providers reset the connections to the
/// SoundCloud servers nearest to the user, while the same service answers from its servers in other regions. The
/// proxy takes the first message of the encrypted connection and offers it to one server after another until one
/// answers. The encryption stays between the app and SoundCloud: nothing is read or changed here.
/// Same thing on Android: RouteProxy.java. Pages and requests can be sent through it from iOS 17 on.
final class RouteProxy {
    static let shared = RouteProxy()
    static let domains = ["soundcloud.com", "sndcdn.com", "soundcloud.cloud"]

    // the content network behind all those names; any of its servers answers for any of them
    private static let poolHost = "secure.soundcloud.com"
    // public example networks in Korea, Hong Kong, Australia, Germany and Britain: "which servers would they get?"
    private static let regions = ["1.208.0.0/16", "1.64.0.0/16", "49.255.0.0/16", "91.0.0.0/16", "81.2.69.0/24"]
    private static let poolTTL: TimeInterval = 60 * 60
    fileprivate static let maxTries = 10

    // everything below is only touched on this queue
    fileprivate let queue = DispatchQueue(label: "eclipse.route")
    private var listener: NWListener?
    private var waiting: [(NWEndpoint.Port?) -> Void] = []
    private var tunnels: [ObjectIdentifier: RouteTunnel] = [:]
    // the server that answered last, per host name (only names under `domains` get here)
    fileprivate var good: [String: String] = [:]
    fileprivate var lastGood: String?
    private var pool: [String] = []
    private var poolAt = Date.distantPast
    private var poolWaiting: [([String]) -> Void] = []
    private var poolAnswers: [[String]] = []

    static func handles(_ host: String) -> Bool {
        let h = host.lowercased()
        return domains.contains { h == $0 || h.hasSuffix("." + $0) }
    }

    /// Starts it if it is not running; answers with its port on 127.0.0.1, nil when it cannot run.
    func start(_ done: @escaping (NWEndpoint.Port?) -> Void) {
        queue.async {
            if let l = self.listener, case .ready = l.state, let port = l.port { done(port); return }
            self.waiting.append(done)
            if self.waiting.count > 1 { return } // it is starting
            self.listener?.cancel()
            self.listener = nil
            let params = NWParameters.tcp
            params.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: .any)
            guard let l = try? NWListener(using: params) else { self.started(nil); return }
            self.listener = l
            l.stateUpdateHandler = { [weak self, weak l] state in
                guard let self = self, let l = l, self.listener === l else { return }
                switch state {
                case .ready: self.started(l.port)
                case .failed, .cancelled:
                    self.listener = nil
                    self.started(nil)
                default: break
                }
            }
            l.newConnectionHandler = { [weak self] connection in
                guard let self = self else { return }
                let tunnel = RouteTunnel(connection, self)
                let id = ObjectIdentifier(tunnel)
                self.tunnels[id] = tunnel
                tunnel.onClose = { [weak self] in self?.tunnels[id] = nil }
                tunnel.start()
            }
            l.start(queue: self.queue)
        }
    }

    private func started(_ port: NWEndpoint.Port?) {
        let asked = waiting
        waiting = []
        asked.forEach { $0(port) }
    }

    /// The service's servers in other regions, one of each in turn, so a blocked region costs one try, not four.
    fileprivate func otherServers(_ done: @escaping ([String]) -> Void) {
        if !pool.isEmpty && Date().timeIntervalSince(poolAt) < RouteProxy.poolTTL { done(pool); return }
        poolWaiting.append(done)
        if poolWaiting.count > 1 { return }
        let group = DispatchGroup()
        poolAnswers = [[String]](repeating: [], count: RouteProxy.regions.count)
        for (i, region) in RouteProxy.regions.enumerated() {
            guard let url = URL(string: "https://dns.google/resolve?name=\(RouteProxy.poolHost)&type=A&edns_client_subnet=\(region)") else { continue }
            group.enter()
            var request = URLRequest(url: url)
            request.timeoutInterval = 6
            URLSession.shared.dataTask(with: request) { data, _, _ in
                let ips = RouteProxy.addresses(data)
                self.queue.async {
                    self.poolAnswers[i] = ips
                    group.leave()
                }
            }.resume()
        }
        group.notify(queue: queue) {
            var mixed: [String] = []
            for i in 0..<4 {
                for a in self.poolAnswers where i < a.count && !mixed.contains(a[i]) { mixed.append(a[i]) }
            }
            if !mixed.isEmpty {
                self.pool = mixed
                self.poolAt = Date()
            }
            let asked = self.poolWaiting
            self.poolWaiting = []
            asked.forEach { $0(self.pool) }
        }
    }

    private static func addresses(_ data: Data?) -> [String] {
        guard let data = data,
              let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let answer = json["Answer"] as? [[String: Any]] else { return [] }
        return answer.compactMap { a in
            guard (a["type"] as? Int) == 1, let ip = a["data"] as? String, IPv4Address(ip) != nil else { return nil }
            return ip
        }
    }
}

/// One connection of the app through the proxy. Runs on RouteProxy's queue.
private final class RouteTunnel {
    var onClose: (() -> Void)?
    private let client: NWConnection
    private unowned let proxy: RouteProxy
    private var upstream: NWConnection?
    private var received = Data()
    private var host = ""
    private var hello = Data()
    private var tried: [String] = []
    private var attempt = 0
    private var closed = false

    init(_ client: NWConnection, _ proxy: RouteProxy) {
        self.client = client
        self.proxy = proxy
    }

    func start() {
        client.stateUpdateHandler = { [weak self] state in
            switch state {
            case .failed, .cancelled: self?.close()
            default: break
            }
        }
        client.start(queue: proxy.queue)
        readHead()
    }

    private func close() {
        guard !closed else { return }
        closed = true
        attempt += 1
        client.cancel()
        upstream?.cancel()
        onClose?()
    }

    private func readMore(_ next: @escaping () -> Void) {
        client.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, ended, error in
            guard let self = self, !self.closed else { return }
            if let data = data, !data.isEmpty {
                self.received.append(data)
                next()
            } else if ended || error != nil {
                self.close()
            } else {
                next()
            }
        }
    }

    // "CONNECT host:443 HTTP/1.1", then headers, then an empty line
    private func readHead() {
        guard let end = received.range(of: Data("\r\n\r\n".utf8)) else {
            if received.count > 8192 { close() } else { readMore { [weak self] in self?.readHead() } }
            return
        }
        let head = String(decoding: received.subdata(in: received.startIndex..<end.lowerBound), as: UTF8.self)
        received = received.subdata(in: end.upperBound..<received.endIndex)
        let ask = (head.components(separatedBy: "\r\n").first ?? "").components(separatedBy: " ")
        let target = ask.count > 1 ? ask[1] : ""
        // other apps can reach a port on 127.0.0.1 too: it leads to SoundCloud and nowhere else
        guard ask.first == "CONNECT", target.hasSuffix(":443"), RouteProxy.handles(String(target.dropLast(4))) else {
            client.send(content: Data("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8),
                        completion: .contentProcessed { [weak self] _ in self?.close() })
            return
        }
        host = String(target.dropLast(4)).lowercased()
        client.send(content: Data("HTTP/1.1 200 Connection established\r\n\r\n".utf8), completion: .contentProcessed { [weak self] error in
            if error != nil { self?.close() }
        })
        readHello()
    }

    // the first TLS record: 5 bytes that say how long it is, then its content
    private func readHello() {
        let bytes = [UInt8](received.prefix(5))
        if bytes.count == 5 {
            let length = Int(bytes[3]) << 8 | Int(bytes[4])
            guard bytes[0] == 0x16, length <= 16640 else { close(); return }
            if received.count >= 5 + length {
                hello = received
                received = Data()
                firstTry()
                return
            }
        }
        readMore { [weak self] in self?.readHello() }
    }

    private func firstTry() {
        // where another SoundCloud name was blocked and answered elsewhere, start there
        guard let known = proxy.good[host] ?? proxy.lastGood else { tryOwn(); return }
        connect(known) { [weak self] ok in
            guard let self = self else { return }
            if ok { self.proxy.good[self.host] = known; return }
            self.proxy.good[self.host] = nil
            if self.proxy.lastGood == known { self.proxy.lastGood = nil }
            self.tryOwn()
        }
    }

    // the address the phone itself would use
    private func tryOwn() {
        connect(host) { [weak self] ok in
            guard let self = self else { return }
            if ok { self.proxy.good[self.host] = self.host; return }
            self.proxy.otherServers { [weak self] servers in self?.tryNext(servers) }
        }
    }

    private func tryNext(_ servers: [String]) {
        guard !closed else { return }
        guard tried.count < RouteProxy.maxTries, let ip = servers.first(where: { !tried.contains($0) }) else { close(); return }
        connect(ip) { [weak self] ok in
            guard let self = self else { return }
            if ok {
                self.proxy.good[self.host] = ip
                self.proxy.lastGood = ip
            } else {
                self.tryNext(servers)
            }
        }
    }

    /// One server: it is taken only when it answers the first message with a handshake of its own.
    private func connect(_ address: String, _ done: @escaping (Bool) -> Void) {
        guard !closed else { return }
        tried.append(address)
        attempt += 1
        let mine = attempt
        let server = NWConnection(host: NWEndpoint.Host(address), port: 443, using: .tcp)
        upstream = server
        let failed: () -> Void = { [weak self] in
            guard let self = self, !self.closed, self.attempt == mine else { return }
            self.attempt += 1
            server.cancel()
            done(false)
        }
        server.stateUpdateHandler = { [weak self] state in
            guard let self = self else { return }
            switch state {
            case .ready:
                guard !self.closed, self.attempt == mine else { return }
                server.send(content: self.hello, completion: .contentProcessed { error in
                    if error != nil { failed() }
                })
                server.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, _, _ in
                    guard let self = self, !self.closed, self.attempt == mine else { return }
                    guard let data = data, data.first == 0x16 else { failed(); return }
                    self.attempt += 1 // the timer below no longer counts
                    done(true)
                    self.client.send(content: data, completion: .contentProcessed { [weak self] error in
                        guard let self = self else { return }
                        if error != nil { self.close(); return }
                        self.pump(server, self.client)
                    })
                    self.pump(self.client, server)
                }
            case .waiting, .failed:
                // once it is the chosen one, a failure ends the tunnel (pump sees it)
                failed()
            default: break
            }
        }
        server.start(queue: proxy.queue)
        proxy.queue.asyncAfter(deadline: .now() + 6) { failed() }
    }

    private func pump(_ from: NWConnection, _ to: NWConnection) {
        from.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, ended, error in
            guard let self = self, !self.closed else { return }
            let last = ended || error != nil
            guard let data = data, !data.isEmpty else {
                if last { self.close() } else { self.pump(from, to) }
                return
            }
            to.send(content: data, completion: .contentProcessed { [weak self] sendError in
                guard let self = self else { return }
                if last || sendError != nil { self.close() } else { self.pump(from, to) }
            })
        }
    }
}

@available(iOS 17.0, *)
extension RouteProxy {
    /// For a web view's data store or a URLSession: SoundCloud's names go through the proxy, everything else does not.
    static func configuration(port: NWEndpoint.Port) -> ProxyConfiguration {
        var proxy = ProxyConfiguration(httpCONNECTProxy: NWEndpoint.hostPort(host: "127.0.0.1", port: port))
        proxy.matchDomains = domains
        return proxy
    }
}

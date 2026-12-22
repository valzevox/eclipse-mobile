import UIKit
import AVFoundation
import WebKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Music app: keep playing with the screen locked or the app in the background,
        // and ignore the silent switch. The session is not activated here: that would stop other
        // apps' audio the moment Eclipse opens; WebKit activates it when a song starts.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [])
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        try? AVAudioSession.sharedInstance().setActive(true)
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // the lyrics Live Activity can't follow the song once the app is gone
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) { LyricsActivity.shared.endAllBeforeExit() }
        #endif
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}


// Eclipse's web view. WebKit has a (private) preference that mutes a page's audio while the page
// is hidden: playback keeps "running" and shows on the lock screen, but nothing is audible once the
// app is backgrounded or the phone is locked. Turn it off, if this iOS version has it.
class EclipseBridgeViewController: CAPBridgeViewController {
    override open func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let config = super.webViewConfiguration(for: instanceConfiguration)
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        if config.preferences.responds(to: NSSelectorFromString("_setRequiresPageVisibilityToPlayAudio:")) {
            config.preferences.setValue(false, forKey: "requiresPageVisibilityToPlayAudio")
        }
        return config
    }

    // plugins that live in the app itself (not in an npm package) are registered by hand
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(EclipseLiveActivityPlugin())
        bridge?.registerPluginInstance(EclipseAudioSessionPlugin())
        bridge?.registerPluginInstance(EclipseMediaControlsPlugin())
    }
}

// Another app's sound (a call, Siri, a video) interrupting Eclipse: the page (mobile/audio-interruption.js) is
// told when it starts and when it ends, and whether iOS says to play again, so a song that was playing starts
// again like it does in Spotify (#26). Paused in the background the app is suspended soon after; iOS wakes it
// for the end of the interruption, and a short background task keeps it awake until the page has asked the
// song to play again (or a lock screen play has arrived).
@objc(EclipseAudioSessionPlugin)
public class EclipseAudioSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EclipseAudioSessionPlugin"
    public let jsName = "EclipseAudioSession"
    public let pluginMethods: [CAPPluginMethod] = []
    private var awake: UIBackgroundTaskIdentifier = .invalid
    private var awakeEnd: DispatchWorkItem?

    override public func load() {
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            guard let self = self,
                  let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
            switch type {
            case .began:
                self.notifyListeners("interruption", data: ["type": "began"])
            case .ended:
                let opts = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
                self.stayAwake(seconds: 20)
                self.notifyListeners("interruption", data: ["type": "ended", "shouldResume": opts.contains(.shouldResume)])
            @unknown default:
                break
            }
        }
    }

    // once the song plays again iOS keeps the app running by itself; this only bridges the moment until then
    private func stayAwake(seconds: Double) {
        if awake == .invalid {
            awake = UIApplication.shared.beginBackgroundTask(withName: "EclipseInterruptionEnd") { [weak self] in self?.endAwake() }
        }
        awakeEnd?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.endAwake() }
        awakeEnd = work
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work)
    }

    private func endAwake() {
        awakeEnd?.cancel()
        awakeEnd = nil
        guard awake != .invalid else { return }
        UIApplication.shared.endBackgroundTask(awake)
        awake = .invalid
    }
}

@objc(EclipseMediaControlsPlugin)
public class EclipseMediaControlsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EclipseMediaControlsPlugin"
    public let jsName = "MediaControls"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openGoogleLogin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSpotifyLogin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSoundcloudLogin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fetchWithCookie", returnType: CAPPluginReturnPromise)
    ]

    // Same answers as Android (MediaControlsPlugin): Spotify { success, cookie: <sp_dc> }, SoundCloud { success, token }.
    // The sign-in page runs in its own throw-away web view store, so nothing of it stays on the phone.
    @objc func openSpotifyLogin(_ call: CAPPluginCall) {
        presentCookieLogin(call, title: "Spotify",
                           start: "https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F",
                           domain: "spotify.com", cookie: "sp_dc", key: "cookie")
    }

    @objc func openSoundcloudLogin(_ call: CAPPluginCall) {
        presentCookieLogin(call, title: "SoundCloud", start: "https://soundcloud.com/signin",
                           domain: "soundcloud.com", cookie: "oauth_token", key: "token")
    }

    private func presentCookieLogin(_ call: CAPPluginCall, title: String, start: String, domain: String, cookie: String, key: String) {
        DispatchQueue.main.async {
            guard var top = self.bridge?.viewController else {
                call.resolve(["success": false, "error": "No root view controller"])
                return
            }
            while let p = top.presentedViewController { top = p }
            let vc = CookieLoginViewController(title: title, start: start, domain: domain, cookie: cookie, key: key) { result in
                call.resolve(result)
            }
            let nav = UINavigationController(rootViewController: vc)
            nav.modalPresentationStyle = .fullScreen
            top.present(nav, animated: true)
        }
    }

    // Same contract as Android (MediaControlsPlugin.fetchWithCookie): method, headers and body as given,
    // answer { status, body, url, headers, setCookies }. It used to send every request as a POST.
    @objc func fetchWithCookie(_ call: CAPPluginCall) {
        guard let urlStr = call.getString("url"), let url = URL(string: urlStr) else {
            call.reject("Missing url")
            return
        }
        let method = (call.getString("method") ?? "GET").uppercased()
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 20
        req.httpShouldHandleCookies = false // only the Cookie header we pass, never the shared jar
        if let headers = call.getObject("headers") {
            for (k, v) in headers { req.setValue("\(v)", forHTTPHeaderField: k) }
        }
        if method != "GET" && method != "HEAD" {
            req.httpBody = (call.getString("body") ?? "").data(using: .utf8)
        }
        EclipseMediaControlsPlugin.session.dataTask(with: req) { data, resp, err in
            if let err = err {
                call.reject(err.localizedDescription)
                return
            }
            let http = resp as? HTTPURLResponse
            var headers: [String: String] = [:]
            var setCookies: [String] = []
            for (k, v) in http?.allHeaderFields ?? [:] {
                let key = "\(k)"
                if key.lowercased() == "set-cookie" { continue }
                headers[key] = "\(v)"
            }
            if let http = http, let fields = http.allHeaderFields as? [String: String], let u = http.url {
                for c in HTTPCookie.cookies(withResponseHeaderFields: fields, for: u) {
                    setCookies.append("\(c.name)=\(c.value); Domain=\(c.domain)")
                }
            }
            let body = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            call.resolve([
                "status": http?.statusCode ?? 0,
                "body": body,
                "url": http?.url?.absoluteString ?? urlStr,
                "headers": headers,
                "setCookies": setCookies
            ])
        }.resume()
    }

    private static let session: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpShouldSetCookies = false
        cfg.httpCookieAcceptPolicy = .never
        return URLSession(configuration: cfg)
    }()

    @objc func openGoogleLogin(_ call: CAPPluginCall) {
        let fresh = call.getBool("freshSession") ?? false
        DispatchQueue.main.async {
            guard var top = self.bridge?.viewController else {
                call.resolve(["success": false, "error": "No root view controller"])
                return
            }
            // present on whatever is on screen (presenting on a controller that already shows something did nothing)
            while let p = top.presentedViewController { top = p }
            let present = {
                let loginVC = GoogleLoginViewController { result in call.resolve(result) }
                let nav = UINavigationController(rootViewController: loginVC)
                nav.modalPresentationStyle = .fullScreen
                top.present(nav, animated: true)
            }
            guard fresh else { present(); return }
            // signing in with another account: forget the previous Google session in the sign-in web view
            let store = WKWebsiteDataStore.default()
            store.fetchDataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes()) { records in
                let ours = records.filter { r in
                    let n = r.displayName.lowercased()
                    return n.contains("google") || n.contains("youtube") || n.contains("gstatic")
                }
                store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: ours) {
                    DispatchQueue.main.async { present() }
                }
            }
        }
    }
}

private final class GoogleLoginViewController: UIViewController, WKNavigationDelegate {
    private var webView: WKWebView!
    private let completion: ([String: Any]) -> Void
    private var completed = false

    init(completion: @escaping ([String: Any]) -> Void) {
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "YouTube Sign In"
        navigationItem.leftBarButtonItem = UIBarButtonItem(
            barButtonSystemItem: .cancel,
            target: self,
            action: #selector(cancelTapped)
        )

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        if let url = URL(string: "https://accounts.google.com/ServiceLogin?service=youtube&continue=https://music.youtube.com") {
            webView.load(URLRequest(url: url))
        }
    }

    @objc private func cancelTapped() {
        finish(with: ["success": false, "error": "Login cancelled"])
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let host = webView.url?.host?.lowercased(),
              host.contains("music.youtube.com") || host == "www.youtube.com" else {
            return
        }
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies { [weak self] cookies in
            guard let self = self else { return }
            // youtube.com only: google.com has cookies of the same names (SID, SAPISID…) with other values
            let ytCookies = cookies.filter { $0.domain.lowercased().hasSuffix("youtube.com") }
            let hasSapisid = ytCookies.contains {
                $0.name == "SAPISID" || $0.name == "__Secure-1PAPISID" || $0.name == "__Secure-3PAPISID"
            }
            guard hasSapisid else { return }
            let header = ytCookies.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
            self.finish(with: ["success": true, "cookie": header])
        }
    }

    private func finish(with result: [String: Any]) {
        guard !completed else { return }
        completed = true
        DispatchQueue.main.async {
            self.dismiss(animated: true) {
                self.completion(result)
            }
        }
    }
}

// A sign-in page that is done once the site has set one cookie (Spotify's sp_dc, SoundCloud's oauth_token).
private final class CookieLoginViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!
    private let startURL: String
    private let domain: String
    private let cookieName: String
    private let resultKey: String
    private let completion: ([String: Any]) -> Void
    private var completed = false
    private var timer: Timer?

    init(title: String, start: String, domain: String, cookie: String, key: String, completion: @escaping ([String: Any]) -> Void) {
        self.startURL = start
        self.domain = domain
        self.cookieName = cookie
        self.resultKey = key
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
        self.title = title
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancelTapped))
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        if let url = URL(string: startURL) { webView.load(URLRequest(url: url)) }
        // some sign-ins finish without a page load the delegate sees (scripted redirects): look every second too
        timer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in self?.checkCookie() }
    }

    // "Continue with Google / Facebook / Apple" opens a new window that reports back to this page (window.opener).
    // Loading it in this page instead broke that and left a white page (same bug as Android's, fixed there with a
    // real child window): give it its own web view on top, with the configuration WebKit hands us (same store),
    // and take it away when the site closes it.
    private var popups: [WKWebView] = []

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        let popup = WKWebView(frame: .zero, configuration: configuration)
        popup.navigationDelegate = self
        popup.uiDelegate = self
        popup.customUserAgent = webView.customUserAgent
        popup.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(popup)
        NSLayoutConstraint.activate([
            popup.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            popup.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            popup.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            popup.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        popups.append(popup)
        return popup
    }

    func webViewDidClose(_ webView: WKWebView) {
        guard let i = popups.firstIndex(of: webView) else { return }
        popups.remove(at: i)
        webView.stopLoading()
        webView.removeFromSuperview()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        checkCookie()
    }

    private func checkCookie() {
        guard !completed, let store = webView?.configuration.websiteDataStore.httpCookieStore else { return }
        store.getAllCookies { [weak self] cookies in
            guard let self = self, !self.completed else { return }
            let hit = cookies.first { $0.name == self.cookieName && $0.domain.lowercased().hasSuffix(self.domain) && $0.value.count >= 20 }
            guard let value = hit?.value else { return }
            self.finish(with: ["success": true, self.resultKey: value])
        }
    }

    @objc private func cancelTapped() {
        // a Google / Facebook window on top: close only that one, like Back on Android
        if let top = popups.last { webViewDidClose(top); return }
        finish(with: ["success": false, "cancelled": true, "error": "Sign-in cancelled"])
    }

    private func finish(with result: [String: Any]) {
        guard !completed else { return }
        completed = true
        popups.forEach { $0.removeFromSuperview() }
        popups.removeAll()
        timer?.invalidate()
        timer = nil
        DispatchQueue.main.async {
            self.dismiss(animated: true) { self.completion(result) }
        }
    }
}

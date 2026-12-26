import Foundation
import UIKit
import Capacitor
#if canImport(WidgetKit)
import WidgetKit
#endif
#if canImport(ActivityKit)
import ActivityKit
#endif

// Lyrics on the lock screen and in the Dynamic Island. The page (mobile/live-activity.js) sends the song,
// its synced lyrics and every play/pause/seek; the line timing runs here, so the Live Activity keeps up
// with the song in the background without the web view having to send each line.
@objc(EclipseLiveActivityPlugin)
public class EclipseLiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EclipseLiveActivityPlugin"
    public let jsName = "EclipseLiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTrack", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLyrics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPlayback", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        // an activity left over from the last run (the app was closed) would otherwise sit there frozen
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) { DispatchQueue.main.async { LyricsActivity.shared.endAll() } }
        #endif
        // the buttons in the Dynamic Island (EclipsePlayerIntent): play / pause, next, previous, shuffle
        NotificationCenter.default.addObserver(forName: Notification.Name("EclipsePlayerAction"), object: nil, queue: .main) { [weak self] note in
            guard let action = note.userInfo?["action"] as? String else { return }
            self?.notifyListeners("action", data: ["action": action])
        }
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            call.resolve(["available": ActivityAuthorizationInfo().areActivitiesEnabled])
            return
        }
        #endif
        call.resolve(["available": false])
    }

    @objc func setTrack(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let id = call.getString("id") ?? ""
            let title = call.getString("title") ?? ""
            let artist = call.getString("artist") ?? ""
            let artwork = call.getString("artwork") ?? ""
            DispatchQueue.main.async { LyricsActivity.shared.setTrack(id: id, title: title, artist: artist, artworkURL: artwork) }
        }
        #endif
        call.resolve()
    }

    @objc func setLyrics(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let id = call.getString("id") ?? ""
            let json = call.getString("lines") ?? "[]"
            DispatchQueue.main.async { LyricsActivity.shared.setLyrics(id: id, json: json) }
        }
        #endif
        call.resolve()
    }

    @objc func setPlayback(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let id = call.getString("id") ?? ""
            let playing = call.getBool("playing") ?? false
            let position = call.getDouble("position") ?? 0
            let rate = call.getDouble("rate") ?? 1
            let duration = call.getDouble("duration") ?? 0
            let shuffle = call.getBool("shuffle") ?? false
            let compactMode = call.getString("compactMode") == "lyric" ? "lyric" : "wave"
            DispatchQueue.main.async {
                LyricsActivity.shared.setPlayback(id: id, playing: playing, position: position, rate: rate, duration: duration, shuffle: shuffle, compactMode: compactMode)
            }
        }
        #endif
        call.resolve()
    }

    @objc func stop(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) { DispatchQueue.main.async { LyricsActivity.shared.endAll() } }
        #endif
        call.resolve()
    }
}

#if canImport(ActivityKit)
// Everything below runs on the main thread.
@available(iOS 16.2, *)
final class LyricsActivity {
    static let shared = LyricsActivity()
    typealias State = EclipseLyricsAttributes.ContentState

    private struct Line: Decodable { let t: Double; let x: String }

    private var activity: Activity<EclipseLyricsAttributes>?
    private var trackId = ""
    private var title = ""
    private var artist = ""
    private var artworkURL = ""
    private var artwork: Data?
    private var lines: [Line] = []
    private var playing = false
    private var anchorPosition = 0.0
    private var anchorTime = Date()
    private var rate = 1.0
    private var duration = 0.0
    private var shuffle = false
    private var compactMode = "wave"
    private var shown: State?
    private struct PendingPlayback {
        let playing: Bool; let position: Double; let rate: Double; let duration: Double; let shuffle: Bool; let compactMode: String
    }
    private var nextLine: DispatchWorkItem?
    private var idleEnd: DispatchWorkItem?
    private var pendingPlayback: [String: PendingPlayback] = [:]
    private var dismissedTrackId: String?
    private var updateChain: Task<Void, Never>?

    func setTrack(id: String, title: String, artist: String, artworkURL: String) {
        if id != trackId {
            dismissedTrackId = nil
            nextLine?.cancel(); nextLine = nil
            lines = []
            playing = false
            anchorPosition = 0
            anchorTime = Date()
            duration = 0
            artwork = nil
            self.artworkURL = ""
            shown = nil
        }
        trackId = id
        self.title = String(title.prefix(80))
        self.artist = String(artist.prefix(60))
        if !artworkURL.isEmpty && artworkURL != self.artworkURL {
            self.artworkURL = artworkURL
            artwork = nil
            loadArtwork(artworkURL, for: id)
        }
        if let pp = pendingPlayback.removeValue(forKey: id) {
            self.playing = pp.playing
            anchorPosition = max(0, pp.position)
            anchorTime = Date()
            self.rate = pp.rate > 0 ? pp.rate : 1
            self.duration = pp.duration.isFinite && pp.duration > 0 ? pp.duration : 0
            self.shuffle = pp.shuffle
            self.compactMode = pp.compactMode
        }
        refresh()
    }

    func setLyrics(id: String, json: String) {
        guard id == trackId else { return }
        let parsed = (try? JSONDecoder().decode([Line].self, from: Data(json.utf8))) ?? []
        lines = parsed.filter { $0.t >= 0 && !$0.x.isEmpty }.sorted { $0.t < $1.t }
        refresh()
    }

    func setPlayback(id: String, playing: Bool, position: Double, rate: Double, duration: Double, shuffle: Bool, compactMode: String = "wave") {
        if !id.isEmpty && id != trackId {
            if pendingPlayback.count >= 4 { pendingPlayback.removeAll() }
            pendingPlayback[id] = PendingPlayback(playing: playing, position: position, rate: rate, duration: duration, shuffle: shuffle, compactMode: compactMode)
            return
        }
        self.playing = playing
        anchorPosition = max(0, position)
        anchorTime = Date()
        self.rate = rate > 0 ? rate : 1
        self.duration = duration.isFinite && duration > 0 ? duration : 0
        self.shuffle = shuffle
        self.compactMode = compactMode
        // a long pause ends the activity, so it doesn't stay on the lock screen all night
        idleEnd?.cancel()
        if !playing {
            let work = DispatchWorkItem { [weak self] in self?.endAll() }
            idleEnd = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 20 * 60, execute: work)
        }
        refresh()
    }

    func endAll() {
        nextLine?.cancel()
        idleEnd?.cancel()
        activity = nil
        shown = nil
        for a in Activity<EclipseLyricsAttributes>.activities {
            Task { await a.end(nil, dismissalPolicy: .immediate) }
        }
    }

    // the app is closing: end the activity before it goes (otherwise it stays on the lock screen, frozen)
    func endAllBeforeExit() {
        let done = DispatchSemaphore(value: 0)
        Task.detached {
            for a in Activity<EclipseLyricsAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
            done.signal()
        }
        _ = done.wait(timeout: .now() + 1.5)
    }

    private func position() -> Double {
        playing ? anchorPosition + Date().timeIntervalSince(anchorTime) * rate : anchorPosition
    }

    private func refresh() {
        nextLine?.cancel()
        // while playing, the progress bar runs from when the song was at 0:00
        let start = playing && duration > 0 ? anchorTime.addingTimeInterval(-anchorPosition / rate) : nil
        push(State(title: title, artist: artist, line: "", next: "",
                   playing: playing, artwork: artwork, duration: duration, position: min(anchorPosition, duration > 0 ? duration : anchorPosition),
                   start: start, shuffle: shuffle, compactMode: compactMode))
        let bid = Bundle.main.bundleIdentifier ?? "com.valzevox.eclipsemobile"
        if let ud = UserDefaults(suiteName: "group.\(bid)") {
            ud.set(title, forKey: "np_title")
            ud.set(artist, forKey: "np_artist")
            ud.set(playing, forKey: "np_playing")
            ud.set(artwork, forKey: "np_artwork")
        }
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadTimelines(ofKind: "EclipseNowPlayingWidget")
        #endif
    }

    private func push(_ state: State) {
        if state == shown { return }
        let content = ActivityContent(state: state, staleDate: nil)
        if let a = activity, a.activityState == .active || a.activityState == .stale {
            shown = state
            let prev = updateChain
            updateChain = Task {
                await prev?.value
                await a.update(content)
            }
            return
        }
        if let a = activity, a.activityState == .dismissed {
            dismissedTrackId = trackId
        }
        activity = nil
        // only while something plays, and iOS only allows starting one while Eclipse is open
        guard dismissedTrackId != trackId, playing, !title.isEmpty, UIApplication.shared.applicationState == .active,
              ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        do {
            activity = try Activity.request(attributes: EclipseLyricsAttributes(), content: content, pushType: nil)
            shown = state
        } catch {
            activity = nil
        }
    }

    private func loadArtwork(_ url: String, for id: String) {
        guard let u = URL(string: url), u.scheme == "https" else { return }
        URLSession.shared.dataTask(with: URLRequest(url: u, timeoutInterval: 10)) { data, _, _ in
            guard let data = data, let image = UIImage(data: data), let thumb = Self.thumbnail(image) else { return }
            DispatchQueue.main.async {
                guard self.trackId == id else { return }
                self.artwork = thumb
                self.refresh()
            }
        }.resume()
    }

    // a small square JPEG: ActivityKit allows 4 KB for the whole activity, text included
    static func thumbnail(_ image: UIImage) -> Data? {
        let w = image.size.width, h = image.size.height
        guard w > 0, h > 0 else { return nil }
        // YouTube's 4:3 thumbnails are a 16:9 picture with black bars above and below
        let contentHeight = abs(w / h - 4.0 / 3.0) < 0.05 ? w * 9 / 16 : h
        let side = min(w, contentHeight)
        let crop = CGRect(x: (w - side) / 2, y: (h - side) / 2, width: side, height: side)
        let target: CGFloat = 56
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let scaled = UIGraphicsImageRenderer(size: CGSize(width: target, height: target), format: format).image { _ in
            let k = target / side
            image.draw(in: CGRect(x: -crop.minX * k, y: -crop.minY * k, width: w * k, height: h * k))
        }
        for quality in [0.55, 0.4, 0.28, 0.18] {
            if let data = scaled.jpegData(compressionQuality: CGFloat(quality)), data.count <= 1700 { return data }
        }
        return nil
    }
}
#endif

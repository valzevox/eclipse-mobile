import UIKit
import AVFoundation
import MediaPlayer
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
        bridge?.registerPluginInstance(EclipseAudioEffectsPlugin())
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

@objc(EclipseAudioEffectsPlugin)
public class EclipseAudioEffectsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EclipseAudioEffectsPlugin"
    public let jsName = "EclipseAudioEffects"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setEnabled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBandGain", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBands", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBassBoost", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setReverbPreset", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reset", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "playUrl", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getPosition", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private let engine = AVAudioEngine()
    private let playerNode = AVAudioPlayerNode()
    private let eq = AVAudioUnitEQ(numberOfBands: 11)
    private let reverb = AVAudioUnitReverb()
    private var currentFile: AVAudioFile?
    private let frequencies: [Float] = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]

    override public func load() {
        for (idx, freq) in frequencies.enumerated() {
            let band = eq.bands[idx]
            band.filterType = .parametric
            band.frequency = freq
            band.bandwidth = 1.0
            band.gain = 0
            band.bypass = false
        }
        let bass = eq.bands[10]
        bass.filterType = .lowShelf
        bass.frequency = 80
        bass.gain = 0
        bass.bypass = true
        eq.bypass = true
        reverb.wetDryMix = 0
        engine.attach(playerNode)
        engine.attach(eq)
        engine.attach(reverb)
        engine.connect(playerNode, to: eq, format: nil)
        engine.connect(eq, to: reverb, format: nil)
        engine.connect(reverb, to: engine.mainMixerNode, format: nil)
    }

    @objc func setEnabled(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        eq.bypass = !enabled
        call.resolve(["enabled": !eq.bypass])
    }

    @objc func setBandGain(_ call: CAPPluginCall) {
        let idx = call.getInt("band") ?? -1
        guard idx >= 0 && idx < frequencies.count else {
            call.reject("Invalid band index")
            return
        }
        let gain = max(-12.0, min(12.0, Float(call.getDouble("gainDb") ?? 0)))
        eq.bands[idx].gain = gain
        call.resolve(["band": idx, "gainDb": gain])
    }

    @objc func setBands(_ call: CAPPluginCall) {
        let gains = call.getArray("gains", Double.self) ?? []
        for (idx, val) in gains.prefix(frequencies.count).enumerated() {
            eq.bands[idx].gain = max(-12.0, min(12.0, Float(val)))
        }
        call.resolve()
    }

    @objc func setBassBoost(_ call: CAPPluginCall) {
        let gainDb: Float
        if let g = call.getDouble("gainDb") {
            gainDb = max(0, min(12.0, Float(g)))
        } else {
            let strength = max(0, min(1000.0, Float(call.getDouble("strength") ?? 0)))
            gainDb = (strength / 1000.0) * 12.0
        }
        eq.bands[10].gain = gainDb
        eq.bands[10].bypass = gainDb <= 0.01
        call.resolve(["gainDb": gainDb])
    }

    @objc func setReverbPreset(_ call: CAPPluginCall) {
        let preset = max(0, min(6, call.getInt("preset", 0)))
        let map: [Int: AVAudioUnitReverbPreset] = [
            1: .smallRoom, 2: .mediumRoom, 3: .largeRoom,
            4: .mediumHall, 5: .largeHall, 6: .plate
        ]
        if let p = map[preset] {
            reverb.loadFactoryPreset(p)
            reverb.wetDryMix = 35
        } else {
            reverb.wetDryMix = 0
        }
        call.resolve(["preset": preset])
    }

    @objc func reset(_ call: CAPPluginCall) {
        for i in 0..<frequencies.count {
            eq.bands[i].gain = 0
        }
        eq.bands[10].gain = 0
        eq.bands[10].bypass = true
        eq.bypass = true
        reverb.wetDryMix = 0
        call.resolve()
    }

    @objc func playUrl(_ call: CAPPluginCall) {
        guard let urlStr = call.getString("url"), let url = URL(string: urlStr) else {
            call.reject("Missing url")
            return
        }
        let startPlayback: (URL) -> Void = { [weak self] localUrl in
            guard let self = self else { return }
            do {
                let file = try AVAudioFile(forReading: localUrl)
                self.currentFile = file
                self.playerNode.stop()
                self.engine.disconnectNodeOutput(self.playerNode)
                self.engine.connect(self.playerNode, to: self.eq, format: file.processingFormat)
                try? AVAudioSession.sharedInstance().setActive(true)
                if !self.engine.isRunning {
                    try self.engine.start()
                }
                self.playerNode.scheduleFile(file, at: nil, completionHandler: nil)
                self.playerNode.play()
                call.resolve(["playing": true])
            } catch {
                call.reject("AVAudioEngine play failed: \(error.localizedDescription)")
            }
        }
        if url.isFileURL {
            startPlayback(url)
        } else {
            URLSession.shared.downloadTask(with: url) { tempUrl, _, err in
                if let err = err {
                    call.reject("Download failed: \(err.localizedDescription)")
                    return
                }
                guard let tempUrl = tempUrl else {
                    call.reject("No temp file")
                    return
                }
                let m4aUrl = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a")
                try? FileManager.default.removeItem(at: m4aUrl)
                do {
                    try FileManager.default.moveItem(at: tempUrl, to: m4aUrl)
                    startPlayback(m4aUrl)
                } catch {
                    call.reject("Move temp file failed: \(error.localizedDescription)")
                }
            }.resume()
        }
    }

    @objc func pause(_ call: CAPPluginCall) {
        playerNode.pause()
        call.resolve()
    }

    @objc func resume(_ call: CAPPluginCall) {
        try? AVAudioSession.sharedInstance().setActive(true)
        if !engine.isRunning { try? engine.start() }
        playerNode.play()
        call.resolve()
    }

    @objc func seek(_ call: CAPPluginCall) {
        let time = max(0, call.getDouble("time") ?? 0)
        guard let file = currentFile else { call.resolve(); return }
        let sr = file.processingFormat.sampleRate
        let startFrame = AVAudioFramePosition(time * sr)
        let totalFrames = file.length
        guard startFrame < totalFrames else { call.resolve(); return }
        let remaining = AVAudioFrameCount(totalFrames - startFrame)
        let wasPlaying = playerNode.isPlaying
        playerNode.stop()
        playerNode.scheduleSegment(file, startingFrame: startFrame, frameCount: remaining, at: nil) { [weak self] in
            DispatchQueue.main.async { self?.notifyListeners("ended", data: [:]) }
        }
        if wasPlaying {
            if !engine.isRunning { try? engine.start() }
            playerNode.play()
        }
        call.resolve(["time": time])
    }

    @objc func getPosition(_ call: CAPPluginCall) {
        guard let file = currentFile,
              let nodeTime = playerNode.lastRenderTime,
              let playerTime = playerNode.playerTime(forNodeTime: nodeTime) else {
            call.resolve(["currentTime": 0, "duration": 0])
            return
        }
        let sr = file.processingFormat.sampleRate
        let cur = Double(playerTime.sampleTime) / sr
        let dur = Double(file.length) / sr
        call.resolve(["currentTime": max(0, cur), "duration": max(0, dur)])
    }

    @objc func stop(_ call: CAPPluginCall) {
        playerNode.stop()
        call.resolve()
    }
}

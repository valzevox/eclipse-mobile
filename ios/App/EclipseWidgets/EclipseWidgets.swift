import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// The Live Activity: the song, its progress and the line being sung, on the lock screen and in the
// Dynamic Island, where long-pressing opens a small player (buttons need iOS 17).
// The app keeps it up to date (App/LyricsLiveActivity.swift); this only draws it.
@main
struct EclipseWidgets: WidgetBundle {
    var body: some Widget {
        EclipseLyricsLiveActivity()
        if #available(iOS 17.0, *) {
            EclipseNowPlayingWidget()
        }
        if #available(iOS 18.0, *) {
            EclipsePlayPauseControl()
        }
    }
}

private let pink = Color(red: 1.0, green: 0.31, blue: 0.64)
private let violet = Color(red: 0.55, green: 0.36, blue: 0.96)

struct EclipseLyricsLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: EclipseLyricsAttributes.self) { context in
            LockScreenLyrics(state: context.state)
                .activityBackgroundTint(Color.black.opacity(0.5))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let state = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Artwork(data: state.artwork, size: 50, radius: 12)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    PlayingMark(playing: state.playing, size: 17)
                        .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(state.title)
                            .font(.system(size: 15, weight: .semibold))
                            .lineLimit(1)
                        Text(state.artist)
                            .font(.system(size: 13))
                            .foregroundColor(.white.opacity(0.6))
                            .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        if !state.line.isEmpty {
                            Text(state.line)
                                .font(.system(size: 15, weight: .semibold, design: .rounded))
                                .foregroundColor(.white.opacity(0.85))
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .contentTransition(.opacity)
                        }
                        SongProgress(state: state)
                        if #available(iOS 17.0, *) {
                            PlayerButtons(state: state)
                        }
                    }
                    .padding(.horizontal, 6)
                    .padding(.top, 4)
                }
            } compactLeading: {
                Artwork(data: state.artwork, size: 24, radius: 7)
            } compactTrailing: {
                if state.compactMode == "lyric" && !state.line.isEmpty {
                    Text(state.line)
                        .font(.caption2.weight(.medium))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                        .frame(maxWidth: 72, alignment: .trailing)
                } else {
                    PlayingMark(playing: state.playing, size: 14)
                }
            } minimal: {
                Artwork(data: state.artwork, size: 24, radius: 12)
            }
            .keylineTint(pink)
        }
    }
}

private func eclipseSharedDefaults() -> UserDefaults {
    if let explicit = Bundle.main.object(forInfoDictionaryKey: "EclipseAppGroup") as? String, !explicit.isEmpty,
       let ud = UserDefaults(suiteName: explicit) {
        return ud
    }
    let bid = Bundle.main.bundleIdentifier ?? "com.valzevox.eclipsemobile"
    let base = bid.hasSuffix(".EclipseWidgets") ? String(bid.dropLast(".EclipseWidgets".count)) : bid
    return UserDefaults(suiteName: "group.\(base)") ?? .standard
}

struct NowPlayingEntry: TimelineEntry {
    let date: Date
    let title: String
    let artist: String
    let playing: Bool
    let artwork: Data?
}

struct NowPlayingProvider: TimelineProvider {
    func placeholder(in context: Context) -> NowPlayingEntry {
        NowPlayingEntry(date: Date(), title: "Eclipse", artist: "Now Playing", playing: false, artwork: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (NowPlayingEntry) -> Void) {
        completion(loadEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NowPlayingEntry>) -> Void) {
        completion(Timeline(entries: [loadEntry()], policy: .never))
    }

    private func loadEntry() -> NowPlayingEntry {
        let ud = eclipseSharedDefaults()
        return NowPlayingEntry(
            date: Date(),
            title: ud.string(forKey: "np_title") ?? "Eclipse",
            artist: ud.string(forKey: "np_artist") ?? "",
            playing: ud.bool(forKey: "np_playing"),
            artwork: ud.data(forKey: "np_artwork")
        )
    }
}

@available(iOS 17.0, *)
struct EclipseNowPlayingWidget: Widget {
    let kind = "EclipseNowPlayingWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: NowPlayingProvider()) { entry in
            NowPlayingWidgetView(entry: entry)
                .containerBackground(.black, for: .widget)
        }
        .configurationDisplayName("Eclipse")
        .description("Now playing song and playback controls.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct NowPlayingWidgetView: View {
    let entry: NowPlayingEntry
    @Environment(\.widgetFamily) var family

    var body: some View {
        HStack(spacing: 12) {
            Artwork(data: entry.artwork, size: family == .systemSmall ? 44 : 56, radius: 12)
            VStack(alignment: .leading, spacing: 4) {
                Text(entry.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                    .lineLimit(1)
                if !entry.artist.isEmpty {
                    Text(entry.artist)
                        .font(.caption)
                        .foregroundStyle(.white.opacity(0.65))
                        .lineLimit(1)
                }
                if family == .systemMedium, #available(iOS 17.0, *) {
                    HStack(spacing: 14) {
                        Button(intent: EclipsePlayerIntent(action: "prev")) {
                            Image(systemName: "backward.fill")
                        }
                        Button(intent: EclipsePlayerIntent(action: "play")) {
                            Image(systemName: entry.playing ? "pause.fill" : "play.fill")
                        }
                        Button(intent: EclipsePlayerIntent(action: "next")) {
                            Image(systemName: "forward.fill")
                        }
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(.white)
                    .padding(.top, 2)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(12)
    }
}

@available(iOS 18.0, *)
struct EclipsePlayPauseControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "EclipsePlayPauseControl") {
            ControlWidgetButton(action: EclipsePlayerIntent(action: "play")) {
                Label("Eclipse", systemImage: "playpause.fill")
            }
        }
        .displayName("Eclipse Play/Pause")
        .description("Toggle playback from Control Center.")
    }
}

struct LockScreenLyrics: View {
    let state: EclipseLyricsAttributes.ContentState

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Artwork(data: state.artwork, size: 58, radius: 14)
            VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 6) {
                    Text(header)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundColor(.white.opacity(0.62))
                        .lineLimit(1)
                    Spacer(minLength: 4)
                    PlayingMark(playing: state.playing, size: 13)
                }
                LyricLines(state: state, big: 20, small: 15)
                SongProgress(state: state)
                    .padding(.top, 4)
                if #available(iOS 17.0, *) {
                    PlayerButtons(state: state)
                        .padding(.top, 4)
                }
            }
        }
        .padding(16)
    }

    private var header: String {
        hasLyrics ? [state.title, state.artist].filter { !$0.isEmpty }.joined(separator: " · ") : "Eclipse"
    }

    private var hasLyrics: Bool { !state.line.isEmpty || !state.next.isEmpty }
}

// the line being sung, big, and the one after it, dimmed. Without synced lyrics: the song itself.
struct LyricLines: View {
    let state: EclipseLyricsAttributes.ContentState
    let big: CGFloat
    let small: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if state.line.isEmpty && state.next.isEmpty {
                Text(state.title.isEmpty ? "Eclipse" : state.title)
                    .font(.system(size: big, weight: .bold, design: .rounded))
                    .foregroundColor(.white)
                    .lineLimit(2)
                if !state.artist.isEmpty {
                    Text(state.artist)
                        .font(.system(size: small, weight: .medium, design: .rounded))
                        .foregroundColor(.white.opacity(0.55))
                        .lineLimit(1)
                }
            } else {
                Text(state.line.isEmpty ? "♪" : state.line)
                    .font(.system(size: big, weight: .bold, design: .rounded))
                    .foregroundColor(.white)
                    .lineLimit(2)
                    .minimumScaleFactor(0.75)
                    .contentTransition(.opacity)
                if !state.next.isEmpty {
                    Text(state.next)
                        .font(.system(size: small, weight: .semibold, design: .rounded))
                        .foregroundColor(.white.opacity(0.42))
                        .lineLimit(1)
                        .contentTransition(.opacity)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// the bar and the times; while playing it moves by itself (no update needed every second)
struct SongProgress: View {
    let state: EclipseLyricsAttributes.ContentState

    var body: some View {
        if state.duration > 0 {
            VStack(spacing: 3) {
                if state.playing, let start = state.start {
                    let range = start...start.addingTimeInterval(state.duration)
                    ProgressView(timerInterval: range, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() })
                        .tint(pink)
                    HStack {
                        Text(timerInterval: range, countsDown: false)
                        Spacer()
                        Text(clock(state.duration))
                    }
                    .font(.system(size: 11, weight: .medium).monospacedDigit())
                    .foregroundColor(.white.opacity(0.55))
                } else {
                    ProgressView(value: min(state.position, state.duration), total: state.duration)
                        .tint(pink)
                    HStack {
                        Text(clock(state.position))
                        Spacer()
                        Text(clock(state.duration))
                    }
                    .font(.system(size: 11, weight: .medium).monospacedDigit())
                    .foregroundColor(.white.opacity(0.55))
                }
            }
        }
    }

    private func clock(_ s: Double) -> String {
        let t = Int(max(0, s).rounded(.down))
        return String(format: "%d:%02d", t / 60, t % 60)
    }
}

// previous · -10s · play/pause · +10s · next, run in the app by EclipsePlayerIntent
@available(iOS 17.0, *)
struct PlayerButtons: View {
    let state: EclipseLyricsAttributes.ContentState

    var body: some View {
        HStack {
            button("prev", "backward.fill", 20)
            Spacer()
            button("seekBack10", "gobackward.10", 20)
            Spacer()
            button("toggle", state.playing ? "pause.fill" : "play.fill", 28)
            Spacer()
            button("seekFwd10", "goforward.10", 20)
            Spacer()
            button("next", "forward.fill", 20)
        }
        .padding(.horizontal, 8)
    }

    private func button(_ action: String, _ symbol: String, _ size: CGFloat, on: Bool = true) -> some View {
        Button(intent: EclipsePlayerIntent(action: action)) {
            Image(systemName: symbol)
                .font(.system(size: size, weight: .semibold))
                .foregroundColor(on ? .white : .white.opacity(0.4))
                .frame(width: 34, height: 34)
        }
        .buttonStyle(.plain)
    }
}

struct PlayingMark: View {
    let playing: Bool
    let size: CGFloat

    var body: some View {
        Image(systemName: playing ? "waveform" : "pause.fill")
            .font(.system(size: size, weight: .semibold))
            .foregroundColor(playing ? pink : .white.opacity(0.6))
    }
}

struct Artwork: View {
    let data: Data?
    let size: CGFloat
    let radius: CGFloat

    var body: some View {
        Group {
            if let data = data, let image = UIImage(data: data) {
                Image(uiImage: image)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
            } else {
                ZStack {
                    LinearGradient(colors: [pink, violet], startPoint: .topLeading, endPoint: .bottomTrailing)
                    Image(systemName: "sparkles")
                        .font(.system(size: size * 0.42, weight: .semibold))
                        .foregroundColor(.white)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

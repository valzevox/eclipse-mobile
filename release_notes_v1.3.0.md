# Eclipse Mobile v1.3.0 Release Notes (Pre-Release Draft)

## Release Status Notice
This document prepares release notes for **Eclipse Mobile `v1.3.0`** (`versionCode 10300`). **`v1.3.0` is NOT released yet.** Publication remains blocked pending Draft Release verification, owner signing-key confirmation, separate backup credential safety PR merge, and real-device QA across all migration paths.

## Summary
Eclipse Mobile `v1.3.0` builds on `v1.2.0` (`92a1a8d`) with 40 non-merge commits from `origin/dev` (through `951c039`) plus release-hardening and single Universal Android APK migration changes from `release/v1.3.0-prep`. Earlier work between `v1.1.0` and `v1.2.0` (161 commits) shipped in `v1.2.0`.

## Important Universal APK & Signing Notice
Starting with `v1.3.0`, Eclipse Mobile transitions Android distribution from two flavor APKs to **one Universal Android APK** (`Eclipse.apk` / `Eclipse-v1.3.0.apk`, package ID `com.valzevox.eclipsemobile`). Runtime Vivo and iQOO OriginOS hardware Island support stays built into the Universal APK.

- **Existing Standard install (`com.valzevox.eclipsemobile`) with the SAME signing certificate:** Supports in-place update without uninstalling.
- **Existing Standard install (`com.valzevox.eclipsemobile`) with a NEW signing certificate:** Android rejects in-place updates on signature mismatch. If a signing key rotation is approved before publish, back up each profile first, uninstall the old app, install `Eclipse.apk`, and restore your backups.
- **Legacy Vivo package install (`com.spotify.music`):** Uses a different Android package ID and **cannot** update in place to `com.valzevox.eclipsemobile`. The in-app updater refuses to install the Universal APK over `com.spotify.music`. You must complete **Backup -> Uninstall -> Install Universal APK -> Restore** (see `docs/release/universal-apk-migration-v1.3.0.md`).
- **Pre-release backup warning:** On `release/v1.3.0-prep`, `eclipse_listenbrainz_token` is not yet excluded from JSON profile backups. Do not share exported backup files until the separate backup credential safety PR (`fix/backup-credential-safety-v1.3.0`) is merged and shipped.

## Music Video & Fullscreen
- **Music Video Mode & Sync:** Added Song | MV switching, dedicated video page, compact mini window, Picture-in-Picture support, version selection, quality controls, and synced lyrics alongside the video while audio keeps playing continuously (`e1f305e`).
- **Original Recording Matching:** Improved music-video audio matching so videos play the original studio recording instead of live, remix, or cover uploads (`7c8d44c`).
- **Adaptive Video Framing:** Video frame matches each clip's natural aspect ratio and avoids horizontal clipping in landscape orientation (`951c039`).
- **Fullscreen Redesign & Controls:** Unified portrait and landscape fullscreen layout with moving background clips sharing one video element, clearer status-bar spacing, shorter titles, video quality selector, shade-free playback presentation, broken/slow cover replacement, and removed the fullscreen settings button (`a1f19ac`, `f96baa1`, `02fa773`, `b822349`, `22d6e4f`).

## Audio Effects & Playback
- **Roomier Audio Page & Presets:** Redesigned the Audio page with effect presets, audible reverb tuning, drawn icon treatments, and uninterrupted audio playback when switching effects (`8842af7`).
- **Simpler Repeat Controls:** Streamlined the Repeat tab on both Android and iOS (`8842af7`).
- **Strict Release Matching:** Official-audio selection preserves exact release variants (such as lo-fi, piano, chill, or numbered editions) instead of swapping unrelated uploads (`a57ce5f`).
- **Home Discovery Lists:** Mood chips, featured cards, and chart rows now open full track lists of up to 50 songs with covers and artists, queuing taps made during startup (`bcee4d2`).

## Queue, Offline Playback & Preload
- **Adaptive Preload:** Fetches upcoming tracks ahead based on connection type (5 on Wi-Fi, 3 when unknown, 2 on mobile data) and upgrades reserve copies to higher quality on Wi-Fi (`45dea29`).
- **Offline Continuity:** When disconnected, playback continues using downloaded tracks on device followed by other saved tracks (`45dea29`).
- **Session Resume & Smart Play:** Restores the last track, queue, and playback position even after forced termination while playing, pre-opens on-device tracks, and starts playback from frequently played playlists or albums when Play is pressed with nothing loaded (`e31e471`).
- **Queue Reservation Fix:** Fixed a race where clearing an in-flight `reserve()` promise too early left next-track planning stuck on the first planned song (`6d69666`).

## Lyrics Synchronization
- **Distance-Based Fade:** Lyrics lines fade smoothly based on distance from the currently sung line (`02fa773`).
- **Accurate Duration & Lead-In Timing:** Picks lyrics using measured track duration, handles raw AAC timing on iOS (`.m4a`), and applies silent lead-in offset only when the upload runs longer than the official release (`45dea29`).
- **Artist Credit & Song Memory:** Looks up lyrics and official audio using credited video artists, remembers chosen lyric source and timing offset per song across uploads, and prefetches lyrics for the next 10 queued songs unless Data Saver is enabled (`9dcca3e`).
- **Expanded Title & CJK Parsing:** Improved accent-insensitive comparisons, Vietnamese tone-placement equivalence, parenthetical feature stripping, multi-dash/pipe title shapes, and Chinese/Japanese lookup ordering (`1171e18`, `a57ce5f`).

## Account & Session Handling
- **Per-Profile Accounts & Encrypted Storage:** Supports connecting multiple accounts per profile across three music services with in-app login windows, library import selection, account-aware Home feeds, and encrypted multi-account storage (`c36b386`).
- **Automatic Token Renewal:** Preserves renewal tokens on Android and iOS, refreshes expiring sessions serially before expiry or on rejection, saves rotated tokens first, and only prompts re-login on confirmed auth rejection rather than transient network failures (`4bd202a`).
- **Network-Block Resilience:** Automatically routes around blocked nearest servers on Android and iOS 17+ (`04b4096`), and displays loading/error states with Retry and Close controls instead of a blank login screen (`e717fc1`).
- **Cleaner Sign-In Flow:** Removed manual token-paste prompts and legacy developer-key setup screens (`69b9011`, `7379d12`).

## Search Improvements
- **Live Suggestions & History:** Added type-ahead search suggestions, recent searches, and trending song discovery (`0f0d009`).
- **Faster First Search & Artist Priority:** First search after launch no longer waits behind Home requests, and explicitly typed artist names outrank same-title tracks by other artists (`e1f305e`).

## Now Playing Backgrounds & Canvas
- **Multi-Source Background Order & Caching:** Prioritizes looping background clips with deterministic per-song selection across uploads, CJK title matching, transient retry handling, sharper 1080p video-derived clips (480p on mobile data), and proper fallback order without stale expired flags (`9d37afa`, `c6bbaf3`, `147249d`, `4bd202a`, `e1f305e`).
- **Landscape Presentation:** Added two-column landscape Now Playing layout across phones and tablets, refined controls/lyrics balance, and letterboxed upright clips against cover-derived colors when rotated sideways (`ddf3d31`, `6da3811`, `bdfd04e`, `01f71f1`, `bf0a298`, `e1f305e`).

## Android Island, Widgets & Media Controls
- **Vivo / iQOO Runtime Island Support:** Built-in `VivoIsland` notification handling for supported Vivo/iQOO OriginOS devices, retained inside the single Universal APK via runtime vendor detection (`608abc8`).
- **Universal Android Overlay Island:** Added an overlay Island pill over other apps across Android devices with vendor-aware policy controls and Settings toggles (`608abc8`).
- **Widgets & First-Run Permissions:** Refined home-screen widget layout (`cedb509`) and added a first-run permission screen covering notifications, install permission, and background playback (`c36b386`).

## iOS Sign-In & Build Improvements
- **Unsigned IPA Distribution:** `Eclipse.ipa` and `Eclipse-v1.3.0.ipa` are **unsigned** iOS packages intended for sideloading via **SideStore**, **AltStore**, or **Sideloadly**.
- **Native iOS Sign-In Windows:** Added native in-app sign-in windows using isolated ephemeral web view stores, plus dedicated child web views for third-party OAuth pop-up sign-in buttons (`7379d12`, `927259c`).
- **iOS Playback & Canvas Fixes:** Stored tracks as `.m4a` for accurate lyric timing (`45dea29`), restored connected-account Canvas fetching on iOS (`26cee17`), enabled reachable server fallback on iOS 17+ (`04b4096`), and built on `macos-15-intel` CI runners (`ce22342`).
- **SideStore Source Alignment:** Updated `.github/sidestore-source.js` so `downloadURL` matches the exact packaged IPA filename (`44b4504`).

## Memory & Performance Improvements
- **Lazy Off-Screen Image Unloading:** Releases off-screen list artwork addresses so WebView memory does not grow continuously when navigating between Home and lists, and removes unnecessary compositor layers on animations and closed dialogs (`a6ebbf6`).
- **Decoder & Cache Cleanup:** Releases video decoders 2 seconds after closing the player sheet and frees temporary caches after video playback or when the app enters the background (`9d37afa`, `e1f305e`).
- **Reduced Peak Memory:** Trimmed page and store overhead while refining landscape layouts (`13492ff`).

## Bug Fixes & Security / Updater Hardening
- **Library Hub & Artwork Fixes:** Restored `hubSongPool` for Liked, Downloaded, Cached, and Top 50 views, prevented hung `decode()` calls on 404 covers (1.5 s fallback), treated 120x90 grey placeholder thumbnails as missing art, and fixed Vietnamese translation labels (`059d724`).
- **Modular Core Split:** Split `app.js` into `src/renderer/modules/core/*.js` with preserved startup order (`c36b386`).
- **Android Auto-Updater Hardening:** Moved background APK downloads with notification progress, user-tapped install flow, SHA-512 Base64 digest and byte-size checks, re-hashing before install, HTTPS-only redirect validation, strict HTTP `206` `Content-Range` resume checks, `packageName`/`versionCode`/`sameSigner` verification, `minSupportedVersion` fallback, Vietnamese localized updater UI with `Retry`, and zero `openExternal` bypass fallback (`c36b386`, `cedb509`, `44b4504`).
- **Universal Package Guard:** Rejects automatic Universal APK download/install on legacy `com.spotify.music` installs and unknown package IDs, serving `packages.universal` (with `packages.standard` compatibility alias) only for `com.valzevox.eclipsemobile`.
- **Fail-Closed Signing & CI Hardening:** Removed plaintext keystore defaults so release builds fail closed without secrets, enforced strict tag validation before builds and keystore decode, switched workflows to `npm ci` with least-privilege permissions and `if: always()` keystore cleanup, removed shell expression interpolations in `run:` blocks, enforced draft-only release uploads (`draft: true`, `make_latest: 'false'`), and enabled fail-closed `:app:validateSigningRelease` checks in CI (`cedb509`, `44b4504`, `30ec052`, and `release/v1.3.0-prep`).

## Verification & QA Status
- Automated unit tests and live Android debug CI run on `release/v1.3.0-prep` (`PENDING_FINAL_VERIFICATION`).
- Real-device upgrade, migration, Vivo/iQOO runtime Island, and Samsung/Xiaomi/Pixel Universal APK scenarios remain **UNVERIFIED (pending real-device QA)**.
- Signed release APK verification (`release.yml`) and physical iOS sideload verification have **not** been executed for `v1.3.0`.

## Full Changelog
https://github.com/valzevox/eclipse-mobile/compare/v1.2.0...v1.3.0

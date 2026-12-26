# Eclipse Mobile v1.3.0 Release Notes (Pre-Release Draft)

## Release Status Notice
This document prepares release notes for **Eclipse Mobile `v1.3.0`** (`versionCode 10300`). **`v1.3.0` is NOT released yet.** Publication remains blocked pending owner signing-key rotation and missing GitHub Actions signing secrets (`P0-1`, `P0-2`), open pre-migration security gates (`P1-1` Last.fm credential ownership, `P1-3` Genius client token ownership, `P1-4` mobile credential vault hardening), PR #4 review/merge to `main`, Draft Release verification, and real-device QA across all migration paths.

## Summary
Eclipse Mobile `v1.3.0` builds on `v1.2.0` (`b87fe68` on `origin`, `92a1a8d` local tag) with **62 total commits / 53 non-merge commits** in `b87fe68..429d694` (61 total / 52 non-merge commits in `92a1a8d..429d694`), including PR #1 (`4667ce6`), PR #2 (`a28888e`), PR #3 (`2656d50`), and security/release remediation PRs #5 (`ea6703a`), #6 (`062ceaf`), #7 (`b3e2cdf`), and #8 (`429d694`). Earlier work between `v1.1.0` and `v1.2.0` (160 commits in `049f48f..b87fe68`) shipped in `v1.2.0`.

## Important Universal APK & Signing Notice
Starting with `v1.3.0`, Eclipse Mobile transitions Android distribution from two flavor APKs to **one Universal Android APK** (`Eclipse.apk` / `Eclipse-v1.3.0.apk`, package ID `com.valzevox.eclipsemobile`). Runtime Vivo and iQOO OriginOS hardware Island support stays built into the Universal APK.

- **Existing Standard install (`com.valzevox.eclipsemobile`) with the SAME signing certificate:** Supports in-place update without uninstalling (pending real-device QA).
- **Existing Standard install (`com.valzevox.eclipsemobile`) with a NEW signing certificate (key cutover):** Android rejects in-place updates on signature mismatch. Because the historical release keystore is compromised in public Git history, a clean-break cutover to a new offline-generated signing key is required before production release. Back up each profile first, uninstall the old app, install `Eclipse.apk`, and restore your backups.
- **Legacy Vivo package install (`com.spotify.music`):** Uses a different Android package ID and **cannot** update in place to `com.valzevox.eclipsemobile`. The in-app updater refuses to install the Universal APK over `com.spotify.music` and displays migration guidance. You must complete **Backup -> Uninstall -> Install Universal APK -> Restore** (see `docs/release/universal-apk-migration-v1.3.0.md`).
- **Backup credential safety verified (PR #2 and PR #8):** The ListenBrainz scrobble token (`eclipse_listenbrainz_token`) and Last.fm credential/session/vault keys are **excluded from JSON profile exports**, and legacy upstream equivalents are **stripped into `skipped` during restore** while preserving `eclipse_lastfm_enabled`. `eclipse_listenbrainz_token` remains **per-profile** on device. After a clean-break uninstall (key cutover or legacy `com.spotify.music` migration), reconnect your music accounts and re-enter your ListenBrainz token manually.
- **Multi-profile & excluded data reminder:** Each JSON backup (`version: 1`) exports the **currently active profile only**. Connected account sessions, custom CSS/backgrounds, Sync group links, private downloads/caches, local audio bytes, widgets, and Android permissions are excluded from backups.

## Music Video & Fullscreen
- **Music Video Mode & Sync:** Added Song | MV switching, dedicated video page, compact mini window, Picture-in-Picture support, version selection, quality controls, and synced lyrics alongside the video while audio keeps playing continuously (`e1f305e`).
- **Original Recording Matching:** Improved music-video audio matching so videos play the original studio recording instead of live, remix, or cover uploads (`7c8d44c`).
- **Adaptive Video Framing:** Video frame matches each clip's natural aspect ratio and avoids horizontal clipping in landscape orientation (`951c039`).
- **Fullscreen Redesign & Controls:** Unified portrait and landscape fullscreen layout with moving background clips sharing one video element, clearer status-bar spacing, shorter titles, video quality selector, shade-free playback presentation with text/button shadows, broken/slow cover replacement, and removed the fullscreen settings button (`a1f19ac`, `f96baa1`, `02fa773`, `b822349`, `22d6e4f`).

## Audio Effects & Playback
- **Roomier Audio Page & Presets:** Redesigned the Audio page with effect presets, audible reverb tuning, drawn vector like/dislike icons, and uninterrupted audio playback when switching effects (`8842af7`).
- **Simpler Repeat Controls:** Streamlined the Repeat tab on both Android and iOS (`8842af7`).
- **Strict Release Matching:** Official-audio selection preserves exact release variants (such as lo-fi, piano, chill, vinahouse, or numbered editions) instead of swapping unrelated uploads (`a57ce5f`).
- **Home Discovery Lists:** Mood chips, featured cards, and chart rows now open full track lists of up to 50 songs with covers and artists, queuing taps made during startup (`bcee4d2`).

## Queue, Offline Playback & Preload
- **Adaptive Preload:** Fetches upcoming tracks ahead based on connection type (5 on Wi-Fi, 3 when unknown, 2 on mobile data) and upgrades reserve copies to higher quality on Wi-Fi (`45dea29`).
- **Offline Continuity:** When disconnected, playback continues using downloaded tracks on device followed by other saved tracks (`45dea29`).
- **Session Resume & Smart Play:** Restores the last track, queue, and playback position even after forced termination while playing, pre-opens on-device tracks, and starts playback from frequently played playlists or albums when Play is pressed with nothing loaded (`e31e471`).
- **Queue Reservation Fix:** Fixed a race where clearing an in-flight `reserve()` promise too early left next-track planning stuck on the first planned song (`6d69666`).

## Lyrics Synchronization
- **Distance-Based Fade:** Lyrics lines fade smoothly based on distance from the currently sung line (`02fa773`).
- **Accurate Duration & Lead-In Timing:** Picks lyrics using measured track duration, stores tracks as `.m4a` for accurate raw AAC timing on iOS, and applies silent lead-in offset only when the upload runs longer than the official release (`45dea29`).
- **Artist Credit & Song Memory:** Looks up lyrics and official audio using credited video artists, remembers chosen lyric source and timing offset per song across uploads, and prefetches lyrics for the next 10 queued songs unless Data Saver is enabled (`9dcca3e`).
- **Expanded Title & CJK Parsing:** Improved accent-insensitive comparisons, Vietnamese tone-placement equivalence, parenthetical feature stripping, multi-dash/pipe title shapes, and Chinese/Japanese lookup ordering (`1171e18`, `a57ce5f`).

## Account & Session Handling
- **Per-Profile Accounts & Encrypted Storage:** Supports connecting multiple accounts per profile across three music services with in-app login windows, library import selection, account-aware Home feeds with "Jump back in" source badges, and multi-account storage (`c36b386`; see Known Limitations below regarding mobile vault hardening `P1-4`).
- **Automatic Token Renewal:** Preserves renewal tokens on Android and iOS, refreshes expiring sessions serially before expiry or on rejection, saves rotated tokens first, and only prompts re-login on confirmed auth rejection rather than transient network failures (`4bd202a`).
- **Network-Block Resilience:** Automatically routes around blocked nearest servers on Android and iOS 17+ (`04b4096`), and displays loading/error states with Retry and Close controls instead of a blank login screen (`e717fc1`).
- **Request & Form Reliability:** Avoids duplicate POST retries on slow networks and preserves form encoding across native requests (`4bd202a`).
- **Cleaner Sign-In Flow:** Removed manual token-paste prompts and legacy developer-key setup screens (`69b9011`, `7379d12`).
- **Last.fm Ownership Hooks & Setup Handling (PR #8):** Added fail-closed `ECLIPSE_LASTFM_API_KEY` / `ECLIPSE_LASTFM_API_SECRET` override and `ECLIPSE_LASTFM_DISABLE_DEFAULT=1` switch, `503` / `not_configured` guards that preserve stored sessions, localized setup guidance, and secret input clearing on dialog close (`c13c80b`, merged `429d694`).

## Search Improvements
- **Live Suggestions & History:** Added type-ahead search suggestions, recent searches, and trending song discovery (`0f0d009`).
- **Faster First Search & Artist Priority:** First search after launch no longer waits behind Home requests, and explicitly typed artist names outrank same-title tracks by other artists (`e1f305e`).

## Now Playing Backgrounds & Canvas
- **Multi-Source Background Order & Caching:** Prioritizes looping background clips with deterministic per-song selection across uploads, CJK title matching, transient retry handling, sharper 1080p video-derived clips (480p on mobile data), disk-cached scan hash with 30-minute failure backoff, and proper fallback order without stale expired flags (`9d37afa`, `c6bbaf3`, `147249d`, `4bd202a`, `e1f305e`).
- **Landscape Presentation:** Added two-column landscape Now Playing layout across phones and tablets, refined controls/lyrics balance, top-bar search and right-column queue, seek-bar resize redraw while paused, and centered upright clips against cover-derived colors when rotated sideways (`ddf3d31`, `6da3811`, `bdfd04e`, `01f71f1`, `13492ff`, `bf0a298`, `e1f305e`).

## Android Island, Widgets & Media Controls
- **Vivo / iQOO Runtime Island Support:** Built-in `VivoIsland` notification handling for supported Vivo/iQOO OriginOS devices, retained inside the single Universal APK via runtime vendor detection (`608abc8`).
- **Universal Android Overlay Island:** Added an overlay Island pill over other apps across Android devices with vendor-aware policy controls and Settings toggles (`608abc8`).
- **Widgets & First-Run Permissions:** Refined home-screen widget layout (`cedb509`) and added a first-run permission screen covering notifications, install permission, and background playback (`c36b386`).

## iOS Sign-In & Build Improvements
- **Unsigned IPA Distribution:** `Eclipse.ipa` and `Eclipse-v1.3.0.ipa` are **unsigned** iOS packages intended for sideloading via **SideStore**, **AltStore**, or **Sideloadly**.
- **Native iOS Sign-In Windows:** Added native in-app sign-in windows using isolated ephemeral web view stores, plus dedicated child web views for third-party OAuth pop-up sign-in buttons (`7379d12`, `927259c`).
- **iOS Playback & Canvas Fixes:** Stored tracks as `.m4a` for accurate lyric timing (`45dea29`), restored connected-account Canvas fetching on iOS (`26cee17`), enabled reachable server fallback on iOS 17+ (`04b4096`), and built on `macos-15-intel` CI runners (`523a9b2`, `30b9f7d`, `ce22342`).
- **SideStore Source Alignment:** Updated `.github/sidestore-source.js` so `downloadURL` matches the exact packaged IPA filename (`44b4504`).

## Memory & Performance Improvements
- **Lazy Off-Screen Image Unloading:** Releases off-screen list artwork addresses so WebView memory does not grow continuously when navigating between Home and lists, and removes unnecessary compositor layers on animations and closed dialogs (`a6ebbf6`).
- **Decoder & Cache Cleanup:** Releases video decoders 2 seconds after closing the player sheet and frees temporary caches after video playback or when the app enters the background (`9d37afa`, `e1f305e`).
- **Reduced Peak Memory:** Pre-blurred small cover backgrounds, stream-to-disk downloads, trimmed page/store overhead, and smaller scripts (`13492ff`).

## Bug Fixes & Security / Updater Hardening
- **Library Hub & Artwork Fixes:** Restored `hubSongPool` for Liked, Downloaded, Cached, and Top 50 views, prevented hung `decode()` calls on 404 covers (1.5 s fallback), treated 120x90 grey placeholder thumbnails as missing art, and fixed Vietnamese translation labels (`059d724`).
- **Modular Core Split & Version Alignment:** Split `app.js` into `src/renderer/modules/core/*.js` with preserved startup order and derived Android `versionName`/`versionCode` from `package.json` (`c36b386`, `cedb509`).
- **Strict TLS Verification & Redirect Refusal (PR #6):** Removed both `rejectUnauthorized: false` bypasses from ZingMP3 search and lyrics requests, refused `3xx` redirects to prevent cookie forwarding, omitted empty `Cookie` headers, enforced `https:` and timeouts on lyric file fetches, and added ephemeral ECDSA TLS regression tests (`ad75f39`, merged `062ceaf`).
- **Mobile Crypto Shim Hardening (PR #7):** Fixed `timingSafeEqual` to require `ArrayBuffer.isView` and compare raw `byteLength`, added fail-closed integer/CSPRNG checks and 65,536-byte chunking to `randomBytes`, converted `HASHES` to null-prototype lookup, enforced strict UTF-8/output encoding, raw-byte copy isolation, post-`digest()` guard, and transient buffer zeroing (`8321fbb`, merged `b3e2cdf`).
- **Backup Credential Safety (PR #2 & PR #8):** Excluded `eclipse_listenbrainz_token`, Last.fm credential/session/vault keys, and device-bound/installation-specific keys from backup/restore (stripping legacy mapped equivalents into `skipped`) while preserving backup `version: 1` compatibility, `eclipse_lastfm_enabled`, and per-profile isolation (`76cffc9`, merged `a28888e`; regression coverage expanded in `c13c80b`, merged `429d694`).
- **Android Auto-Updater Hardening:** Background APK downloads with notification progress, user-tapped install flow, strict 64-byte Base64 SHA-512 digest and exact byte-size checks, re-hashing before install, HTTPS-only redirect validation, strict HTTP `200`/`206` `Content-Range` resume checks, `packageName`/`versionCode`/`sameSigner` verification, `minSupportedVersion` fallback, localized Vietnamese UI with Retry, and zero `openExternal` bypass on native Android `.apk` downloads (`c36b386`, `cedb509`, `44b4504`).
- **Universal Package Guard:** Rejects automatic Universal APK download/install on legacy `com.spotify.music` installs and unknown package IDs, serving `packages.universal` (with `packages.standard` compatibility alias) only for `com.valzevox.eclipsemobile` (`2fb6f23`).
- **Tag-Push-Only Release Pipeline & CI Metadata Gates (PR #1, #3, #5):** Removed plaintext keystore defaults so release builds fail closed without secrets, enforced strict `vX.Y.Z` tag and `origin/main` ancestry checks plus mandatory `release_notes_<tag>.md` validation before JDK/build/keystore decode, removed `workflow_dispatch` completely from `release.yml` (manual branch verification stays in zero-secret `ci.yml`), added `umask 077` keystore decode, `if: always()` cleanup, `concurrency` serialization, exact-boundary `aapt2`/`aapt`/`apkanalyzer` metadata inspection for both Debug CI and Release builds (plus `apksigner verify` and non-debug cert enforcement on Release), exact `.apk` allowlist for `latest.json`, `draft: true`, `make_latest: 'false'`, `prerelease: false`, `npm ci`, and zero `${{ }}` shell interpolations in `run:` blocks (`cedb509`, `44b4504`, `30ec052`, `2fb6f23`, `9c6f30c`, `5f81608`, `2656d50`, `7833378`, `ea6703a`).

## Known Limitations & Pre-Release Security Status
- **Production release blockers (`P0-1`, `P0-2`):** Legacy release keystore exposure in public history and stale/missing GitHub Actions signing secrets block production signing and release until resolved by the owner.
- **Open pre-migration security gates (`P1-1`, `P1-3`, `P1-4`):** Upstream-published Last.fm app credentials remain temporarily active in `src/server/server.js` pending owner Model A/B decision (`P1-1`), embedded `GENIUS_CLIENT_TOKEN` requires ownership review/rotation (`P1-3`), and mobile `ytm-auth.js` Base64 fallback labeled `enc: true` plus iOS Files-visible `Directory.Documents` storage await native Keystore/Keychain vault wiring (`P1-4`). Note: `P1-2` (TLS `rejectUnauthorized: false`) and `P1-5` (`release.yml` `workflow_dispatch`) are resolved in PR #6 and PR #5.
- **On-device token storage limitation (`P2-1`, `P2-2`):** Although excluded from backups, `eclipse_listenbrainz_token` and mobile session vault entries (`eclipse_secret_*`) currently remain in device WebView `localStorage` rather than hardware-backed Android Keystore or iOS Keychain storage.

## Verification & QA Status
- Live GitHub Actions CI passed on `origin/dev` @ `429d694`: `dev` push run `51848843787` and PR #4 `pull_request` run `51848849802` both succeeded (**980 tests | 979 pass | 0 fail | 1 skipped**, exact-1 Universal Debug APK `com.valzevox.eclipsemobile` / `10300` / `1.3.0`, fail-closed release signing verified).
- PR #4 ECC Tools audit on `429d694` is **not green** (`2 passed`, `2 neutral`, `2 failed action_required`: `PR Config Audit` and `Security Evidence`).
- All 9 real-device upgrade, migration, Vivo/iQOO runtime Island, OEM runtime, signed release APK, live auto-updater E2E, and physical iOS sideload scenarios remain **UNVERIFIED (pending real-device QA)**.

## Full Changelog
https://github.com/valzevox/eclipse-mobile/compare/v1.2.0...v1.3.0

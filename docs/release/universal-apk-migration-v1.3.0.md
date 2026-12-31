# Eclipse Mobile v1.3.0 — Universal APK & Signing Migration Guide

> **Status:** Pre-release engineering & user migration guide for `v1.3.0` (`versionCode 10300`). Citations were checked against `860e688` (`origin/dev`, the base of this revision) plus the saved-songs change that comes with it. PR #4 and PR #14 are merged to `main`.
> **`v1.3.0` is NOT released yet.** All real-device scenarios and signed production builds listed below are **UNVERIFIED (pending real-device QA)**.
> **Link note:** `MIGRATION_GUIDE_URL` in `src/renderer/ui/update-notifier.js:21` points to `https://github.com/valzevox/eclipse-mobile/blob/main/docs/release/universal-apk-migration-v1.3.0.md`, which is live on `main`.

> **Since `v1.3.1`:** the app writes one `eclipse-data-….json` with every profile to `Download/Eclipse`, opens the website, asks Android to remove the old app, and the new install offers to read the file back. `packages.standard` in `latest.json` is now the website with the steps, because apps up to `v1.2.x` cannot take the APK. Where the text below says otherwise, this note is right.

---

## 1. Why v1.3.0 Moves to a Single Universal APK

Through `v1.2.0`, Eclipse Mobile shipped two Android `productFlavors` (`channel`):
- `standard` -> `applicationId "com.valzevox.eclipsemobile"` (`Eclipse.apk` / `Eclipse-vX.Y.Z.apk`)
- `vivo` -> immutable legacy package ID `com.spotify.music` (`Eclipse-vivo.apk` / `Eclipse-vX.Y.Z-vivo.apk`)

In `v1.3.0`, Eclipse Mobile removes the dual-flavor Android build split and ships **one Universal Android APK**:
- **Canonical package ID:** `com.valzevox.eclipsemobile`
- **Release assets:** `Eclipse.apk` and `Eclipse-v1.3.0.apk` (identical binary, byte size, SHA-256, and SHA-512 digest)
- **Manifest schema (`latest.json`):** `packages.universal` plus an exact compatibility alias `packages.standard` pointing to the same binary, URL, `fallbackUrl`, `sha512`, and `size`. `packages.vivo` is removed.
- **Vivo / iQOO runtime features preserved:** `VivoIsland.java`, `MediaControlsPlugin.java` vendor detection (`Build.MANUFACTURER`), and `IslandOverlay.java` remain compiled into the single Universal APK. No separate flavor APK is built or published.
- **No unverified OTA claims:** Production OTA (`latest.json` download, SHA-512 verification, and Android installer handoff) has **not** been executed end-to-end for `v1.3.0` yet because there is no signed `v1.3.0` release yet. A signed Dev Build exists since run `52059031788` (pre-release `dev-build`), which has no update channel of its own.

---

## 2. Six Distinct User & Runtime Paths

Android enforces both **package ID identity** and **signing certificate identity** on updates. Every user falls into one of the six paths below:

### Path 1 — Legacy Standard (`com.valzevox.eclipsemobile`) with the **Same** Signing Certificate
- **Package ID:** `com.valzevox.eclipsemobile` -> `com.valzevox.eclipsemobile` (unchanged).
- **Signing cert:** Identical to the installed app.
- **In-place OTA update:** **Supported by design** (currently **UNVERIFIED** pending signed release build and real-device QA), provided `versionCode` increases (`10300 > 10200`).
- **Expected outcome:** Android replaces the APK in place and preserves `localStorage`, IndexedDB (`eclipse_durable_v1`), app-private storage, encrypted/local session files, permissions, widgets, and MediaStore file ownership.
- **Recommended precaution:** Export a JSON backup (`version: 1`) for each profile before updating anyway.

### Path 2 — Legacy Standard (`com.valzevox.eclipsemobile`) with a **New** Signing Certificate (Key Cutover)
- **Package ID:** `com.valzevox.eclipsemobile` -> `com.valzevox.eclipsemobile` (unchanged).
- **Signing cert:** Different from the previously installed app.
- **In-place OTA update:** **Blocked by Android.** `AppUpdater.java` (`android/app/src/main/java/io/github/cloverscripts/muriel/`) enforces `sameSigner(signers(current), signers(archive))`, and the Android package installer itself rejects mismatched signatures (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). From `v1.3.0` on, the update window says that a reinstall is needed, asks for a backup of every profile first and opens this guide instead of offering *Try again*. `v1.2.0` does not have that text.
- **Why APK Signature Scheme v3 key-rotation lineage does NOT revoke a compromised key:**
  - The legacy keystore (`android/eclipse-release.jks`, blob `8bbe1fe1...`) and historic fallback signing literals remain reachable in public Git history (see `docs/release/eclipse-mobile-v1.3.0-security-audit.md`, **P0-1**). Moving a previously committed keystore into GitHub Secrets does **not** revoke it.
  - Even if a new keystore were rotated using APK Signature Scheme v3 proof-of-rotation lineage, **v3 lineage establishes trust forward without revoking trust in the compromised legacy key for devices still holding old installs.** Anyone possessing the compromised historical key could still sign spoofed APKs targeting un-updated devices.
  - When the owner executes a clean-break cutover to a brand-new offline-generated signing key, users must follow **Backup -> Uninstall -> Install new Universal APK -> Restore**.
- **Expected outcome:** Complete wipe of app-private storage after uninstall, plus Scoped Storage ownership detachment for previously saved `Music/Eclipse` files (see Section 3).

### Path 3 — Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`)
- **Package ID:** `com.spotify.music` -> `com.valzevox.eclipsemobile` (**different Android package boundary**).
- **In-place OTA update:** **Impossible.** Android treats these as two completely separate applications. They cannot share app-private storage, `localStorage`, IndexedDB, notification channels, widgets, or session storage.
- **In-app updater behavior:** On `com.spotify.music`, `src/renderer/ui/update-notifier.js` explicitly refuses to select or download the Universal APK (even if marked blocked or mandatory) and displays a migration window in the app's language (with a link to this guide) directing the user to back up, uninstall, install the Universal APK, and restore.
- **Side-by-side caveat:** Android technically allows installing `com.valzevox.eclipsemobile` alongside `com.spotify.music`, so **export all profile backups from `com.spotify.music` before uninstalling it**. Remove the legacy `com.spotify.music` package after confirming backups restore cleanly so duplicate notifications, MediaSession conflicts, or widgets do not persist.
- **Note:** OS-level OriginOS Island behavior on Vivo/iQOO under the new `com.valzevox.eclipsemobile` package ID is **UNVERIFIED (pending real-device QA)**.

### Path 4 — Fresh Universal Install (`com.valzevox.eclipsemobile`)
- **Target audience:** New users on Android 10 or Android 11+ with no prior Eclipse Mobile installation.
- **Installation:** Download `Eclipse.apk` or `Eclipse-v1.3.0.apk` from the official GitHub Release only after publication and SHA-512 checksum verification (zero `v1.3.0` signed APK exists yet).
- **Onboarding & permissions:** Launch triggers first-run permission onboarding (`POST_NOTIFICATIONS`, `REQUEST_INSTALL_PACKAGES`, optional `SYSTEM_ALERT_WINDOW` for overlay Island, and optional `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`). Android 10 and older also request legacy storage access on the first download (`AndroidManifest.xml:125,127`). Reading music (`READ_MEDIA_AUDIO`) is not asked for at first start.
- **Storage layout:** Public downloads save to `Music/Eclipse` (or `Documents/Eclipse`; `.webm` saved as `.mka`) when permitted, falling back to app-private `Directory.Data` (`Eclipse/Downloads`). Cache and app state live in app-private storage.
- **Runtime status:** **UNVERIFIED (pending real-device QA on Android 10 and Android 11+)**.

### Path 5 — Vivo / iQOO Runtime on Universal (`com.valzevox.eclipsemobile`)
- **How detection works:** Starting with `v1.3.0`, Vivo/iQOO features are gated by runtime device manufacturer detection (`Build.MANUFACTURER` -> `vendor: "vivo"`), **not** by a separate flavor APK.
- **`islandState()` contract:** `MediaControlsPlugin.islandState()` reports package flavor `"universal"` for `com.valzevox.eclipsemobile` (`"legacy-vivo"` for `com.spotify.music`, `"unknown"` otherwise) alongside runtime `vendor` and hardware capability flags (`supported`, `defaultOn`, `promoted`, `refused`).
- **OriginOS `VivoIsland` vs `IslandOverlay` fallback:** `VivoIsland.java` handles native OriginOS Island notifications on supported devices/API levels; when unsupported or refused (`s.vendor === 'vivo' && !s.supported` in `mobile/media-controls.js`), Eclipse falls back to the overlay Island pill (`IslandOverlay.java`, requires `SYSTEM_ALERT_WINDOW`).
- **Expected caveat:** Because the package ID changed from legacy `com.spotify.music` to `com.valzevox.eclipsemobile`, OriginOS system allowlisting, battery killing, lockscreen media controls, and Island promotion behavior **may differ** from legacy Vivo builds and are **UNVERIFIED (pending real-device Vivo/iQOO QA)**.

### Path 6 — Other Android Manufacturers on Universal (`com.valzevox.eclipsemobile`)
- **Target devices:** Samsung, Xiaomi, Pixel, OnePlus, OPPO, Realme, Motorola, and other standard Android OEMs.
- **Island & notifications:** Uses the universal `IslandOverlay.java` pill over other apps (when enabled and `SYSTEM_ALERT_WINDOW` is granted) and standard Android media notifications (plus install-time `POST_PROMOTED_NOTIFICATIONS` declaration on API 36+ at `AndroidManifest.xml:115`).
- **Widgets, tile & updates:** Supports `EclipseWidgetProvider`, `EclipseQuickTileService`, Scoped Storage writes to `Music/Eclipse`, and the Universal auto-updater (`packages.universal`, strict SHA-512 + `sameSigner`).
- **OEM caveats:** Aggressive OEM battery savers (Samsung, Xiaomi, etc.) can interrupt background playback unless battery optimization exemption is granted. Behavior across Samsung/Xiaomi/Pixel is **UNVERIFIED (pending real-device QA)**.

---

## 3. Exact Data Migration Matrix (Backup Format `version: 1`)

All behavior below is checked against `860e688` (`origin/dev`, the base of this revision): `src/renderer/features/backup-core.js`, `src/renderer/features/backup.js`, `src/renderer/features/profiles-core.js`, `src/renderer/modules/library-hub.js`, `mobile/shims/store.js`, `mobile/bridge.js`, `mobile/listenbrainz.js`, and `android/app/src/main/AndroidManifest.xml`.

JSON exports created by `makeBackup()` use **backup format `version: 1`** (`{ app: "Eclipse", kind: "eclipse-backup", version: 1, ... }`).

| Data Category | Storage Location / Keys | Path 1: Same-Signer In-Place | Path 2: New-Signer Cutover | Path 3: Legacy Vivo -> Universal | JSON Backup v1 Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Active profile data** (playlists, favorites, history, Encore stats, settings) | `localStorage` plain keys (`default`) or active `eclipse_p:<id>:*` | Preserved in place | Wiped on uninstall | Not shared across package ID | **Included** for the **currently active** profile only (`backup-core.js:158-162`) |
| **Additional profiles** | `eclipse_profiles`, `eclipse_profile_active`, `eclipse_p:<id>:*` | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** by `NEVER` (`backup-core.js:141`). Switch into each profile and export a separate `.json` file per profile. |
| **Connected music accounts & sessions** | App-private `ytm-accounts.enc`, `sc-accounts.enc`, `sp-accounts.enc`, `.ytm-master-key.bin`, `eclipse_secret_*`, `eclipse_lastfm_(?!enabled$)` | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (`backup-core.js:141-142`; regression-tested in `test/backup-core.test.js`). **Users must sign in again** after reinstall. *(Known limitations: mobile `__eclipseVault` uses plaintext WebView `localStorage` — **P2-2**; mobile `ytm-auth.js:144-146` lacks `createCipheriv`/hardware vault and uses Base64 fallback labeled `enc: true`, and iOS maps `/data` to Files-visible `Directory.Documents` — **P1-4**.)* |
| **ListenBrainz token (`eclipse_listenbrainz_token`)** | Profile-local WebView `localStorage` (`mobile/listenbrainz.js:4,26,29`) | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded & stripped (PR #2 verified):** `NEVER` (`backup-core.js:144`) blocks export; `fromRiff()` maps legacy `riff_listenbrainz_token` so `readBackup()` strips it into `skipped` (`backup-core.js:219,233,235`); `keepOnRestore()` returns `true` (`backup-core.js:155`); `profiles-core.js` keeps it **per-profile** (not in `DEVICE`). Re-enter manually after uninstall. *(Residual limit: plaintext WebView `localStorage` — **P2-1**.)* |
| **Shared downloads** (`Music/Eclipse`, fallback `Documents/Eclipse`) | `Directory.ExternalStorage` (`mobile/shims/store.js:23-24`; `.webm` saved as `.mka`) | Preserved and still owned by the app | **Files remain on disk, but Android 11+ Scoped Storage ownership detaches** after uninstall/reinstall | **Files remain on disk, but Android 11+ Scoped Storage ownership detaches** under new UID/package | Audio files are **not** inside JSON backups. Per `mobile/shims/store.js:245-247`, when Android 11+ refuses overwriting a detached file, Eclipse falls back to app-private storage. Reading them again needs `READ_MEDIA_AUDIO` (Android 13+) or `READ_EXTERNAL_STORAGE` (Android 11-12): `Settings -> Storage -> Songs from an earlier install` asks for it, and so does Eclipse once after a backup was restored (`src/renderer/features/saved-songs.js`). **UNVERIFIED on physical devices.** |
| **Private downloads** | `Directory.Data` (`Eclipse/Downloads`, Android 10 or refused public writes) | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (audio bytes and legacy `eclipse_downloaded_tracks` excluded at `backup-core.js:145`). Re-download if not in `Music/Eclipse`. |
| **Cached tracks** | App-private cache under `Directory.Data` (legacy `eclipse_cached_tracks` removed in `src/renderer/modules/library-hub.js:160`) | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (audio bytes and legacy `eclipse_cached_tracks` excluded at `backup-core.js:145`). Rebuilt automatically during playback. |
| **Local audio imports** | Track records with `local_*` IDs referencing local files | Preserved in place | Records lost unless backed up; audio files remain where user stored them | Records lost unless backed up; audio files remain where user stored them | Backup keeps **library ID only**, not audio file bytes or original path (`backup-core.js:55-58, 111`). Re-import/relocate source files after reinstall. |
| **Custom backgrounds & custom CSS** | `eclipse_custom_css`, `eclipse_bg_url`, `eclipse_bg_vpath`, `eclipse_banner_media` | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (`backup-core.js:142`). Re-apply manually. |
| **Sync group links & device identity** | `eclipse_sync_*` (`src/renderer/features/sync.js:19`) | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (`backup-core.js:141`). Re-link via QR/code after reinstall. Restoring a backup into a linked profile syncs replaced data to linked devices (`src/renderer/features/backup.js:161`). |
| **Device-bound & installation keys** | `eclipse_exit_reports`, `eclipse_installed_flavor`, `eclipse_installed_asset_pattern`, `eclipse_durable_v1`, `eclipse_idb_migrated_v1`, `eclipse_first_launch_*`, `eclipse_perm_intro_done`, `eclipse_island_(asked|refused_seen)`, `eclipse_accounts_synced_at`, `eclipse_yt_after_switch` | Preserved in place | Wiped/reset on uninstall | Reset on package change | **Excluded** by `NEVER` (`backup-core.js:144-147`); first 5 keys are also device-scoped in `profiles-core.js:26-27` (`DEVICE`). Recreated automatically on fresh launch/install. |
| **Widgets, Quick Tile & Island/notification state** | `EclipseWidgetProvider`, `EclipseQuickTileService`, notification channels, `eclipse_island_*`, `eclipse_bg_asked`, `eclipse_perm_intro_done` | Preserved in place | **Reset on uninstall** | **Reset on package change** | **Excluded.** Re-add home-screen widget / Quick Settings tile and re-configure Island toggles after reinstall. |
| **Android runtime permissions** | `POST_NOTIFICATIONS`, `REQUEST_INSTALL_PACKAGES`, `SYSTEM_ALERT_WINDOW`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, storage and music (`AndroidManifest.xml:4,112,119,125-128`) | Preserved in place | **Reset on uninstall** | **Reset on package change** | Re-grant through the first-run screen or Android Settings (`POST_PROMOTED_NOTIFICATIONS` at line `115` is install-time on Android 16+). |

> **Android Auto Backup note:** `AndroidManifest.xml:7` declares `android:allowBackup="true"`. Android cloud/ADB backup **never** transfers app data across different package IDs (`com.spotify.music` -> `com.valzevox.eclipsemobile`) or across incompatible signing certificates. Do not rely on OS Auto Backup for Path 2 or Path 3.

> **Excluded-items summary (Paths 2 & 3):** Always expect to manually re-create or re-enter **(1)** additional profiles (if not exported individually), **(2)** connected music account sessions and ListenBrainz tokens, **(3)** private downloads and cached tracks, **(4)** local audio file bytes/paths, **(5)** custom CSS and backgrounds, **(6)** Sync group/device links, and **(7)** widgets, Quick Tile, Island toggles, and Android permission grants.

---

## 4. Step-by-Step User Migration Procedure (Paths 2 & 3)

1. **Record your profile list and custom tweaks.** Note any additional profile names, custom CSS, custom background image/URL, ListenBrainz token (if used), and connected music accounts.
2. **Export each profile separately (backup v1).** Open `Settings -> Storage -> Back up this profile` and save the `.json` file outside app-private storage (e.g., `Downloads` or cloud drive). Switch to every other profile and repeat (from `v1.3.0` on, the message after a backup reminds you when there are other profiles). *(PR #2 and PR #8 tests confirm `eclipse_listenbrainz_token` and Last.fm credential/session/vault keys are excluded from new exports; still store backups privately because they contain playlists and listening history.)*
3. **Verify exported files** exist, are non-empty, and parse as valid JSON before uninstalling.
4. **Confirm your `Music/Eclipse` folder** (or `Documents/Eclipse`) if you keep offline downloads, and keep original local audio files safe.
5. **Uninstall the old app** (required for Path 2 signature cutover; strongly recommended after restore for Path 3 to avoid duplicate controls/widgets).
6. **Install the Universal APK** (`Eclipse.apk` / `Eclipse-v1.3.0.apk`, package `com.valzevox.eclipsemobile`) only after verifying its official GitHub Release SHA-512 checksum once `v1.3.0` is published.
7. **Restore each profile** via `Settings -> Storage -> Restore a backup` (create additional profiles first if needed, switch into each one, then restore its matching file).
8. **Legacy backup compatibility:** Older backups containing `eclipse_listenbrainz_token`, `eclipse_lastfm_*` (except `eclipse_lastfm_enabled`), `eclipse_secret_*`, or legacy `riff_*` equivalents have those keys automatically stripped (`skipped`) during restore on `v1.3.0` (`backup-core.js:141-147,219,233,235`), while valid playlists, favorites, history, and settings restore normally.
9. **Re-sign in, re-link, and re-grant permissions:** Reconnect music accounts, re-enter ListenBrainz token per profile if needed, re-link Sync groups, re-apply custom CSS/backgrounds, re-add widgets / Quick Settings tile, and re-grant notification, install, overlay Island, and battery optimization permissions.
10. **Verify offline downloads & local audio:** Press `Find` at `Settings -> Storage -> Songs from an earlier install`, allow reading music, and confirm playback of `Music/Eclipse` downloads (noting Android 11+ may keep newly saved replacements in private storage) and re-import local audio folders if needed.

---

## 5. Required Real-Device QA Test Matrix (All 9 Scenarios `UNVERIFIED`)

Every scenario below MUST be executed and recorded before removing the pre-release hold on `v1.3.0`:

| # | Scenario | Device / OS Target | Key Assertions | Status |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Legacy Standard (`com.valzevox.eclipsemobile`) **same-signer** -> Universal `v1.3.0` | Android 11+ with `v1.2.0` Standard | In-place install succeeds (`10200 -> 10300`); profiles, accounts, queue, `Music/Eclipse`, widgets, permissions preserved; updater uses `packages.universal` | **UNVERIFIED** |
| 2 | Legacy Standard (`com.valzevox.eclipsemobile`) **new-signer** -> Universal `v1.3.0` | Android 11+ with `v1.2.0` Standard | In-place update cleanly rejected (`sameSigner` + OS mismatch); Backup -> Uninstall -> Install -> Restore succeeds per profile; detached `Music/Eclipse` found again after allowing music (Android 11-12 and 13+), and nothing breaks when it is refused; ListenBrainz/Last.fm creds excluded/stripped | **UNVERIFIED** |
| 3 | Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`) `v1.3.0` | Vivo/iQOO or Android 11+ with `v1.2.0` Vivo | Updater refuses Universal APK (even blocked/mandatory) and shows the migration window; Backup -> Uninstall -> Install -> Restore succeeds; no cross-package crash | **UNVERIFIED** |
| 4 | **Fresh install** of Universal APK (`com.valzevox.eclipsemobile`) | Clean Android 10 & Android 11+ | Onboarding, first-run permissions, playback, MV, search, lyrics sync, downloads to `Music/Eclipse` (or private fallback on API 29 refusal), backup/restore, widget | **UNVERIFIED** |
| 5 | **Vivo / iQOO** running Universal APK (`com.valzevox.eclipsemobile`) | Real Vivo or iQOO on OriginOS | `islandState()` reports `"universal"` + `vendor: "vivo"`; `VivoIsland` vs `IslandOverlay` fallback, media controls, lockscreen, background playback | **UNVERIFIED** |
| 6 | **Other Android OEMs** running Universal APK (`com.valzevox.eclipsemobile`) | Samsung, Xiaomi, or Pixel | `IslandOverlay`, notifications, API 36 promoted notification (if tested), widgets, Quick Tile, Scoped Storage writes, updater UI & Retry | **UNVERIFIED** |
| 7 | Signed release APK & `release.yml` Draft Release | GitHub Actions tag push `v1.3.0` | `assembleRelease`, `apksigner verify` (non-debug cert), `Inspect Release APK Metadata`, `Eclipse.apk`/`Eclipse-v1.3.0.apk` identical SHA-512, zero `*vivo*.apk` | **UNVERIFIED** |
| 8 | Live auto-updater E2E (`latest.json` -> download -> install) | Android 11+ | HTTPS fetch of `releases/latest/download/latest.json`, `packages.universal`/`packages.standard` match, HTTP `200`/`206` resume, SHA-512 & `sameSigner` verify, installer tap | **UNVERIFIED** |
| 9 | Physical iOS sideload & runtime QA | iPhone (SideStore / AltStore / Sideloadly) | Unsigned IPA install, native OAuth pop-up sign-in, `.m4a` lyric timing, Canvas fallback, audio/visual playback QA | **UNVERIFIED** |

---

## 6. Rollback & Safety Notes

- **Rollback to `v1.2.0` Standard (`com.valzevox.eclipsemobile`)** is blocked by Android downgrade protection (`10300 -> 10200`) unless the user uninstalls first, losing app-private data not exported in backups.
- **No published `v1.3.0` release or tag exists** until all security (`P0-1`, `P0-2`, `P1-1`, `P1-3`, `P1-4`), a signed Dev Build and Draft Release, and real-device QA gates pass.
- **Zero plaintext secret values** belong in this document or in GitHub release assets.

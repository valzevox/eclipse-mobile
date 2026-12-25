# Eclipse Mobile v1.3.0 — Universal APK & Signing Migration Guide

> **Status:** Pre-release engineering & user migration guide for `release/v1.3.0-prep` (`a6cbd45`, `v1.3.0`, `versionCode 10300`).
> **`v1.3.0` is NOT released yet.** All real-device scenarios listed below are **UNVERIFIED (pending real-device QA)**.

---

## 1. Why v1.3.0 Moves to a Single Universal APK

Through `v1.2.0`, Eclipse Mobile shipped two Android `productFlavors` (`channel`):
- `standard` -> `applicationId "com.valzevox.eclipsemobile"` (`Eclipse.apk` / `Eclipse-vX.Y.Z.apk`)
- `vivo` -> immutable legacy package ID `com.spotify.music` (`Eclipse-vivo.apk` / `Eclipse-vX.Y.Z-vivo.apk`)

In `v1.3.0`, Eclipse Mobile removes the dual-flavor Android build split and ships **one Universal Android APK**:
- **Canonical package ID:** `com.valzevox.eclipsemobile`
- **Release assets:** `Eclipse.apk` and `Eclipse-v1.3.0.apk` (identical binary, byte size, and SHA-512 digest)
- **Manifest schema (`latest.json`):** `packages.universal` plus an exact compatibility alias `packages.standard` pointing to the same binary, URL, SHA-512, and size. `packages.vivo` is removed.
- **Vivo / iQOO runtime features preserved:** `VivoIsland.java`, `MediaControlsPlugin.java` vendor detection (`Build.MANUFACTURER`), and `IslandOverlay.java` remain compiled into the single Universal APK. No separate flavor APK is built or published.

---

## 2. Three Distinct Upgrade / Migration Paths

Android enforces both **package ID identity** and **signing certificate identity** on updates. Users fall into one of three distinct paths:

### Path 1 — Legacy Standard (`com.valzevox.eclipsemobile`) with the **Same** Signing Certificate
- **Package ID:** `com.valzevox.eclipsemobile` -> `com.valzevox.eclipsemobile` (unchanged).
- **Signing cert:** Identical to the installed app.
- **In-place OTA update:** **Supported** (pending real-device verification), provided `versionCode` increases (`10300 > 10200`).
- **Expected outcome:** Android replaces the APK in place and preserves `localStorage`, IndexedDB (`eclipse_durable_v1`), app-private storage, encrypted session files, permissions, widgets, and MediaStore file ownership.
- **Recommended precaution:** Export a JSON backup for each profile before updating anyway.

### Path 2 — Legacy Standard (`com.valzevox.eclipsemobile`) with a **New** Signing Certificate (Key Cutover)
- **Package ID:** `com.valzevox.eclipsemobile` -> `com.valzevox.eclipsemobile` (unchanged).
- **Signing cert:** Different from the previously installed app.
- **In-place OTA update:** **Blocked by Android.** `AppUpdater.java` enforces `sameSigner(signers(current), signers(archive))`, and the Android package installer itself rejects mismatched signatures (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`).
- **Why APK Signature Scheme v3 key-rotation lineage does NOT revoke a compromised key:**
  - The legacy keystore (`android/eclipse-release.jks`, blob `8bbe1fe1...`) and historic fallback signing literals remain reachable in public Git history (see `docs/release/eclipse-mobile-v1.3.0-security-audit.md`, **P0-1**). Moving a previously committed keystore into GitHub Secrets does **not** revoke it.
  - Even if a new keystore were rotated using APK Signature Scheme v3 proof-of-rotation lineage, **v3 lineage establishes trust forward without revoking trust in the compromised legacy key for devices still holding old installs.** Anyone possessing the compromised historical key could still sign spoofed APKs targeting un-updated devices.
  - When the owner executes a clean-break cutover to a brand-new offline-generated signing key, users must treat it as **Backup -> Uninstall -> Install new Universal APK -> Restore**.
- **Expected outcome:** Complete data reset inside app-private storage after uninstall, plus Scoped Storage ownership detachment for previously saved `Music/Eclipse` files (see Section 3).

### Path 3 — Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`)
- **Package ID:** `com.spotify.music` -> `com.valzevox.eclipsemobile` (**different Android package boundary**).
- **In-place OTA update:** **Impossible.** Android treats these as two completely separate applications. They cannot share app-private storage, `localStorage`, IndexedDB, notification channels, widgets, or encrypted sessions.
- **In-app updater behavior:** On `com.spotify.music`, `src/renderer/ui/update-notifier.js` explicitly refuses to select or download the Universal APK (even if marked blocked or mandatory) and displays a localized Vietnamese migration modal directing the user to back up, uninstall, install the Universal APK, and restore.
- **Side-by-side caveat:** Android technically allows installing `com.valzevox.eclipsemobile` alongside `com.spotify.music`, so **export all profile backups from `com.spotify.music` before uninstalling it**. Remove the legacy `com.spotify.music` package after confirming backups restore cleanly so duplicate notifications, MediaSession conflicts, or widgets do not persist.
- **Vivo / iQOO Island note:** Runtime OriginOS `VivoIsland` support remains inside `com.valzevox.eclipsemobile`, but OS-level behavior on Vivo/iQOO under the new package ID is **UNVERIFIED (pending real-device QA)**.

---

## 3. Exact Data Migration Matrix

All behavior below is verified directly against current source files in `release/v1.3.0-prep` (`a6cbd45`, including merged PR #2 `a28888e`): `src/renderer/features/backup-core.js`, `src/renderer/features/backup.js`, `src/renderer/features/profiles-core.js`, `mobile/shims/store.js`, `mobile/bridge.js`, `mobile/state-store.js`, `mobile/listenbrainz.js`, and `android/app/src/main/AndroidManifest.xml`.

| Data Category | Storage Location / Keys | Path 1: Same-Signer In-Place | Path 2: New-Signer Cutover | Path 3: Legacy Vivo -> Universal | JSON Profile Backup Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Active profile data** (playlists, favorites, history, Encore stats, settings) | `localStorage` plain keys (`default`) or active `eclipse_p:<id>:*` | Preserved in place | Wiped on uninstall | Not shared across package ID | **Included** for the **currently open** profile only (`backup-core.js:158-162`) |
| **Additional profiles** | `eclipse_profiles`, `eclipse_profile_active`, `eclipse_p:<id>:*` | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** by `NEVER` (`backup-core.js:141`). Switch into each profile and export a separate backup file per profile! |
| **Connected music accounts & sessions** | App-private `ytm-accounts.enc`, `sc-accounts.enc`, `sp-accounts.enc`, `.ytm-master-key.bin`, `eclipse_secret_*` | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (`eclipse_secret_`, `eclipse_lastfm_(?!enabled$)`). Users must re-sign in after reinstall. *(Note: mobile `__eclipseVault` stores `eclipse_secret_*` in plaintext device-scoped WebView `localStorage`; see Security Audit **P2-2**.)* |
| **ListenBrainz token (`eclipse_listenbrainz_token`)** | Profile-local WebView `localStorage` (`mobile/listenbrainz.js:4,26,29`) | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded & stripped (PR #2 verified, `a28888e` / `a6cbd45`):** `NEVER` (`backup-core.js:144`) blocks export in `makeBackup()`, `fromRiff()` maps legacy `riff_listenbrainz_token` so `readBackup()` strips it into `skipped` (`backup-core.js:219,233,235`), `keepOnRestore()` returns `true` (`backup-core.js:155`), and `profiles-core.js` keeps it **per-profile** (not in `DEVICE`). Re-enter manually after uninstall. *(Residual limit: plaintext WebView `localStorage`; Security Audit **P2-1**.)* |
| **Shared downloads** (`Music/Eclipse`, fallback `Documents/Eclipse`) | `Directory.ExternalStorage` (`mobile/shims/store.js:23-24`; `.webm` saved as `.mka`) | Preserved and still owned by the app | **Files remain on disk, but Android 11+ Scoped Storage ownership detaches** after uninstall/reinstall | **Files remain on disk, but Android 11+ Scoped Storage ownership detaches** under new UID/package | Audio files are **not** inside JSON backups. Per `mobile/shims/store.js:245-247`, when Android 11+ refuses overwriting a detached file, Eclipse falls back to app-private storage. |
| **Private downloads** | `Directory.Data` (`Eclipse/Downloads`, Android 10 or refused public writes) | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (audio bytes and legacy `eclipse_downloaded_tracks` excluded at `backup-core.js:145`). Re-download if not in `Music/Eclipse`. |
| **Cached tracks** | App-private cache under `Directory.Data` (legacy `eclipse_cached_tracks` removed in `library-hub.js:160`) | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (audio bytes and legacy `eclipse_cached_tracks` excluded at `backup-core.js:145`). Rebuilt automatically during playback. |
| **Local audio imports** | Track records with `local_*` IDs referencing local files | Preserved in place | Records lost unless backed up; audio files remain where user stored them | Records lost unless backed up; audio files remain where user stored them | Backup keeps **library ID only**, not the audio file bytes or original path (`backup-core.js:55-58, 111`). Re-import/relocate source files on reinstall. |
| **Custom backgrounds & custom CSS** | `eclipse_custom_css`, `eclipse_bg_url`, `eclipse_bg_vpath`, `eclipse_banner_media` | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (`backup-core.js:142`). Re-apply custom backgrounds and CSS manually. |
| **Sync group links & device identity** | `eclipse_sync_*` (`src/renderer/features/sync.js:19`) | Preserved in place | Wiped on uninstall | Not shared across package ID | **Excluded** (`backup-core.js:141`). Re-link via QR/code after reinstall. Restoring a backup into a linked profile syncs replaced data to linked devices (`src/renderer/features/backup.js:154-155`). |
| **Device-bound & installation keys** | `eclipse_exit_reports`, `eclipse_installed_flavor`, `eclipse_installed_asset_pattern`, `eclipse_durable_v1`, `eclipse_idb_migrated_v1`, `eclipse_first_launch_*`, `eclipse_perm_intro_done`, `eclipse_island_(asked|refused_seen)`, `eclipse_accounts_synced_at`, `eclipse_yt_after_switch` | Preserved in place | Wiped/reset on uninstall | Reset on package change | **Excluded** by `NEVER` (`backup-core.js:144-147`); first 5 keys are also device-scoped in `profiles-core.js:26-27` (`DEVICE`). Recreated automatically on fresh launch/install. |
| **Widgets, Quick Tile & Island/notification state** | `EclipseWidgetProvider`, `EclipseQuickTileService`, notification channels, `eclipse_island_*`, `eclipse_bg_asked`, `eclipse_perm_intro_done` | Preserved in place | Reset on uninstall | Reset on package change | **Excluded.** Re-add home-screen widget / Quick Settings tile and re-configure Island toggles after reinstall. |
| **Android runtime permissions** | `POST_NOTIFICATIONS`, `REQUEST_INSTALL_PACKAGES`, `SYSTEM_ALERT_WINDOW`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, API <=29 storage (`AndroidManifest.xml:4,112,119,123-125`) | Preserved in place | Reset on uninstall | Reset on package change | Re-grant through the first-run screen or Android Settings (`POST_PROMOTED_NOTIFICATIONS` at line `115` is install-time on Android 16+). |

> **Android Auto Backup note:** `AndroidManifest.xml:7` declares `android:allowBackup="true"`. Android cloud/ADB backup **never** transfers app data across different package IDs (`com.spotify.music` -> `com.valzevox.eclipsemobile`) or across incompatible signing certificates. Do not rely on OS Auto Backup for Path 2 or Path 3.

> **Excluded-items summary (Paths 2 & 3):** Always expect to manually re-create or re-enter **(1)** additional profiles (if not backed up individually), **(2)** connected account/session tokens and ListenBrainz tokens, **(3)** private downloads and cached tracks, **(4)** local audio file bytes/paths, **(5)** custom CSS and backgrounds, **(6)** Sync group/device links, and **(7)** widgets, Quick Tile, Island toggles, and Android permission grants.

---

## 4. Step-by-Step User Migration Procedure (Paths 2 & 3)

1. **Record your profile list and custom tweaks.** Note any additional profile names, custom CSS, custom background image/URL, ListenBrainz token (if you use scrobbling), and connected music accounts.
2. **Export each profile separately.** Open `Settings -> Storage -> Back up this profile` and save the `.json` file outside app-private storage (e.g., `Downloads` or cloud drive). Switch to every other profile and repeat. *(PR #2 ensures `eclipse_listenbrainz_token` is excluded from new exports; still store backups privately because they contain your listening history and playlists.)*
3. **Verify exported files** exist, are non-empty, and are readable JSON before uninstalling.
4. **Confirm your `Music/Eclipse` folder** (or `Documents/Eclipse`) if you keep offline downloads, and keep original local audio files safe.
5. **Uninstall the old app** (required for Path 2 signature cutover; strongly recommended after restore for Path 3 to avoid duplicate controls/widgets).
6. **Install the Universal APK** (`Eclipse.apk` / `Eclipse-v1.3.0.apk`, package `com.valzevox.eclipsemobile`) only after verifying its official GitHub Release SHA-512 checksum.
7. **Restore each profile** via `Settings -> Storage -> Restore backup` (create additional profiles first if needed, switch into each one, then restore its matching file).
8. **Note on legacy backups:** Older backups that contained `eclipse_listenbrainz_token` or legacy `riff_listenbrainz_token` have those keys automatically stripped (`skipped`) during restore on `v1.3.0` (`backup-core.js:144,219,233,235`), while valid playlists, favorites, history, and settings restore normally.
9. **Re-sign in, re-link, and re-grant permissions:** Reconnect music accounts, re-enter ListenBrainz token per profile if needed, re-link Sync groups, re-apply custom CSS/backgrounds, re-add widgets / Quick Settings tile, and re-grant notification, install, overlay Island, and battery optimization permissions.
10. **Verify offline downloads & local audio:** Confirm playback of `Music/Eclipse` downloads (noting Android 11+ may keep newly saved replacements in private storage) and re-import local audio folders if needed.

---

## 5. Required Real-Device QA Test Matrix

Every scenario below MUST be executed and recorded before removing the pre-release hold on `v1.3.0`.

| # | Scenario | Device / OS Target | Key Assertions | Status |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Legacy Standard (`com.valzevox.eclipsemobile`) **same-signer** -> Universal `v1.3.0` | Android 11+ device with `v1.2.0` Standard installed | In-place install succeeds; `versionCode` `10200 -> 10300`; profiles, accounts, queue, `Music/Eclipse`, widgets, permissions preserved; updater uses `packages.universal` | **UNVERIFIED (pending real-device QA)** |
| 2 | Legacy Standard (`com.valzevox.eclipsemobile`) **new-signer** -> Universal `v1.3.0` | Android 11+ device with `v1.2.0` Standard installed | In-place update cleanly rejected (`sameSigner` check + OS signature mismatch); Backup -> Uninstall -> Install -> Restore succeeds per profile; detached `Music/Eclipse` behavior verified; `eclipse_listenbrainz_token` absent from export and stripped on legacy restore | **UNVERIFIED (pending real-device QA)** |
| 3 | Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`) `v1.3.0` | Vivo/iQOO or Android 11+ device with `v1.2.0` Vivo installed | Updater refuses Universal APK on `com.spotify.music` (even blocked/mandatory) and displays Vietnamese migration modal; Backup -> Uninstall -> Install Universal -> Restore succeeds; no cross-package crash; residual `com.spotify.music` behavior checked | **UNVERIFIED (pending real-device QA)** |
| 4 | **Fresh install** of Universal APK (`com.valzevox.eclipsemobile`) | Clean Android 10 and Android 11+ devices | Clean onboarding, first-run permissions flow, playback, Music Video, search, lyrics sync, downloads to `Music/Eclipse`, backup/restore, widget placement | **UNVERIFIED (pending real-device QA)** |
| 5 | **Vivo / iQOO** running new Universal APK (`com.valzevox.eclipsemobile`) | Real Vivo or iQOO device on OriginOS | `islandState()` reports `"universal"` package flavor and runtime `vendor: "vivo"`; `VivoIsland` notification / Origin Island behavior vs `IslandOverlay` fallback verified; media controls, lockscreen, and background playback verified | **UNVERIFIED (pending real-device QA)** |
| 6 | **Samsung / Xiaomi / Pixel** running new Universal APK (`com.valzevox.eclipsemobile`) | At least one Samsung, Xiaomi, or Pixel device | `IslandOverlay` over other apps, notification controls, Android 16 promoted notification (if tested on API 36), widgets, Quick Settings tile, Scoped Storage writes, auto-updater UI & Retry | **UNVERIFIED (pending real-device QA)** |

---

## 6. Rollback & Safety Notes

- **Rollback to `v1.2.0` Standard (`com.valzevox.eclipsemobile`)** is blocked by Android downgrade protection (`10300 -> 10200`) unless the user uninstalls first, losing app-private data not exported in backups.
- **No published `v1.3.0` release or tag exists** until all CI, security (**P0-1**, **P0-2**, **P1-1**, **P1-2**), merge-to-`main`, Draft Release, and real-device QA gates pass.
- **Zero plaintext secret values** belong in this document or in GitHub release assets.

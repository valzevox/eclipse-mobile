# Eclipse Mobile — Android Signing Key Migration Assessment (`v1.2.0` → `v1.3.0`)

> **Migration / Release Status:** **`RELEASE_BLOCKED`**
> **Reason:** `v1.2.0` → `v1.3.0` requires a **100% clean-break migration** (incompatible signing cert + legacy Vivo `applicationId` removal), exhibits a confirmed **`v1.2.0` OTA bootstrap trap**, carries a **Scoped Storage / `READ_MEDIA_AUDIO` gap** for detached offline files, and remains **`NOT DEVICE VERIFIED`** across all physical-device migration scenarios.
> **Effective Date:** `2026-12-27` | **Source Audited:** `D:\Eclipse\eclipse-mobile-governance-docs` @ `63a0d0557d6d6fc711965b8c39611b68157945d7` + live published `v1.2.0` APKs (`release id: 490925650`)
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## 1. Verified Published `v1.2.0` APKs (`release id: 490925650`)

Both APKs (and their compatibility aliases) were downloaded into a temporary directory, matched against GitHub Release asset SHA-256 digests and `latest.json` (`id: 914895132`, `987` B, `301` live downloads), inspected read-only, and deleted afterward.

| Asset (alias equality) | Size (B) | SHA-256 | SHA-512 (Base64, matches `latest.json`) | `package` | `versionCode` / `versionName` | SDK / Backup Flags |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `Eclipse-v1.2.0.apk` == `Eclipse.apk` | `8,019,302` | `2e8b223400520b923c03a7c679b484eededb01f874d43b19ff10af37003ca6b5` | `JKYktPMsKDVgFrQTDhqMd6OFgWC3CeHYoDXrHkAiMx4nNe2lWyJeqS56/C7VO/9He8Zc0CSxY2JQDYLGa5g2ew==` | `com.valzevox.eclipsemobile` | `10200` / `1.2.0` | `minSdk=24`, `targetSdk=36`, `compileSdk=36`, `allowBackup=true`, `requestLegacyExternalStorage=true` |
| `Eclipse-v1.2.0-vivo.apk` == `Eclipse-vivo.apk` | `8,019,294` | `a5d7471990b28c9e367d439f828703d13c9cf74942f9081587cd091664909bef` | `RmC8vEQpYE//WV0zUik2ZHPVSZXW2LI3JuLh2XviYw4/bz+xiFFNf+WnOx3Knj8pqhkwADD+cmM21bhR/zeOLQ==` | `com.spotify.music` | `10200` / `1.2.0` | `minSdk=24`, `targetSdk=36`, `compileSdk=36`, `allowBackup=true`, `requestLegacyExternalStorage=true` |

### Verified APK Signature Schemes (Both `v1.2.0` APKs)

| Scheme / Block ID | Present? | Details |
| :--- | :---: | :--- |
| **v1 / JAR signing** | **NO** | `keytool -printcert -jarfile` reports `Not a signed jar file`; `0` `.RSA`/`.DSA`/`.EC`/`.SF`/`MANIFEST.MF` entries in `META-INF/`. |
| **v2 (`0x7109871a`)** | **YES** | Length `1522` B, alg `0x103`, 1 signer, 1 DER X.509 cert (`876` B). (`cd_offset=7976916` Standard, `7976908` Vivo.) |
| **v3 (`0xf05368c0`)** | **NO** | Absent in both APKs. |
| **v3.1 (`0x1b93ad61`)** | **NO** | Absent in both APKs. |
| Other APK Sig Block pairs | YES | `0x504b4453` (SDK Dependency Info, `4554` B) and `0x42726577` (Verity Padding, `2048` B). |

> **Audit Tooling Caveat:** Android SDK build-tools (`apksigner`, `aapt`, `aapt2`, `apkanalyzer`) were **not** installed on the audit host. Manifests and `APK Sig Block 42` entries were parsed with a read-only Python AXML/block parser, and DER certs were inspected via `keytool -printcert` (`JDK 21`). Full cryptographic verification of APK digest signatures requires `apksigner verify` on a host with Android SDK build-tools.

---

## 2. Old Compromised Certificate vs New Production Certificate

| Property | Old `v1.2.0` Cert (**BANNED / COMPROMISED**) | New Production Cert (`eclipse-mobile-production-v1-cert.pem`) |
| :--- | :--- | :--- |
| **SHA-256** | `52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8` | `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358` |
| **SHA-1** | `14:17:CA:5F:0A:8B:0D:92:7F:53:B6:E9:D4:A3:6A:06:4D:54:97:F5` | `CE:82:9F:12:6B:C7:AE:77:16:BB:1F:A7:C1:9E:3F:8D:B5:42:3A:18` |
| **Subject / Issuer DN** | `CN=Eclipse, OU=Mobile, O=Valzevox, L=HCMC, ST=HCMC, C=VN` | `CN=Eclipse Mobile Release` |
| **Serial** | `cd9583ca6b6f507a` | `5e7d6a7a7abd041a` |
| **Key / Signature** | 2048-bit RSA / `SHA384withRSA` | 2048-bit RSA / `SHA256withRSA` |
| **Validity Window (ICT)** | `2026-11-02` to `2054-03-20` | `2026-12-27` to `2054-05-14` |
| **Match on `v1.2.0` APKs** | **CONFIRMED MATCH** on BOTH `Eclipse-v1.2.0.apk` and `Eclipse-v1.2.0-vivo.apk` | **CERT MISMATCH** (`52780b5b... != 37ea7fbe...`) |

**Consequence:** **100% of `v1.2.0` Standard users are on Path 2 (Signing Key Cutover), NOT Path 1 (same-signer in-place upgrade).** All `v1.2.0` Vivo users (`com.spotify.music`) additionally cross an `applicationId` boundary to `com.valzevox.eclipsemobile`.

---

## 3. Android Package Manager & `AppUpdater.java` Behavior

- **Android Package Manager (`com.android.server.pm`):**
  - Installing `v1.3.0` (`com.valzevox.eclipsemobile`, `37ea7fbe...`) over `v1.2.0` Standard (`com.valzevox.eclipsemobile`, `52780b5b...`) fails unconditionally with **`INSTALL_FAILED_UPDATE_INCOMPATIBLE`**.
  - Installing `v1.3.0` (`com.valzevox.eclipsemobile`) on a device running `v1.2.0` Vivo (`com.spotify.music`) installs as a **separate application** (different UID, private sandbox, notifications/controls).
- **`v1.3.0` in-app updater (`android/app/src/main/java/.../AppUpdater.java:365-395`, `MediaControlsPlugin.java:359-362,548-550,610-665`):**
  - `verifyApk()` enforces exact `packageName` match (`:371`), strictly increasing `versionCode` (`next > cur`, `:375`), and `sameSigner()` (`:376-378,391-395`).
  - Uses `GET_SIGNING_CERTIFICATES` on API 28+ (`getSigningCertificateHistory()` for single-signer; `getApkContentsSigners()` for multi-signer) and deprecated `GET_SIGNATURES` on API 24–27.
  - `install()` (`:318,323`) re-verifies SHA-512 and `verifyApk()` before calling PackageInstaller.
- **Target build metadata (`63a0d05`):** `android/variables.gradle:2-4` and `android/app/build.gradle:7,29,38` set `minSdkVersion = 24`, `compileSdk/targetSdk = 36`, `applicationId "com.valzevox.eclipsemobile"`, `versionCode = 10300`, `versionName = 1.3.0`.

---

## 4. CRITICAL `v1.2.0` Bootstrap Trap & Doc/Modal Drifts

Verified directly via `git show v1.2.0:...` and `63a0d05`:

1. **`v1.2.0` Vivo (`com.spotify.music`) OTA fallback trap:** `v1.2.0` Vivo has **no** `legacyVivo` guard and **no** `AppUpdater.java`. In `v1.2.0:src/renderer/ui/update-notifier.js`, when `packages.vivo` is removed from `latest.json` while `packages.standard` remains as a compatibility alias, Step 3 (`if (pkgs.standard && pkgs.standard.url)`) falls back to offering and downloading the Universal `com.valzevox.eclipsemobile` APK — then fails inside `v1.2.0` `MediaControlsPlugin.verifyApkSecurity()` with `SecurityException("packageName mismatch: expected com.spotify.music but got com.valzevox.eclipsemobile")`.
2. **`v1.2.0` Standard (`com.valzevox.eclipsemobile`) signature-mismatch trap:** `v1.2.0` Standard downloads `Eclipse.apk` via `packages.standard` and then fails inside `v1.2.0`'s `verifyApkSecurity()` due to the cert mismatch. Neither `v1.2.0` nor `63a0d05` (`src/renderer/ui/update-notifier.js:588-597,735-753`) displays a migration-guide modal for `signature mismatch` — only `legacyVivo` triggers it (`:735-753`), which executes only inside `v1.3.0+`.
3. **Migration modal & doc drifts at `63a0d05`:**
   - `docs/release/universal-apk-migration-v1.3.0.md:5` cites `update-notifier.js:11` for `MIGRATION_GUIDE_URL` (actual line is `src/renderer/ui/update-notifier.js:21`).
   - `docs/release/universal-apk-migration-v1.3.0.md:3` cites stale `origin/dev @ 429d6947...` (live `dev` is `18db2b4`, PR #13 head `63a0d05`).
   - `src/renderer/ui/update-notifier.js:297-350,748-749`: `renderMarkdown` renders `MIGRATION_GUIDE_URL` as plain text (not a clickable link), and `Got it` (`:558-561`) only dismisses with no Backup/Guide action button.

---

## 5. APK Signature Scheme v3 Proof-of-Rotation Analysis — **REJECTED / NOT RECOMMENDED**

Using APK Signature Scheme v3 proof-of-rotation (`0x3ba06f8c`) to preserve seamless upgrades from `v1.2.0` Standard is **rejected** for four independent reasons:

1. **Compromised-key security risk:** Building a v3 rotation lineage requires signing the lineage proof with the **old compromised key** (`52780b5b...`, reachable in public Git history). Any adversary holding the old key can still sign spoofed APKs targeting un-updated installs or abuse lineage trust; this defeats clean-break revocation.
2. **Android API 24–27 ignores v3:** `minSdkVersion = 24` (`android/variables.gradle:2`). Devices on Android 7.0–8.1 (API 24–27) ignore v3 blocks completely and fall back to v2/v1 (`AppUpdater.java:367,388` also falls back to `GET_SIGNATURES`).
3. **Cannot bridge legacy Vivo:** v3 rotation never bridges a different `applicationId` (`com.spotify.music` → `com.valzevox.eclipsemobile`).
4. **No v3 baseline in `v1.2.0`:** Both published `v1.2.0` APKs carry **v2 only** (zero v3/v3.1 block). Clean-break rotation to `37ea7fbe...` is the correct cryptographic posture.

---

## 6. Recommended Lowest-Data-Loss Migration Path & Verified Backup Gaps

### Recommended User Migration Path (Clean-Break)
1. **Export a backup separately for EVERY profile** inside `v1.2.0` before uninstalling (and store exported files outside the app's private sandbox).
2. **Uninstall the old app** (`v1.2.0` Standard `com.valzevox.eclipsemobile`, or legacy Vivo `com.spotify.music`). *(Legacy Vivo users may optionally install Universal `v1.3.0` side-by-side first to confirm backup restore before uninstalling `com.spotify.music`, avoiding duplicate media controls afterward.)*
3. **Install Universal `v1.3.0`** (`com.valzevox.eclipsemobile`, signed by `37ea7fbe...`).
4. **Restore backup per profile** inside `v1.3.0`.
5. **Manually reconnect excluded accounts, tokens, custom UI media, downloads, permissions, and home-screen widgets.**

### Verified Backup Gaps (`63a0d05` Source Audit)

| # | Gap | Exact Source Evidence | User Impact |
| :---: | :--- | :--- | :--- |
| 1 | **Active profile only** | `backup.js:115-124`; `backup-core.js:141` excludes `eclipse_p:*`, `eclipse_profiles`, `eclipse_profile_active` | Users with multiple profiles must switch to and export/restore each profile individually. |
| 2 | **Credentials & tokens excluded** | `eclipse_secret_*` (incl. account files & `__eclipseVault`, which does not match `KEY_RE` at `backup-core.js:137`), `eclipse_lastfm_(?!enabled$)` (`:142`), `eclipse_listenbrainz_token` (`:144`, `mobile/listenbrainz.js:4`) | Must re-authenticate accounts and re-enter Last.fm / ListenBrainz tokens after reinstall. |
| 3 | **Custom UI & sync state excluded** | `eclipse_custom_css*`, `eclipse_bg_(?:url|vpath)`, `eclipse_banner_media` (`:142`), `eclipse_sync_*` (`:141`) | Custom CSS, backgrounds, banners, and sync links are not backed up. Restoring into a linked profile propagates changes to linked devices (`backup.js:154-155`). |
| 4 | **Private audio/downloads/cache/local paths** | Private `Directory.Data` (`mobile/shims/store.js:11`) wiped on uninstall; `eclipse_downloaded_tracks` & `eclipse_cached_tracks` excluded (`backup-core.js:145`); `local_*` keeps library ID only (`:55-58,111`) | Offline downloads, cache, and local-file path references are lost and must be re-downloaded or re-imported. |
| 5 | **Scoped Storage / `READ_MEDIA_AUDIO` gap** | `AndroidManifest.xml:123-124` declares only `READ/WRITE_EXTERNAL_STORAGE` with `maxSdkVersion="29"` — **`READ_MEDIA_AUDIO` is NOT declared** | On Android 11+/13+ (`targetSdkVersion=36`), after uninstall/reinstall (new UID/signer/package), detached `Music/Eclipse` files (`.webm` saved as `.mka`, `store.js:36`) cannot be overwritten (fallback to private storage at `store.js:245-247`) and **may be unreadable/unenumerable via `Filesystem.readdir`** without `READ_MEDIA_AUDIO` or SAF picker. |
| 6 | **IndexedDB & OS Auto Backup** | `eclipse_durable_v1` / `eclipse_idb_migrated_v1` excluded (`backup-core.js:146`; `mobile/state-store-core.js:2` migrates queue/history/playlists/liked); `android:allowBackup="true"` (`AndroidManifest.xml:7`) does **not** bridge signer or package changes | OS Auto Backup cannot restore across a cert or package-ID cutover. *(Minor hygiene: duplicate conditions at `backup-core.js:226-227`.)* |

---

## 7. `NOT DEVICE VERIFIED` Matrix (All Pending Real-Device QA)

Every runtime/device scenario below is **`NOT DEVICE VERIFIED`** (matching all 9 QA scenarios marked `UNVERIFIED` in `docs/release/universal-apk-migration-v1.3.0.md:120-130`):

- `[ ]` Physical-device `v1.2.0` Standard (`52780b5b...`) → Universal `v1.3.0` (`37ea7fbe...`) rejection (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) and in-app error UX.
- `[ ]` Physical-device `v1.2.0` Vivo (`com.spotify.music`) fallback download & `SecurityException` UX against `latest.json` without `packages.vivo`.
- `[ ]` Android 11+/13+ detached `Music/Eclipse/*.mka` read/enumeration/overwrite behavior after reinstall (`READ_MEDIA_AUDIO` gap).
- `[ ]` OriginOS / Vivo dynamic island detection under canonical `com.valzevox.eclipsemobile`.
- `[ ]` Fresh install of signed Universal `v1.3.0` on API 29 and API 30+ devices.
- `[ ]` Multi-profile Backup → Uninstall → Install → Restore → Reconnect flow (confirming zero data loss beyond documented exclusions).
- `[ ]` `apksigner verify --verbose --print-certs` on real CI-signed Universal `v1.3.0` APK (confirming `37ea7fbe...` + v2/v3 blocks).
- `[ ]` Live OTA end-to-end download, SHA-512 verification, and installer handoff.
- `[ ]` Clear user-facing migration communication plan addressing the `v1.2.0` bootstrap trap.

---

## 8. Mandatory Unblock Criteria (Before Lifting `RELEASE_BLOCKED`)

1. Owner explicitly approves the clean-break migration plan and release communication addressing the `v1.2.0` Standard & Vivo bootstrap traps (plus deciding whether to fix `update-notifier.js` link/CTA and `READ_MEDIA_AUDIO` / SAF handling before or after `v1.3.0`).
2. Update stale citations in `docs/release/universal-apk-migration-v1.3.0.md` (`:3` commit SHA and `:5` `MIGRATION_GUIDE_URL` line `:21`).
3. Pass all required physical-device QA scenarios in Section 7 and record device/OS/API evidence.
4. Confirm CI-signed `v1.3.0` Universal APK passes `apksigner verify` with exact fingerprint `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`.

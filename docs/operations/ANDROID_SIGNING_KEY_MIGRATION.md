# Eclipse Mobile — Android Signing Key Migration Assessment (`v1.2.0` → `v1.3.0`)

> **Migration / Release Gate:** **`ANDROID_SIGNING_KEY_MIGRATION: RELEASE_BLOCKED`** | **`STABLE_RELEASE_READY: BLOCKED`**
> **Overall Summary Status:** `BLOCKED` (clean-break migration required; `v1.2.0` OTA bootstrap trap confirmed; `READ_MEDIA_AUDIO` gap; 6 backup gaps; `NOT_DEVICE_VERIFIED` across all 9 real-device scenarios)
> **Effective Date:** `2026-12-27` | **Live Audited Ref:** `origin/dev` @ `95d6f6efc8bcdd62d349db53bd0cee87e651ddf2` (PR #13 merged + `739e170`) + live published `v1.2.0` (`release id: 490925650`, unchanged)
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## 0. Changes after Wave 8 (`RELEASE_BLOCKED` stays)

The sections below describe `95d6f6e`. Since then, in code, **not verified on physical devices**:

- **`READ_MEDIA_AUDIO` gap (gap 5):** declared, with `READ_EXTERNAL_STORAGE` up to Android 12 (`maxSdkVersion="32"`). Asked for only from `Settings -> Storage -> Songs from an earlier install` or once after a restore. It gives back reading; Android still does not let the new install overwrite those files, so the fallback to private storage stays.
- **Signer mismatch:** the update window tells people to back up every profile and reinstall, and opens the guide. This helps updates from `v1.3.0` on; people on `v1.2.0` do not have it, so release notes and the website must still tell them.
- **Gap 1 (active profile only):** the format is unchanged; the message after a backup reminds of the other profiles. After a restore Eclipse says that music accounts need a new sign-in (gap 2).
- **Open:** gaps 3, 4 and 6 are unchanged, and so are all real-device scenarios.
- **First signed Dev Build with the new key (run `52059031788`, `860e688`):** published to the `dev-build` pre-release. Checked after download: one APK (`com.valzevox.eclipsemobile`, `1.3.0` / `10300`), one signer `37ea7fbe...6358`, hashes and sizes equal to `dev-latest.json`; `v1.2.0` unchanged. The four obsolete assets were removed. (The run before it, `52057420597`, stopped at signing because of a wrong secret and published nothing.) Not installed on a physical device yet.

---

## 1. Wave 8 Revalidation (`18db2b4..95d6f6e`) & Live `v1.2.0` (`490925650`)

- **Zero drift in Android/backup/updater/migration-doc files (`PASS_VERIFIED`):** `git diff --name-only 18db2b4..95d6f6e` (`24` files: `9` PR #13 + `15` `739e170`, `0` overlap) modified **`0` files** under `android/`, `AppUpdater.java`, `MediaControlsPlugin.java`, `AndroidManifest.xml`, `build.gradle`, `backup-core.js`, `backup.js`, `store.js`, `update-notifier.js`, or `docs/release/universal-apk-migration-v1.3.0.md`.
- **Zero `v1.3*` tags on `origin` (`PASS_VERIFIED`):** `git ls-remote --tags origin "refs/tags/v1.3*"` returns `0` tags.
- **No old key reuse in repo / workflows (`PASS_VERIFIED`):** `0` tracked/present `*.jks`/`*.keystore`/`*.p12`/`*.pfx`. Compromised `52780b5b...` appears solely as `COMPROMISED_CERT_SHA256` fatal-reject pin (`dev-build.yml:211,336`; `release.yml:219,360` at `95d6f6e`). `EXPECTED_CERT_SHA256`/`PINNED_CERT_SHA256` enforce `37ea7fbe...` (`dev-build.yml:210,340,592`; `release.yml:218`).
- **Live `v1.2.0` release `490925650` (`PASS_VERIFIED` unchanged):** `updated_at: 2026-12-21T08:57:34Z`, `draft: false`, `prerelease: false`, 8 assets with identical IDs, sizes, and SHA-256 digests. `latest.json` (`914895132`, `987` B) live `download_count` is **`310`** (baseline doc had `301`).

| Asset (alias equality) | Size (B) | SHA-256 | SHA-512 (Base64, matches `latest.json`) | `package` | `versionCode` / `versionName` | SDK / Backup Flags |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| `Eclipse-v1.2.0.apk` (`914895130`) == `Eclipse.apk` (`914895143`) | `8,019,302` | `2e8b223400520b923c03a7c679b484eededb01f874d43b19ff10af37003ca6b5` | `JKYktPMsKDVgFrQTDhqMd6OFgWC3CeHYoDXrHkAiMx4nNe2lWyJeqS56/C7VO/9He8Zc0CSxY2JQDYLGa5g2ew==` | `com.valzevox.eclipsemobile` | `10200` / `1.2.0` | `minSdk=24`, `targetSdk=36`, `compileSdk=36`, `allowBackup=true`, `requestLegacyExternalStorage=true` |
| `Eclipse-v1.2.0-vivo.apk` (`914895136`) == `Eclipse-vivo.apk` (`914895147`) | `8,019,294` | `a5d7471990b28c9e367d439f828703d13c9cf74942f9081587cd091664909bef` | `RmC8vEQpYE//WV0zUik2ZHPVSZXW2LI3JuLh2XviYw4/bz+xiFFNf+WnOx3Knj8pqhkwADD+cmM21bhR/zeOLQ==` | `com.spotify.music` | `10200` / `1.2.0` | `minSdk=24`, `targetSdk=36`, `compileSdk=36`, `allowBackup=true`, `requestLegacyExternalStorage=true` |

### Verified APK Signature Schemes (Both `v1.2.0` APKs)

| Scheme / Block ID | Present? | Details |
| :--- | :---: | :--- |
| **v1 / JAR signing** | **NO** | `keytool -printcert -jarfile` reports `Not a signed jar file`; `0` `.RSA`/`.DSA`/`.EC`/`.SF`/`MANIFEST.MF` entries. |
| **v2 (`0x7109871a`)** | **YES** | Length `1522` B, alg `0x103`, 1 signer, 1 DER X.509 cert (`876` B). (`cd_offset=7976916` Standard, `7976908` Vivo.) |
| **v3 (`0xf05368c0`)** / **v3.1 (`0x1b93ad61`)** | **NO** | Absent in both APKs. |
| Other APK Sig Block pairs | YES | `0x504b4453` (SDK Dependency Info, `4554` B) and `0x42726577` (Verity Padding, `2048` B). |

> **Audit Tooling Caveat:** Baseline inspection used a read-only Python AXML/block parser and `keytool -printcert` (`JDK 21`); Wave 8 confirmed identical asset IDs/sizes/SHA-256 without re-downloading APK bytes. Full cryptographic verification of CI-signed `v1.3.0` APKs requires `apksigner verify` on a host with Android SDK build-tools (`BLOCKED` until first signed build).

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
| **Match on `v1.2.0` APKs** | **CONFIRMED MATCH** on BOTH Standard & Vivo APKs | **CERT MISMATCH** (`52780b5b... != 37ea7fbe...`) |

**Consequence:** **100% of `v1.2.0` Standard users are on Path 2 (Signing Key Cutover), NOT Path 1.** All `v1.2.0` Vivo users (`com.spotify.music`) additionally cross an `applicationId` boundary to `com.valzevox.eclipsemobile`.

---

## 3. Consolidated Blocker & Status-Vocabulary Table (`95d6f6e`)

| Item / Blocker | Status | Exact Evidence at `95d6f6e` |
| :--- | :---: | :--- |
| Zero Android/backup/updater/migration-doc drift (`18db2b4..95d6f6e`) | `PASS_VERIFIED` | `0` target files changed across `18db2b4..95d6f6e`. |
| Live `v1.2.0` (`490925650`) unchanged & `0` `v1.3*` tags | `PASS_VERIFIED` | `updated_at: 2026-12-21T08:57:34Z`, `latest.json` downloads `310`. |
| No old key reuse in repo / workflows | `PASS_VERIFIED` | `0` keystore files tracked; `52780b5b...` fatal-reject only; `37ea7fbe...` pinned. |
| `v1.2.0` v2-only + compromised `52780b5b...` (Standard + Vivo) | `BLOCKED` | Forces 100% Path 2 clean-break (+ `applicationId` cutover for Vivo). |
| APK Sig Scheme v3 proof-of-rotation (`0x3ba06f8c`) | `NOT_APPLICABLE` | Rejected: requires compromised key lineage, ignored on API 24–27 (`minSdkVersion=24`), cannot bridge `com.spotify.music`, no v3 baseline in `v1.2.0`. |
| `v1.2.0` Standard/Vivo OTA bootstrap trap | `BLOCKED` | `v1.2.0:src/renderer/ui/update-notifier.js:130-136` falls back to `pkgs.standard`; `v1.2.0:.../MediaControlsPlugin.java:463-508` throws `SecurityException("packageName mismatch: ...")` or signer mismatch. At `95d6f6e`, `update-notifier.js:558-562,588-597,735-753` shows modal only for `legacyVivo` (not signature mismatch), `renderMarkdown` (`:297`) leaves URL plain text, `Got it` only dismisses. |
| `READ_MEDIA_AUDIO` absent (`AndroidManifest.xml:123-124`) | `FAIL` | Only `READ/WRITE_EXTERNAL_STORAGE` with `maxSdkVersion="29"` (`targetSdkVersion=36`). Owner must decide pre- vs post-`v1.3.0` fix. |
| 6 backup gaps (`backup-core.js`, `backup.js`, `store.js`, `AndroidManifest.xml`) | `BLOCKED` | All 6 unchanged at `95d6f6e` (see §5 below). |
| `docs/release/universal-apk-migration-v1.3.0.md` stale citations | `FAIL` | Unchanged at `95d6f6e` (left untouched in governance docs PR): `:3` still cites `origin/dev @ 429d6947...` + `PR #4` (live `dev` is `95d6f6e`); `:5` cites `update-notifier.js:11` (actual `:21`). Actual Java path is `android/app/src/main/java/io/github/cloverscripts/muriel/{AppUpdater,MediaControlsPlugin}.java` (not `com/valzevox/eclipsemobile`). |
| Real-device migration & OTA QA (all 9 scenarios) | `NOT_DEVICE_VERIFIED` | Pending physical-device runs (§6). |
| Owner approval of clean-break comms & `READ_MEDIA_AUDIO` / modal decision | `OWNER_ACTION_REQUIRED` | Required before lifting `RELEASE_BLOCKED`. |
| CI-signed `v1.3.0` APK `apksigner` check (`37ea7fbe...`) | `BLOCKED` | Zero `v1.3*` tags / signed release APK built yet (pending secret activation). |

---

## 4. Android Package Manager & `AppUpdater.java` Behavior

- Installing `v1.3.0` (`com.valzevox.eclipsemobile`, `37ea7fbe...`) over `v1.2.0` Standard (`52780b5b...`) fails unconditionally with **`INSTALL_FAILED_UPDATE_INCOMPATIBLE`**.
- Installing `v1.3.0` (`com.valzevox.eclipsemobile`) alongside `v1.2.0` Vivo (`com.spotify.music`) installs as a **separate app** (different UID, private sandbox, notifications).
- `android/app/src/main/java/io/github/cloverscripts/muriel/AppUpdater.java:365-395` enforces exact `packageName` (`:371`), strictly increasing `versionCode` (`next > cur`, `:375`), and `sameSigner()` (`:376-378,391-395`) using `GET_SIGNING_CERTIFICATES` (API 28+) / `GET_SIGNATURES` (API 24–27).
- **Target metadata (`95d6f6e`):** `android/variables.gradle:2-4` (`minSdk=24`, `compileSdk/targetSdk=36`), `android/app/build.gradle:7,29,38` (`com.valzevox.eclipsemobile`, `versionCode=10300`, `versionName=1.3.0`). Note Wave 2 PR #15 (`5a0933d`) adds `INT32_MAX` overflow guards without changing `10300`.

---

## 5. Clean-Break Migration Path, Backup Gaps & Recovery If Backup/Restore Fails

### Recommended Lowest-Data-Loss Path
1. **Export a backup separately for EVERY profile** inside `v1.2.0` before uninstalling (save outside app-private storage).
2. **Uninstall the old app** (`v1.2.0` Standard `com.valzevox.eclipsemobile`, or legacy Vivo `com.spotify.music`). *(Legacy Vivo users may optionally install Universal side-by-side first to confirm restore before removing `com.spotify.music`.)*
3. **Install Universal `v1.3.0`** (`com.valzevox.eclipsemobile`, `37ea7fbe...`).
4. **Restore backup per profile** inside `v1.3.0`.
5. **Reconnect excluded items** (accounts, tokens, custom UI media, downloads, permissions, widgets).

### Six Verified Backup Gaps (`95d6f6e`)

| # | Gap | Exact Source Evidence | User Impact |
| :---: | :--- | :--- | :--- |
| 1 | **Active profile only** | `backup.js:115-124`; `backup-core.js:141` excludes `eclipse_p:*`, `eclipse_profiles`, `eclipse_profile_active` | Export/restore each profile separately. |
| 2 | **Credentials & tokens excluded** | `eclipse_secret_*` (incl. `__eclipseVault` missing `KEY_RE` at `backup-core.js:137`), `eclipse_lastfm_(?!enabled$)` (`:142`), `eclipse_listenbrainz_token` (`:144`) | Re-authenticate accounts and re-enter Last.fm / ListenBrainz tokens per profile. |
| 3 | **Custom UI & sync state excluded** | `eclipse_custom_css*`, `eclipse_bg_(?:url|vpath)`, `eclipse_banner_media` (`:142`), `eclipse_sync_*` (`:141`) | Re-apply custom CSS/backgrounds/banners and re-link Sync; restoring into a linked profile propagates changes (`backup.js:154-157`). |
| 4 | **Private audio/downloads/cache/local paths** | Private `Directory.Data` (`store.js:11`) wiped on uninstall; `eclipse_downloaded_tracks`/`eclipse_cached_tracks` excluded (`backup-core.js:145`) | Re-download offline tracks and re-import local files. |
| 5 | **Scoped Storage / `READ_MEDIA_AUDIO` gap** | `AndroidManifest.xml:123-124` (`maxSdkVersion="29"`, `READ_MEDIA_AUDIO` absent); `store.js:36,245-247` | On Android 11+/13+, detached `Music/Eclipse/*.mka` files fall back to private storage on overwrite refusal and may be unreadable via `Filesystem.readdir`. |
| 6 | **IndexedDB & OS Auto Backup** | `eclipse_durable_v1`/`eclipse_idb_migrated_v1` excluded (`:146`); `allowBackup="true"` (`AndroidManifest.xml:7`) does not cross signer/package; duplicate literals at `backup-core.js:226-227` | OS Auto Backup cannot restore across cert or package-ID cutover. |

### Clean Recovery When Backup or Restore Fails (Wave 8)
1. **Before uninstalling (prevention):** Verify every exported profile JSON is non-empty and saved outside app-private storage (`Downloads`/cloud). Do **not** uninstall `v1.2.0` until backups pass inspection.
2. **If export fails:** Do **not** uninstall; check free storage, grant legacy storage permission on API ≤ 29 if prompted, retry into another folder, or record playlists/favorites/history manually before cutover.
3. **If restore fails (`That file isn't an Eclipse backup`, parse error, or `nothing Eclipse can restore`):** Verify valid UTF-8 JSON containing `kind: "eclipse-backup"` + `data` object (or legacy `app: "Eclipse"` + `localStorage` object) and no truncation; re-export from the old install if still present. Always keep a copy of the original JSON before retrying.
4. **If restore succeeds partially (expected exclusions):** Re-sign into music accounts, re-enter ListenBrainz/Last.fm tokens per profile, re-link Sync groups (caution: `backup.js:154-157` propagates restores on linked profiles), re-apply custom CSS/backgrounds, re-add widgets/Quick Tile, re-grant OS permissions, and re-import/re-download audio.
5. **Rollback safety:** `10300 → 10200` downgrade is blocked by Android; returning to `v1.2.0` requires uninstalling first (wiping app-private data).

### Why New-Key Dev Builds Can Proceed Separately from Stable `v1.3.0`
- `dev-build.yml` is strictly manual `workflow_dispatch` (`:4`), moves mutable tag `dev-build` (refuses SemVer `^v[0-9]+\.[0-9]+\.[0-9]+$`), publishes `prerelease: true` and `make_latest: 'false'`, emits isolated `dev-latest.json` / `dev-sidestore.json`, and never alters stable `v1.2.0` (`490925650`) or `releases/latest/download/latest.json`.
- It signs strictly with `37ea7fbe...` and rejects `52780b5b...`, enabling fresh-device or side-by-side (next to `com.spotify.music`) testing **without** exposing end users to Stable `v1.3.0` or the `v1.2.0` OTA bootstrap trap. *(Testers with `v1.2.0` Standard on the same device must still back up & uninstall first.)*

---

## 6. Nine Real-Device QA Scenarios (All `NOT_DEVICE_VERIFIED`)

- `[ ]` Physical-device `v1.2.0` Standard (`52780b5b...`) → Universal `v1.3.0` (`37ea7fbe...`) rejection (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) & UX.
- `[ ]` Physical-device `v1.2.0` Vivo (`com.spotify.music`) fallback download & `SecurityException` UX against `latest.json` without `packages.vivo`.
- `[ ]` Android 11+/13+ detached `Music/Eclipse/*.mka` read/enumeration/overwrite after reinstall (`READ_MEDIA_AUDIO` gap).
- `[ ]` OriginOS / Vivo dynamic island detection under canonical `com.valzevox.eclipsemobile`.
- `[ ]` Fresh install of signed Universal `v1.3.0` on API 29 and API 30+ devices.
- `[ ]` Multi-profile Backup → Uninstall → Install → Restore → Reconnect (including failure-recovery drill above).
- `[ ]` `apksigner verify --verbose --print-certs` on real CI-signed Universal `v1.3.0` APK (`37ea7fbe...` + v2/v3 blocks).
- `[ ]` Live OTA end-to-end download, SHA-512 verification, and installer handoff.
- `[ ]` User-facing migration comms plan addressing the `v1.2.0` bootstrap trap.

---

## 7. Mandatory Unblock Criteria (Before Lifting `RELEASE_BLOCKED`)

1. Owner approves clean-break migration plan, user comms addressing `v1.2.0` Standard & Vivo bootstrap traps, and decides pre- vs post-`v1.3.0` fixes for `update-notifier.js` modal and `READ_MEDIA_AUDIO` / SAF.
2. Separate follow-up PR fixes stale citations in `docs/release/universal-apk-migration-v1.3.0.md` (`:3`, `:5`, Java path note).
3. All 9 physical-device QA scenarios in §6 pass with recorded device/OS/API evidence.
4. CI-signed `v1.3.0` Universal APK passes `apksigner verify` with exact fingerprint `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`.

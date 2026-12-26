# Eclipse Mobile v1.3.0 — Live Preflight Snapshot (`2026-12-26`)

> **Overall Verdict:** **`PREPARED_BUT_BLOCKED` / `NO-GO FOR PRODUCTION RELEASE`**
> **Scope:** Timestamped live preflight snapshot of `valzevox/eclipse-mobile` as of `2026-12-26` (UTC `06:11Z` audit). Historical dossiers (`eclipse-mobile-v1.3.0-security-audit.md`, `eclipse-mobile-v1.3.0-final-security-and-pr-readiness.md`, `eclipse-mobile-v1.3.0-release-final-report.md`, `eclipse-mobile-v1.3.0-release-preparation-report.md`) are intentionally preserved untouched as historical records.
> **Redaction Policy:** Zero secret, keystore byte/base64, password, alias, token, cookie, or credential values appear in this document. GitHub Secrets are recorded by boolean existence and `updatedAt` timestamps only.

---

## 1. Authoritative Git Refs, Tag Baselines & Commit Counts

| Ref / Branch | Full SHA | Short SHA | Status / Live Notes |
| --- | --- | --- | --- |
| `origin/main` | `ebcc653ffe946be289e5a375baee659bc35d9c6f` | `ebcc653` | PR #4 **MERGED** (`2026-12-26T05:29:41Z`); CI `51903166799` `success` |
| `origin/dev` | `91273e76d27c601363705484080d82e99039f012` | `91273e7` | Tip after PR #10 (`ios-preview.yml`); `519` tracked files; CI `51905537322` `success` |
| `origin` `refs/tags/v1.2.0` | `b87fe681ebe12a9b87128c2aad01df2a0e4b2078` | `b87fe68` | Latest published release (`2026-12-21T08:52:16Z`) |
| Local lightweight tag `v1.2.0` | `92a1a8d5b1b382df4bc684f214973993feb2b231` | `92a1a8d` | Child of `b87fe68` (CI double-quote fix; preserved) |
| `origin` `refs/tags/v1.1.0` | `049f48f36efe330daf7e3197a57a8edd834659e2` | `049f48f` | Prior `v1.1.0` baseline |
| `refs/tags/v1.3*` | None (local or remote) | — | Zero `v1.3*` tags or Draft Releases exist |
| `docs/mobile-v1.3.0-release-notes-refresh` | Branched from `91273e76d27c601363705484080d82e99039f012` | — | Local docs refresh branch (this snapshot + `release_notes_v1.3.0.md`) |

Exact live commit & diff counts:
- `b87fe68..91273e7` (remote `v1.2.0` -> `origin/dev`): **66 total / 55 non-merge commits** (`186 files changed, +49686/-29519`).
- `92a1a8d..91273e7` (local `v1.2.0` -> `origin/dev`): **65 total / 54 non-merge commits**.
- `b87fe68..ebcc653` (remote `v1.2.0` -> `origin/main`): **65 total commits** (`183 files changed, +48742/-29519`).
- `ebcc653..91273e7` (`origin/main` -> `origin/dev`, PR #11): **2 total / 1 non-merge commits** (`3 files changed, +944`: `.github/workflows/ios-preview.yml`, `docs/release/ios-preview-build-v1.3.0.md`, `test/ios-preview-workflow.test.js`).
- `049f48f..b87fe68` (`v1.1.0` -> remote `v1.2.0`): **160 commits** (`320 files changed, +42987/-23171`, already shipped in `v1.2.0`).
- `049f48f..ebcc653` (`v1.1.0` -> `origin/main`): `417 files changed, +74458/-35419`.
- `ebcc653..b87fe68` (`origin/main..v1.2.0`): **0 commits** (remote `v1.2.0` is fully contained in `origin/main`).

---

## 2. Gate A–E Readiness Matrix

| Gate | Status | Verified Summary |
| :--- | :---: | :--- |
| **Gate A — Automated Code, Remediation & CI** | **PASS (Debug CI only)** | All PRs #1–#10 merged cleanly; live CI green on `main` (`51903166799`: `980/979/0/1`), `dev` (`51905537322`: `988/987/0/1`), and PR #11 (`51905566837`: `988/987/0/1`); exact-1 Universal Debug APK verified and `:app:validateSigningRelease` fails closed without secrets. |
| **Gate B — Branch Promotion (PR #11) & ECC Tools** | **BLOCKED** | PR #11 (`dev` -> `main`, `91273e7` -> `ebcc653`) is `OPEN`, `mergeable: true`, `mergeable_state: "blocked"` (0 reviews). ECC Tools PR Audit comment `8085967692` is **4 passed / 2 neutral / 0 failed / 0 pending / 0 errored** (comment-only; app lacks `Checks: read and write`). `ios-preview.yml` cannot be manually dispatched until merged to `main`. |
| **Gate C — Production Signing & Security Ownership** | **BLOCKED** | **`P0-1` OPEN**, **`P0-2` OPEN (3/4 secrets missing; 1 stale)**, **`P1-1` OPEN**, **`P1-3` OPEN**, **`P1-4` OPEN**. Resolved: **`P1-2` CLOSED** (PR #6), **`P1-5` CLOSED** (PR #5). |
| **Gate D — Release Pipeline & 6-Asset Contract** | **BLOCKED / PARTIAL** | `release.yml` tag-push-only gate, APK guards, `latest.json` schema, and `publish-release` Draft settings PASS static audit. Open hardening gaps: no historic cert SHA-256 pin check in `build-apk`, no unsigned IPA verification (`unzip -t`/`_CodeSignature`/`.mobileprovision`/`codesign --verify`/`Info.plist`) in `build-ipa`, and `sidestore-source.js:90` `minOSVersion: '15.0'` vs `16.2` (`buildVersion` uses `run_number` instead of `10300`). Zero `v1.3.0` tags, signed APKs, IPAs, or Draft Releases exist. |
| **Gate E — macOS Build, Signed Release & Real-Device QA** | **UNVERIFIED** | macOS `Eclipse iOS Preview` build is `PENDING_PROMOTION_TO_MAIN` / `UNVERIFIED`. All 9 physical-device migration, OEM runtime, signed APK, live auto-updater E2E, and iOS sideload scenarios remain `UNVERIFIED`. |

---

## 3. Version & Metadata Parity (`origin/main` @ `ebcc653` vs `origin/dev` @ `91273e7`)

`git diff --stat origin/main..origin/dev` touches only the 3 PR #10 files; all version, metadata, source, Android, iOS, and `release.yml` files are identical between `origin/main` and `origin/dev`:

| File / Field | Live Value | Notes |
| --- | --- | --- |
| `package.json` (`name` / `version`) | `eclipse-mobile` / `1.3.0` | Canonical semver source |
| `package-lock.json` (`lockfileVersion` / `version` / `packages[""].version`) | `3` / `1.3.0` / `1.3.0` | Aligned |
| `android/app/build.gradle` (`applicationId`) | `com.valzevox.eclipsemobile` (`:7`) | Legacy Java `namespace` retained at `:4`; **0** `productFlavors` / `flavorDimensions` |
| `android/app/build.gradle` (`versionCode` / `versionName`) | `10300` (`:29,38`) / `1.3.0` (`:17-18,39`) | Derived from semver; fail-closed release signing (`:47-111`) |
| `ios/App/App.xcodeproj/project.pbxproj` (`PRODUCT_BUNDLE_IDENTIFIER`) | `com.valzevox.eclipsemobile` (`:418,439`) | Widget extension: `.LyricsWidget` (`:462,487`) |
| `ios/App/App.xcodeproj/project.pbxproj` (`MARKETING_VERSION` / `CURRENT_PROJECT_VERSION`) | `1.3.0` (`:416,438,461,486`) / `10300` (`:409,431,452,477`) | `Info.plist:13-24` reads build settings |
| `ios/App/App.xcodeproj/project.pbxproj` (`IPHONEOS_DEPLOYMENT_TARGET`) | `16.2` (`:343,394,411,433,455,480`) | Conflicts with `sidestore-source.js:90` (`15.0`) |
| `src/renderer/build-info.js` | `version: "1.3.0"`, `sha: "release"`, `run: 1`, `repo: "valzevox/eclipse-mobile"`, `channel: "android"` | `builtAt: "2026-12-25T11:15:10.164Z"` |
| `capacitor.config.json` | `appId: "com.valzevox.eclipsemobile"`, `appName: "Eclipse"`, `webDir: "www"`, `ios.scheme: "Eclipse"` | Aligned |

---

## 4. Pull Requests #1–#11 Status

| PR | Title | Base <- Head (`headSha`) | State | Merge Commit / Timestamp (UTC) |
| :-: | :--- | :--- | :---: | :--- |
| **#1** | `fix(release): harden signing, updater integrity, SideStore, and bump v1.3.0` | `dev` <- `fix/mobile-release-readiness-v1.3.0` (`30ec052`) | `MERGED` | `4667ce6e63df6f29f4aefd90cda9c73f21e251d2` (`2026-12-25T20:01:54Z`) |
| **#2** | `fix(backup): exclude ListenBrainz token and device-bound keys from backup/restore` | `dev` <- `fix/backup-credential-safety-v1.3.0` (`76cffc9`) | `MERGED` | `a28888e0dd18d6525cdf11efc002c0155d87d50e` (`2026-12-25T20:03:44Z`) |
| **#3** | `feat(release): migrate Android to single universal APK and add main-only release guard` | `dev` <- `release/v1.3.0-prep` (`5f81608`) | `MERGED` | `2656d502cbee9eab15c8dba6454b1c7ceba9e4bb` (`2026-12-25T20:40:18Z`) |
| **#4** | `chore(release): promote dev to main for v1.3.0 (Universal APK, backup safety, main-only release guard)` | `main` <- `dev` (`9b79c9e`) | **`MERGED`** | `ebcc653ffe946be289e5a375baee659bc35d9c6f` (`2026-12-26T05:29:41Z`) |
| **#5** | `fix(release): enforce tag-push-only workflow and pre-build safety gates` | `dev` <- `fix/mobile-release-workflow-safety-v1.3.0` (`7833378`) | `MERGED` | `ea6703a2436b8e8510a50babb277795c75c979fe` (`2026-12-25T21:13:06Z`) |
| **#6** | `fix(security): enforce strict TLS verification and refuse redirects in ZingMP3 requests` | `dev` <- `fix/mobile-tls-verification-v1.3.0` (`ad75f39`) | `MERGED` | `062ceaffc8f925d44a651db50e4d0ceb9e10f494` (`2026-12-25T21:13:13Z`) |
| **#7** | `fix(security): harden mobile crypto shim, add tests, and update security audit` | `dev` <- `fix/mobile-security-evidence-v1.3.0` (`8321fbb`) | `MERGED` | `b3e2cd3fa6e764d355d0fad291f9014cd8a1a959` (`2026-12-25T21:13:19Z`) |
| **#8** | `fix(lastfm): add BYO config hooks, fail-closed guards, and ownership docs` | `dev` <- `fix/mobile-lastfm-credential-ownership-v1.3.0` (`c13c80b`) | `MERGED` | `429d6947eb0da025be3be0a36cdaa77dcca57245` (`2026-12-25T21:13:25Z`) |
| **#9** | `docs(release): refresh v1.3.0 reports, migration guide, changelog, and final readiness dossier` | `dev` <- `docs/mobile-release-refresh-v1.3.0` (`f6c1dcc`) | `MERGED` | `9b79c9eba10e91388382f1335ed58bae0cef2fbf` (`2026-12-25T21:26:56Z`) |
| **#10** | `feat(ci): add independent unsigned iOS preview IPA workflow` | `dev` <- `feat/ios-preview-workflow-v1.3.0` (`c392021`) | `MERGED` | `91273e76d27c601363705484080d82e99039f012` (`2026-12-26T05:52:46Z`) |
| **#11** | `chore(release): promote dev to main for manual Eclipse iOS Preview workflow` | `main` <- `dev` (`91273e7`) | **`OPEN`** | `mergeable: true`, `mergeable_state: "blocked"`, 0 reviews |

---

## 5. Live CI Runs & ECC Tools Status

### GitHub Actions CI Runs (Current State)

| Run ID | Workflow / Event | Ref / SHA | Result | Unit Suite (`tests/pass/fail/cancel/skip`) | Bridge Smoke | Artifact ID (Zip Bytes / SHA-256) |
| --- | :--- | :--- | :---: | :---: | :---: | :--- |
| **`51903166799`** | `CI` / `push` | `main` @ `ebcc653` | **`success`** | `980 / 979 / 0 / 0 / 1` (`32044.29ms`) | `5 / 5 / 0` | `17894229611` (`9561986` B / `22806ece906aebe478c4f2b50f60be6477a7b60940af4b3cb008a479691b3a00`) |
| **`51905537322`** | `CI` / `push` | `dev` @ `91273e7` | **`success`** | `988 / 987 / 0 / 0 / 1` (`35397.21ms`) | `5 / 5 / 0` | `17895702108` (`9561999` B / `ddf434b163a62167777dbdfd525b8314365eb541aacb17695fbf789924691ecb`) |
| **`51905566837`** | `CI` / `pull_request` (PR #11) | `dev` @ `91273e7` | **`success`** | `988 / 987 / 0 / 0 / 1` (`31736.65ms`) | `5 / 5 / 0` | `17895323098` (`9561997` B / `b4166c249d3c336b6c3dbbbbf4cb190c7a5ea39a57d24bc29adfe4013f3855d5`) |
| `51905147870` | `CI` / `pull_request` (PR #10) | `feat/ios-preview-workflow-v1.3.0` @ `c392021` | `success` | Pre-merge PR #10 validation | — | — |
| `51850445523` | `CI` / `pull_request` (PR #4) | `dev` @ `9b79c9e` | `success` | Historical PR #4 merge gate | — | — |
| `51850438735` | `CI` / `push` | `dev` @ `9b79c9e` | `success` | Historical PR #9 post-merge push | — | — |

All three current runs (`51903166799`, `51905537322`, `51905566837`) verified:
- `Inspect Debug APK Metadata`: `packageName=com.valzevox.eclipsemobile versionCode=10300 versionName=1.3.0` (`compileSdkVersion='36'`).
- `Verify Release Signing Fails Closed (No Secrets)`: `:app:validateSigningRelease` threw `Release signing is fail-closed. Missing required input(s): keystore file (eclipse-release.jks), ECLIPSE_KEYSTORE_PASSWORD, ECLIPSE_KEY_ALIAS, ECLIPSE_KEY_PASSWORD`.

### ECC Tools PR Audit — Live PR #11 (`91273e7`, comment `8085967692`, `2026-12-26T05:53:59Z`)

- **Summary:** **4 passed · 2 neutral · 0 failed · 0 pending · 0 errored** (comment-only; `Checks: read and write` denied/unavailable on app installation; commit statuses = `0`).
- **Scope note:** This result applies strictly to PR #11's 3-file diff (`ebcc653..91273e7`). It must **not** be conflated with earlier historical PR #4 ECC audit comments against the `v1.1.0..dev` diff.

| Check | Status | Summary |
| --- | :---: | :--- |
| `ECC Tools / PR Config Audit` | `success` | Scanned `.github/workflows/ios-preview.yml`; no issues in supported security rules. |
| `ECC Tools / PR Harness Audit` | `success` | Scanned 1 changed config file; no harness issues. |
| `ECC Tools / Security Evidence` | `success` | Enforce mode; no missing scanner-evidence gap detected across 3 changed files. |
| `ECC Tools / Hosted Promotion Readiness` | `success` | No hosted promotion evidence gaps; 0 corpus scenarios matched. |
| `ECC Tools / PR Risk Taxonomy` | `neutral` | 2 buckets: Security Evidence, CI/CD Recommendation (`.github/workflows/ios-preview.yml`, `test/ios-preview-workflow.test.js`). |
| `ECC Tools / Reference Set Readiness` | `neutral` | Reference evidence present for 0/7 areas across 3 changed files. |

---

## 6. P0 / P1 Live Security Re-Validation (`origin/main` @ `ebcc653`, Zero Secret Values)

| ID | Status | Live Evidence (`file:line` / Git / GitHub Secrets) |
| --- | :---: | :--- |
| **`P0-1`** | **OPEN** | `android/eclipse-release.jks` is absent from `origin/main` and `origin/dev` trees (`*.jks` / `*.keystore` / `*.p12` ignored in `.gitignore`), yet the 2,730-byte keystore remains reachable in public Git history (`a1f3a88` on `2026-11-02`, re-added `8ead890` on `2026-11-30`, untracked by `e8026dd` and `4ae8053`). Offline replacement keystore is NOT verified. |
| **`P0-2`** | **OPEN (BLOCKER)** | `gh secret list -R valzevox/eclipse-mobile --json name,updatedAt` (Environments = `0`): `RELEASE_KEYSTORE_BASE64` = **PRESENT** (`updatedAt: 2026-11-29T19:26:08Z`, predates `2026-11-30` commits); `ECLIPSE_KEYSTORE_PASSWORD` = **MISSING**; `ECLIPSE_KEY_PASSWORD` = **MISSING**; `ECLIPSE_KEY_ALIAS` = **MISSING**. Both `release.yml:87-92` and `build.gradle:65-73,95-110` fail closed. |
| **`P1-1`** | **OPEN** | `src/server/server.js:7943-7944` retains non-empty fallback `LASTFM_API_KEY` and `LASTFM_API_SECRET` (values redacted). `resolveLastfmDefaultPair()` (`:7951-7970`) supports `ECLIPSE_LASTFM_DISABLE_DEFAULT` (`1`/`true`/`yes`) and fail-closed `ECLIPSE_LASTFM_API_KEY`/`ECLIPSE_LASTFM_API_SECRET` override (callers `:1020,1026,8042,8088,8158,8192`). `test/lastfm.test.js:154` is clean (`};` closing mock `safeStorage`; synthetic fixtures at `:127,159,561-562`). |
| **`P1-2`** | **CLOSED** | **0** `rejectUnauthorized` or `NODE_TLS_REJECT_UNAUTHORIZED` hits across `src/`, `mobile/`, `android/`, `ios/`, `scripts/`, `.github/`. All 5 ZingMP3 `https.get` calls reject `300..399` (`fetchZingCookies` `:4376,4382`, primary search `:4443,4447`, fallback `ac.mp3.zing.vn` `:4471,4477` failing closed on cert mismatch, lyrics JSON `:4521,4525`, `.lrc` fetch `:4555-4558` with `https:` enforced). Covered by `test/zingmp3-tls-security.test.js`. |
| **`P1-3`** | **OPEN** | Embedded 64-char `GENIUS_CLIENT_TOKEN` at `src/server/server.js:3824` (used `:3931`) and `TOKEN` at `scripts/probe-genius.js:9` (used `:28`) (values redacted). |
| **`P1-4`** | **OPEN** | `src/server/ytm-auth.js:144-146` falls back to `{ enc: true, v: 2, type: 'base64' }` when `typeof crypto.createCipheriv !== 'function'` (`:159-161` decodes it). `mobile/build.mjs:42` aliases `crypto` to `mobile/shims/crypto.js` (`281` lines, exports `{ createHash, createHmac, randomBytes, timingSafeEqual, _sha1 }` at `:280`; no `createCipheriv`/`createDecipheriv`). `globalThis.__eclipseHardwareVault` (`ytm-auth.js:26`) has `0` native providers in `android/` or `ios/`. `mobile/shims/store.js:11` sets `DIR = ANDROID ? Directory.Data : Directory.Documents` (iOS data visible in Files app). |
| **`P1-5`** | **CLOSED** | `origin/main:.github/workflows/release.yml:3-6` is strictly tag-push-only (`push.tags: ['v*']`, `0` `workflow_dispatch`, job `if:` guards `:17,301,392`). Pre-build `Validate Release Source & Ref` (`VALIDATE_MODE: source`, `REQUIRE_RELEASE_NOTES: 'true'`) runs `node .github/validate-release-tag.js` before build/secrets in all 3 jobs (`:33-45,317-329,408-421`), enforcing `refs/tags/vX.Y.Z`, exact `package.json` semver, `origin/main` ancestry, and non-empty `release_notes_v1.3.0.md`. `if: always()` JKS cleanup at `:296-298`. (`validateReleaseSource()` explicitly rejects `workflow_dispatch` at `:167-171`.) |

Residual `P2` on-device storage notes (excluded from JSON backups by PR #2 / PR #8):
- `P2-1`: `eclipse_listenbrainz_token` remains in profile-local WebView `localStorage` (`mobile/listenbrainz.js:4,26,29`).
- `P2-2`: Mobile `__eclipseVault` stores `eclipse_secret_*` entries in plaintext WebView `localStorage` (`mobile/bridge.js:116-124`).

---

## 7. `.github/workflows/release.yml` 6-Asset Checklist & Gaps (`origin/main` @ `ebcc653`)

| Asset / Check | Owner Job / File | Audit Result | Notes / Identified Gaps |
| --- | :--- | :---: | :--- |
| `Eclipse-v1.3.0.apk` & `Eclipse.apk` | `build-apk` (`:147-148,293-294`) | **PASS (with GAP)** | Exact 1 APK; forbids `vivo`/`standard`/`unsigned`/`debug` filenames & `*vivo*.apk` (`:115-158`); byte size + SHA-256 + SHA-512 copy parity (`:160-170`); `com.valzevox.eclipsemobile` / `10300` / `1.3.0` (`:183-259`); `apksigner verify` rejects `CN=Android Debug` (`:278-286`). **GAP:** does NOT pin/reject the historic `a1f3a88`/`8ead890` cert SHA-256 fingerprint (requires manual owner verification). |
| `latest.json` | `publish-release` (`:497-567`) | **PASS** | Forbids `*vivo*.apk`; requires exact `["Eclipse.apk","Eclipse-v1.3.0.apk"]`; emits real 64-byte Base64 SHA-512 & byte size; emits `packages.universal` + `packages.standard` compat alias ONLY (zero `packages.vivo`). |
| `Eclipse-v1.3.0.ipa` & `Eclipse.ipa` | `build-ipa` (`:364-393`) | **GAP** | Runs `zip -qry` + `cp` with **NO** `unzip -t`, **NO** `_CodeSignature`/`.mobileprovision`/`.p12` absence check, **NO** `codesign --verify` check, and **NO** `Info.plist` metadata check (only `origin/dev:.github/workflows/ios-preview.yml` enforces those). |
| `sidestore.json` | `build-ipa` (`:386,392`) + `.github/sidestore-source.js` | **DRIFT** | Icon `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` exists (`1024x1024` PNG, `53524` B); URLs match release asset and pinned `cleanSha`. **DRIFT:** `sidestore-source.js:90` hardcodes `minOSVersion: '15.0'` (also asserted in `test/sidestore-source.test.js:114`) vs `project.pbxproj` `IPHONEOS_DEPLOYMENT_TARGET = 16.2` and `.github/release-notes.md:4` (`iOS 16.2 or newer`); `buildVersion` uses `String(run || '1')` (`github.run_number`) instead of `10300`. |
| Draft Release publishing | `publish-release` (`:390-582`) | **PASS** | `needs: [build-apk, build-ipa]`; job-scoped `permissions: { contents: write }` (top-level `contents: read`); validates `release_notes_v1.3.0.md`; `softprops/action-gh-release@v2` with `draft: true`, `prerelease: false`, `make_latest: 'false'`. |

---

## 8. Physical-Device QA & Live Execution Matrix (All 9 Scenarios `UNVERIFIED`)

| # | Scenario | Status |
| :-: | :--- | :---: |
| 1 | Legacy Standard (`com.valzevox.eclipsemobile`, same signer) -> Universal `v1.3.0` | `UNVERIFIED` |
| 2 | Legacy Standard (`com.valzevox.eclipsemobile`, new signer cutover) -> Universal `v1.3.0` (Backup -> Uninstall -> Install -> Restore) | `UNVERIFIED` |
| 3 | Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`) migration prompt & restore | `UNVERIFIED` |
| 4 | Fresh Universal install (Android 10 & Android 11+ storage/permission onboarding) | `UNVERIFIED` |
| 5 | Vivo / iQOO runtime on Universal (`VivoIsland` vs `IslandOverlay` fallback) | `UNVERIFIED` |
| 6 | Samsung / Xiaomi / Pixel runtime on Universal (`IslandOverlay` & battery optimization) | `UNVERIFIED` |
| 7 | Signed production APK (`assembleRelease`), `apksigner` cert fingerprint check, & `release.yml` Draft Release | `UNVERIFIED` |
| 8 | Live auto-updater E2E (`latest.json`, SHA-512, HTTP `200`/`206` resume, install prompt) | `UNVERIFIED` |
| 9 | Physical iOS sideload / SideStore install, OAuth pop-up sign-in, `.m4a` lyric timing, & audio/visual QA | `UNVERIFIED` |

Additional unexecuted CI build:
- `Eclipse iOS Preview` (`macos-15-intel` unsigned `Eclipse-iOS-preview-1.3.0.ipa`): **`PENDING_PROMOTION_TO_MAIN` / `UNVERIFIED`**.

---

## 9. Exact Owner Actions Required

1. **[Gate B — PR #11 Promotion & iOS Preview Run]** Review and merge PR #11 (`dev` -> `main`, plus this docs refresh PR after merging into `dev`) to expose `Eclipse iOS Preview` (`workflow_dispatch`) in the GitHub Actions UI; then trigger it on `main` or `dev` and verify the `eclipse-ios-preview` artifact (7-day retention). Optionally decide whether to grant ECC Tools `Checks: read and write` so results post as check runs rather than comments.
2. **[Gate C — `P0-1` / `P0-2` Production Signing Cutover]** Generate a brand-new Android release keystore offline (never commit), approve clean-break signing cutover, replace `RELEASE_KEYSTORE_BASE64`, and create `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` in GitHub Secrets.
3. **[Gate C — `P1-1` Last.fm Decision]** Choose strict Model A (BYO: remove `src/server/server.js:7943-7944`) or Model B (Eclipse backend signing proxy) before removing fallback credentials.
4. **[Gate C — `P1-3` Genius Token Ownership]** Confirm ownership of `GENIUS_CLIENT_TOKEN` (`src/server/server.js:3824`, `scripts/probe-genius.js:9`); rotate/move off-client and deduplicate `scripts/probe-genius.js`.
5. **[Gate C — `P1-4` Mobile Vault Hardening]** Wire native Android Keystore / iOS Keychain provider for `__eclipseHardwareVault`, remove silent `enc: true` Base64 fallback in `src/server/ytm-auth.js:144-146`, and move iOS encrypted files out of Files-visible `Directory.Documents` (`mobile/shims/store.js:11`). Plan follow-up for `P2-1` / `P2-2` `localStorage` tokens.
6. **[Gate D — Pipeline & SideStore Alignment]** Before final `v1.3.0` promotion: (a) add historic cert SHA-256 rejection or manual `apksigner` fingerprint check on Draft Release APK, (b) port `ios-preview.yml`'s unsigned IPA verification (`unzip -t`, `_CodeSignature`/`.mobileprovision`/`.p12`, `codesign --verify`, `Info.plist`) into `release.yml` `build-ipa`, and (c) align `.github/sidestore-source.js:90` (`minOSVersion` `'15.0'` -> `'16.2'`, update `test/sidestore-source.test.js:114`) and evaluate `buildVersion` (`10300` vs `run_number`).
7. **[Gate E — Tag, Draft Release & Real-Device QA]** Only after Gates B–D clear, push stable tag `v1.3.0` on `origin/main`, inspect all 6 Draft Release assets plus `release_notes_v1.3.0.md` (confirm zero `*vivo*.apk` and new cert fingerprint), execute all 9 real-device QA scenarios, and promote from Draft to Latest manually.

# Eclipse Mobile v1.3.0 — Release Preparation Report

> **Document Scope:** Current live release-readiness snapshot for `valzevox/eclipse-mobile` after merging PRs #1–#3 and remediation PRs #5–#8 into `origin/dev` @ `429d6947eb0da025be3be0a36cdaa77dcca57245` (`v1.3.0` / `versionCode 10300`).
> **Companion Reports:** See `docs/release/eclipse-mobile-v1.3.0-final-security-and-pr-readiness.md` (18-section integration readiness dossier), `docs/release/eclipse-mobile-v1.3.0-release-final-report.md` (executive release gate summary), `docs/release/eclipse-mobile-v1.3.0-security-audit.md` (P0/P1/P2 audit), `docs/release/lastfm-credential-ownership-v1.3.0.md` (`P1-1` assessment), and `docs/release/universal-apk-migration-v1.3.0.md` (6-path migration guide).

---

## 1. Executive Status & Release Gate Verdict

- **Release verdict:** **NO-GO FOR PRODUCTION RELEASE (BLOCKED ON SIGNING ROTATION, OPEN P1 ITEMS, ECC TOOLS, PR #4 REVIEW, & REAL-DEVICE QA)**
- **Target version:** `1.3.0` (`versionCode 10300` / iOS `CURRENT_PROJECT_VERSION = 10300`)
- **Tag / Draft Release status:** Zero `v1.3*` tags exist on `origin`; zero Draft Releases exist; latest published release is `v1.2.0` (`2026-12-21T08:52:16Z`); `release.yml` has **not** been executed for `v1.3.0`.
- **Gate status summary:**
  - **Gate A — Automated Code, Remediation & CI (`dev` @ `429d694`):** **PASS (Code + CI)** — PRs #1, #2, #3, #5, #6, #7, #8 merged into `origin/dev`; live `dev` push CI `51848843787` and PR #4 `pull_request` CI `51848849802` both `completed / success` (`980 tests | 979 pass | 0 fail | 1 skipped`).
  - **Gate B — PR #4 Promotion (`dev` -> `main`) & ECC Tools:** **BLOCKED** — PR #4 is `OPEN`, `MERGEABLE`, `mergeStateStatus: BLOCKED`, `reviewDecision: REVIEW_REQUIRED` (0/1 approving review); ECC Tools comment `8076004272` on `429d694` is **NOT green** (`2 passed | 2 neutral | 2 failed action_required`).
  - **Gate C — Security & Signing Ownership (`P0-1`, `P0-2`, `P1-1`, `P1-3`, `P1-4`):** **BLOCKED** — Compromised legacy keystore in Git history, stale/missing GitHub Actions signing secrets (only `RELEASE_KEYSTORE_BASE64` present from `2026-11-29T19:26:08Z`), `P1-1` Last.fm upstream app pair OPEN awaiting Model A/B decision, `P1-3` `GENIUS_CLIENT_TOKEN` OPEN, `P1-4` `ytm-auth.js` Base64 `enc: true` fallback + iOS `Directory.Documents` exposure OPEN.
  - **Gate D — Signed Production Artifacts & Real-Device QA:** **UNVERIFIED** — Signed `assembleRelease`, tag-push Draft Release via `release.yml`, macOS unsigned IPA build / SideStore sideload, and all 9 real-device QA scenarios are **NOT RUN / UNVERIFIED**.

---

## 2. Live GitHub, Branch & PR Snapshot (2026-12-26)

- **Remote refs (`git ls-remote origin`):**
  - `origin/main`: `049f48f36efe330daf7e3197a57a8edd834659e2` (`v1.1.0` baseline)
  - `origin/dev`: `429d6947eb0da025be3be0a36cdaa77dcca57245` (`v1.3.0` prep + PRs #1–#3, #5–#8; `514` tracked files)
  - `refs/tags/v1.2.0` (`origin`): `b87fe681ebe12a9b87128c2aad01df2a0e4b2078` (`2026-12-21`, published remote baseline)
  - `refs/tags/v1.2.0` (local lightweight tag): `92a1a8d5b1b382df4bc684f214973993feb2b231` (child of `b87fe68`, CI double-quote fix; preserved)
- **Merged Pull Requests into `dev` (`valzevox/eclipse-mobile`):**
  - **PR #1 — `MERGED`:** `fix/mobile-release-readiness-v1.3.0` (`30ec052`) -> merge `4667ce6e63df6f29f4aefd90cda9c73f21e251d2` (`2026-12-25T20:01:54Z`)
  - **PR #2 — `MERGED`:** `fix/backup-credential-safety-v1.3.0` (`76cffc9`) -> merge `a28888e0dd18d6525cdf11efc002c0155d87d50e` (`2026-12-25T20:03:44Z`)
  - **PR #3 — `MERGED`:** `release/v1.3.0-prep` (`5f81608`) -> merge `2656d502cbee9eab15c8dba6454b1c7ceba9e4bb` (`2026-12-25T20:40:18Z`)
  - **PR #5 — `MERGED`:** `fix/mobile-release-workflow-safety-v1.3.0` (`7833378`) -> merge `ea6703a2436b8e8510a50babb277795c75c979fe` (`2026-12-25T21:13:06Z`), CI `51848143014` (`success`)
  - **PR #6 — `MERGED`:** `fix/mobile-tls-verification-v1.3.0` (`ad75f39`) -> merge `062ceaffc8f925d44a651db50e4d0ceb9e10f494` (`2026-12-25T21:13:13Z`), CI `51848297568` (`success`)
  - **PR #7 — `MERGED`:** `fix/mobile-security-evidence-v1.3.0` (`8321fbb`) -> merge `b3e2cd3fa6e764d355d0fad291f9014cd8a1a959` (`2026-12-25T21:13:19Z`), CI `51848337688` (`success`)
  - **PR #8 — `MERGED`:** `fix/mobile-lastfm-credential-ownership-v1.3.0` (`c13c80b`) -> merge `429d6947eb0da025be3be0a36cdaa77dcca57245` (`2026-12-25T21:13:25Z`), CI `51848373639` (`success`)
- **Open Promotion Pull Request:**
  - **PR #4 — `OPEN`:** `dev` (`429d6947eb0da025be3be0a36cdaa77dcca57245`) -> `main` (`049f48f36efe330daf7e3197a57a8edd834659e2`) | `MERGEABLE` | `mergeStateStatus: BLOCKED` | `reviewDecision: REVIEW_REQUIRED` (1 approving review required, `dismiss_stale_reviews: true`, 0 reviews)
- **Docs Refresh Branch (this update):** `docs/mobile-release-refresh-v1.3.0` (`D:\Eclipse\eclipse-mobile-docs-v1.3.0`), branched from `429d6947eb0da025be3be0a36cdaa77dcca57245` (local commit pending coordinator review/PR).
- **Published GitHub Releases:** Latest = `v1.2.0` (`2026-12-21T08:52:16Z`); older = `dev-build` (Pre-release, `2026-11-29T19:31:47Z`), `v1.1.0`, `v1.0.51`, `v1.0.50`. Zero `v1.3.0` releases or drafts.

---

## 3. Exact Source Commit Ranges & Version Alignment

- **`b87fe68..429d694` (`origin` `v1.2.0` -> `origin/dev`):** **62 total commits / 53 non-merge commits** (`181 files changed, +48419/-29519`).
- **`92a1a8d..429d694` (local `v1.2.0` tag -> `origin/dev`):** **61 total commits / 52 non-merge commits**.
- **`049f48f..429d694` (`origin/main` -> `origin/dev`, PR #4 scope):** **222 commits** (`415 files changed, +74135/-35419`).
- **`049f48f..b87fe68` (`origin/main` -> `origin` `v1.2.0` context):** **160 commits** (already shipped in `v1.2.0`).
- **`2656d50..429d694` (remediation PRs #5–#8 delta):** **13 files changed, +2193/-340**.
- **Version alignment (`1.3.0` / `10300`):**
  - `package.json`: `"version": "1.3.0"`
  - `package-lock.json`: root & `packages[""]` = `"1.3.0"`
  - `ios/App/App.xcodeproj/project.pbxproj:409,416,431,438,452,461,477,486`: `MARKETING_VERSION = 1.3.0`, `CURRENT_PROJECT_VERSION = 10300` (4 build configs)
  - `android/app/build.gradle:7,38,39`: single `applicationId "com.valzevox.eclipsemobile"`, semver-derived `versionCode` (`Math.max(envCode, semverCode)` -> `10300`), `versionName` = `"1.3.0"`
  - `src/renderer/build-info.js`: `"version":"1.3.0"`

---

## 4. Universal APK, Updater & Runtime Vendor Support (Verified on `429d694`)

- **Single Android variant (`android/app/build.gradle`):** Zero `productFlavors`/`flavorDimensions`, canonical `applicationId "com.valzevox.eclipsemobile"`, fail-closed release signing in `signingConfigs.release` and task `doFirst` hooks.
- **Native updater integrity (`AppUpdater.java`, `MediaControlsPlugin.java`):** Strict 64-byte Base64 SHA-512 verification, `size > 0` and exact byte-size check, HTTPS-only download & redirects (`MAX_REDIRECTS = 5`), HTTP `200`/`206` `Content-Range` validation, `verifyApk` (`packageName`, `versionCode >`, null-safe `sameSigner`), re-hash prior to install.
- **JS updater policy (`src/renderer/ui/update-notifier.js`):** Serves `packages.universal` with `packages.standard` compatibility alias only (zero `packages.vivo`), rejects `com.spotify.music` in-place (even blocked/mandatory) with Vietnamese migration modal and `MIGRATION_GUIDE_URL` (`blob/main/...`), fails closed on unknown/missing Android package IDs, zero `openExternal` bypass on native Android `.apk` downloads.
- **Vivo / iQOO runtime support preserved:** `VivoIsland.java`, `IslandOverlay.java`, `MediaControlsPlugin.java` (`islandState()` reports `"universal"`, `"legacy-vivo"`, or `"unknown"`), `mobile/media-controls.js`, and `mobile/mobile-ui.js` (`Origin Island`) remain intact.

---

## 5. Remediation PRs #5–#8 Summary (Merged into `429d694`)

- **PR #5 (`7833378` -> `ea6703a`, workflow safety — closes `P1-5`):** Removed `workflow_dispatch` completely from `.github/workflows/release.yml` (manual branch verification stays in zero-secret `ci.yml`); restricted `release.yml` strictly to `push.tags: ['v*']`; added `concurrency` (`cancel-in-progress: false`), `umask 077` before keystore decode, pre-build `validateReleaseSource()` + `validateReleaseNotesFile()` (`REQUIRE_RELEASE_NOTES: 'true'`) across all 3 jobs, case-insensitive `vivo|standard` & `*debug*`/`*unsigned*` rejection, **`Inspect Release APK Metadata`** (`aapt2`/`aapt`/`apkanalyzer` exact-boundary + `apksigner verify` + reject `CN=Android Debug`), exact `.apk` allowlist during `latest.json` generation, and updated `docs/release-rules.md`.
- **PR #6 (`ad75f39` -> `062ceaf`, TLS verification — closes `P1-2`):** Removed both `rejectUnauthorized: false` occurrences from `src/server/server.js` (ZingMP3 search & lyrics requests); refused `3xx` redirects across `fetchZingCookies`, `zingmp3.vn` search, `ac.mp3.zing.vn` fallback, lyric fetch, and `data.file`; omitted empty `Cookie` headers; enforced `https:` + timeout on `data.file`; added `test/zingmp3-tls-security.test.js` (6 ephemeral ECDSA TLS tests). Live diagnostic: `zingmp3.vn:443` validates cleanly under TLS 1.3; `ac.mp3.zing.vn:443` fails closed with `ERR_TLS_CERT_ALTNAME_INVALID`.
- **PR #7 (`8321fbb` -> `b3e2cdf`, security audit & crypto shim):** Hardened `mobile/shims/crypto.js` (4 real fixes: `timingSafeEqual` strict `ArrayBuffer.isView` + raw `byteLength`, `randomBytes` integer/CSPRNG/65536-byte chunking, null-prototype `HASHES` lookup, strict encoding/copy-isolation/finalization + transient `.fill(0)` cleanup), verified compiled into `www/mobile-bridge.js`, added `test/crypto-shim-security.test.js` (9 tests), and refreshed `docs/release/eclipse-mobile-v1.3.0-security-audit.md` adding newly identified `P1-3`, `P1-4`, and `P2-7`.
- **PR #8 (`c13c80b` -> `429d694`, Last.fm ownership hooks — `P1-1` remains OPEN):** Added `resolveLastfmDefaultPair()` (`ECLIPSE_LASTFM_API_KEY` + `ECLIPSE_LASTFM_API_SECRET` fail-closed override, `ECLIPSE_LASTFM_DISABLE_DEFAULT=1` Model A kill switch), `503` / `code: 'not_configured'` guards without wiping stored sessions, localized `T(...)` setup handling in `src/renderer/features/lastfm.js` (clearing `#lastfm-input-secret` on close), removed duplicate upstream secret literal from `test/lastfm.test.js`, added explicit Last.fm backup-exclusion regression test in `test/backup-core.test.js`, and created `docs/release/lastfm-credential-ownership-v1.3.0.md`. Legacy upstream pair at `src/server/server.js:7943-7944` remains temporarily active pending owner Model A vs Model B decision.

---

## 6. Security & Secret Exposure Status (`P0` / `P1` / `P2`)

Full details: `docs/release/eclipse-mobile-v1.3.0-security-audit.md` (**2 P0 | 3 OPEN P1 + 2 CLOSED P1 | 7 P2**; zero secret values printed; `gitleaks`/`trufflehog`/`semgrep` unavailable locally so custom redacted Node.js scanners used).

- **P0-1 (OPEN — blocks release):** Legacy `android/eclipse-release.jks` (`2,730` B, blob `8bbe1fe1...`) absent from tracked tree (`.gitignore:49-54`) but reachable in public history (`a1f3a88`, `e8026dd`, `8ead890`, `4ae8053`). Requires offline keystore generation and clean-break cutover.
- **P0-2 (OPEN — blocks release):** Live `gh secret list` (names/timestamps only):
  - `RELEASE_KEYSTORE_BASE64`: **PRESENT** (`2026-11-29T19:26:08Z`, predates rotation — stale/legacy)
  - `ECLIPSE_KEYSTORE_PASSWORD`: **MISSING**
  - `ECLIPSE_KEY_PASSWORD`: **MISSING**
  - `ECLIPSE_KEY_ALIAS`: **MISSING**
- **P1-1 (OPEN — owner gate):** Upstream-published Last.fm app key pair at `src/server/server.js:7943-7944` (relocated from `7907-7908` after PR #8; duplicate removed from `test/lastfm.test.js`).
- **P1-2 (CLOSED — PR #6 `062ceaf`):** Both `rejectUnauthorized: false` calls removed from `src/server/server.js`; strict TLS + redirect refusal verified.
- **P1-3 (OPEN — owner gate):** Embedded `GENIUS_CLIENT_TOKEN` at `src/server/server.js:3824` (Bearer header `3931`) duplicated in `scripts/probe-genius.js:9`.
- **P1-4 (OPEN — pre-migration hardening):** `src/server/ytm-auth.js:144-146` silent plaintext Base64 fallback mislabeled `enc: true` (no `createCipheriv` in `mobile/shims/crypto.js`, no `__eclipseHardwareVault` registered), plus iOS `/data` mapped to Files-visible, backed-up `Directory.Documents` (`mobile/shims/store.js:10-11`).
- **P1-5 (CLOSED — PR #5 `ea6703a`):** `workflow_dispatch` removed from `.github/workflows/release.yml`; all 3 jobs gated to tag pushes.
- **P2-1..P2-7 (Accepted / future hardening):** `eclipse_listenbrainz_token` excluded from backups (PR #2 verified) but retained in profile-local WebView `localStorage`; mobile `__eclipseVault` (`eclipse_secret_*`) plaintext `localStorage`; Zing MP3 public web-client constants (`server.js:4433,4435,4507-4508`, `probe-zing.js:17-18`, `test/crypto-shim-hmac.test.js:18,29,30`) + dev cookie log (`probe-zing.js:98`); Discord `CLIENT_ID`; fixed `.rfacc` packaging key; synthetic test fixtures; `profiles-core.js` `Math.random()` non-secret ID fallback + legacy identifiers.

---

## 7. GitHub Actions CI & ECC Tools Record

### Live CI Runs on `429d6947eb0da025be3be0a36cdaa77dcca57245`
- **Run `51848843787` (`CI`, `push`, `dev` @ `429d694`):** `completed / success` (`3m15s`, `https://github.com/valzevox/eclipse-mobile/actions/runs/51848843787`) — **980 tests | 979 pass | 0 fail | 0 cancelled | 1 skipped | `34979.47ms`**, exact-1 `app-debug.apk` (`9.8M`, artifact `17873257815`, `9561991` B zip, APK SHA-256 `96492d44365350bf7bee84fcc23f3043807fcd5d6564dde7f7f9f7d745b9dd28`, zip SHA-256 `2b42e54e676e0e2b17aaa95ddc7b51b5d74f3d6999092e4240f00ccfdcb93022`), `Inspect Debug APK Metadata` (`packageName=com.valzevox.eclipsemobile versionCode=10300 versionName=1.3.0`), fail-closed `:app:validateSigningRelease` (`6s`).
- **Run `51848849802` (`CI`, `pull_request`, PR #4 `dev` @ `429d694`):** `completed / success` (`2m41s`, `https://github.com/valzevox/eclipse-mobile/actions/runs/51848849802`) — **980 tests | 979 pass | 0 fail | 0 cancelled | 1 skipped | `33747.49ms`**, exact-1 `app-debug.apk` (`9.8M`, artifact `17872902966`, `9561986` B zip, APK SHA-256 `3b4848f9b9270b1722db6cbb91d09187b147ca241f3b8e29cb30452477ec2c28`, zip SHA-256 `71270c84cff2437dc449194372a84570b98af73f17ca53c0ffa8da8f5148df55`), `Inspect Debug APK Metadata` (`packageName=com.valzevox.eclipsemobile versionCode=10300 versionName=1.3.0`), fail-closed `:app:validateSigningRelease` (`6s`).

### Remediation & Historical CI Runs (All `completed` Except Superseded)
- PR #5 `51848143014` (`7833378`): `success` (`960/959/0/1`, `34069.49ms`)
- PR #6 `51848297568` (`ad75f39`): `success` (`965/964/0/1`, `32373.17ms`)
- PR #7 `51848337688` (`8321fbb`): `success` (`968/967/0/1`, `35562.21ms`)
- PR #8 `51848373639` (`c13c80b`): `success` (`964/963/0/1`, `35044.10ms`)
- Prior PR #4 `51845352799` & `dev` push `51844985228` (`2656d50`): `success`
- PR #3 `51844510835` (`5f81608`): `success`; `51843947575` (`9c6f30c`): `failure` (fixed by `5f81608` exact-boundary `aapt2` regex)
- Earlier baseline: `51840653820` (`a28888e`, `success`), `51840437472` (`4667ce6`, `cancelled`), `51839953888` (`2fb6f23`, `success`), `51812284829` (`30ec052`, `success`)

### ECC Tools on PR #4 (`429d694`, comment `8076004272`, `2026-12-25T21:15:21Z`)
- **NOT green:** `2 passed | 2 neutral | 2 failed (action_required)` (`Checks: read and write` denied/unavailable for app).
  - **Failed:** `ECC Tools / PR Config Audit` (`[high] Environment variable with secret exposed (.github/workflows/release.yml)`) and `ECC Tools / Security Evidence` (`Mode: enforce`, `mobile/shims/crypto.js` lacks SARIF/scanner evidence artifact).
  - **Passed:** `PR Harness Audit`, `Hosted Promotion Readiness`.
  - **Neutral:** `PR Risk Taxonomy` (`415` changed files, `2` security-sensitive, `2` install/manifest, `142` CI/workflow), `Reference Set Readiness` (`1/7` = `14%`).

---

## 8. Release Notes, Migration Guide & Rules Alignment

- `release_notes_v1.3.0.md`: Refreshed to `b87fe68..429d694` (`62 total / 53 non-merge`, `049f48f..b87fe68 = 160`), reflects PRs #5–#8, verified `renderMarkdown()` compliant.
- `docs/release/universal-apk-migration-v1.3.0.md`: Covers all 6 user paths (dedicated subsections for Paths 1–6), backup `version: 1` includes/excludes, `src/renderer/modules/library-hub.js:160`, and `MIGRATION_GUIDE_URL` `blob/main/...` note.
- `docs/release-rules.md`: Updated in PR #5 (`ea6703a`) for tag-push-only `release.yml`, `Inspect Release APK Metadata`, and zero-secret `ci.yml` manual dispatch.
- `.gitignore:45` ignores `release-notes-*.md` (hyphen), not `release_notes_v1.3.0.md` (underscore).

---

## 9. Unverified Items & Real-Device QA Matrix (All 9 Scenarios `UNVERIFIED`)

1. Legacy Standard (`com.valzevox.eclipsemobile`) same-signer -> Universal `v1.3.0` — **UNVERIFIED**
2. Legacy Standard (`com.valzevox.eclipsemobile`) new-signer cutover -> Universal `v1.3.0` — **UNVERIFIED**
3. Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`) — **UNVERIFIED**
4. Fresh install of Universal APK (`com.valzevox.eclipsemobile`, Android 10 & 11+) — **UNVERIFIED**
5. Vivo / iQOO device running Universal APK (`VivoIsland` vs `IslandOverlay`) — **UNVERIFIED**
6. Other Android manufacturers (Samsung / Xiaomi / Pixel) running Universal APK — **UNVERIFIED**
7. Signed release APK build, `apksigner` cert verification, & `release.yml` Draft Release upload — **UNVERIFIED / NOT RUN**
8. Live auto-updater E2E test (`latest.json` download, SHA-512 check, install prompt) — **UNVERIFIED / NOT RUN**
9. Physical iOS sideload / SideStore install, native OAuth pop-up sign-in, `.m4a` lyric timing, and audio/visual QA — **UNVERIFIED / NOT RUN**

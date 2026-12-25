# Eclipse Mobile v1.3.0 — Final Security & PR Readiness Dossier

> **Overall Verdict:** **NO-GO FOR PRODUCTION RELEASE** — Gates **B**, **C**, and **D** remain **BLOCKED / UNVERIFIED**. Do **not** merge to `main`, tag `v1.3.0`, or publish a release until the owner completes the actions in Section 18.
> **Snapshot Timestamp (UTC):** `2026-12-25T21:18Z` (local date `2026-12-26`).
> **Redaction Policy:** Zero secret, password, key, alias, token, cookie, or credential values appear in this document.

---

## 1. Latest `main`, `dev`, Tag & PR SHAs

| Ref / Branch | Full SHA | Short SHA | Live Notes |
| --- | --- | --- | --- |
| `origin/main` | `049f48f36efe330daf7e3197a57a8edd834659e2` | `049f48f` | `v1.1.0` baseline (PR #4 target base) |
| `origin/dev` | `429d6947eb0da025be3be0a36cdaa77dcca57245` | `429d694` | Integrated tip after PRs #1–#3, #5–#8 (`514` tracked files; `v1.3.0` / `10300`) |
| `origin` `refs/tags/v1.2.0` | `b87fe681ebe12a9b87128c2aad01df2a0e4b2078` | `b87fe68` | Published remote `v1.2.0` baseline (`2026-12-21T08:52:16Z`) |
| Local lightweight tag `v1.2.0` | `92a1a8d5b1b382df4bc684f214973993feb2b231` | `92a1a8d` | Child of `b87fe68` (CI double-quote fix; preserved) |
| PR #4 head (`dev`) | `429d6947eb0da025be3be0a36cdaa77dcca57245` | `429d694` | `OPEN` -> `main` (`049f48f`) |
| `docs/mobile-release-refresh-v1.3.0` | Branched from `429d6947eb0da025be3be0a36cdaa77dcca57245` | — | Local docs refresh branch (not pushed) |
| `refs/tags/v1.3*` | None | — | Zero `v1.3*` tags or Draft Releases exist |

Exact commit range totals:
- `b87fe68..429d694` (`origin` `v1.2.0` -> `origin/dev`): **62 total / 53 non-merge commits** (`181 files changed, +48419/-29519`)
- `92a1a8d..429d694` (local `v1.2.0` -> `origin/dev`): **61 total / 52 non-merge commits**
- `049f48f..429d694` (`origin/main` -> `origin/dev`, PR #4): **222 commits** (`415 files changed, +74135/-35419`)
- `049f48f..b87fe68` (`origin/main` -> `origin` `v1.2.0`): **160 commits** (already shipped in `v1.2.0`)
- `2656d50..429d694` (remediation PRs #5–#8): **13 files changed, +2193/-340**

---

## 2. PR #1–#4 Status

| PR | Title | Base <- Head | State | Merge Commit / Live Status |
| :-: | :--- | :--- | :--- | :--- |
| **#1** | `fix(release): harden signing, updater integrity, SideStore, and bump v1.3.0` | `dev` <- `fix/mobile-release-readiness-v1.3.0` (`30ec052`) | `MERGED` | `4667ce6e63df6f29f4aefd90cda9c73f21e251d2` (`2026-12-25T20:01:54Z`) |
| **#2** | `fix(backup): exclude ListenBrainz token and device-bound keys from backup/restore` | `dev` <- `fix/backup-credential-safety-v1.3.0` (`76cffc9`) | `MERGED` | `a28888e0dd18d6525cdf11efc002c0155d87d50e` (`2026-12-25T20:03:44Z`) |
| **#3** | `feat(release): migrate Android to single universal APK and add main-only release guard` | `dev` <- `release/v1.3.0-prep` (`5f81608`) | `MERGED` | `2656d502cbee9eab15c8dba6454b1c7ceba9e4bb` (`2026-12-25T20:40:18Z`) |
| **#4** | `chore(release): promote dev to main for v1.3.0 (Universal APK, backup safety, main-only release guard)` | `main` <- `dev` (`429d694`) | **`OPEN`** | `MERGEABLE`, `mergeStateStatus: BLOCKED`, `reviewDecision: REVIEW_REQUIRED` (1 approving review required, `dismiss_stale_reviews: true`, 0 reviews) |

---

## 3. Remediation PRs (#5–#8) and Merge Commits

| PR | Branch (`headSha`) | Merge Commit | Merged At (UTC) | PR CI Run |
| :-: | :--- | :--- | :--- | :--- |
| **#5** | `fix/mobile-release-workflow-safety-v1.3.0` (`783337856063d60df53388fa4ad750fdbe6c08a0`) | `ea6703a2436b8e8510a50babb277795c75c979fe` | `2026-12-25T21:13:06Z` | `51848143014` (`success`, `960/959/0/1`, `34069.49ms`) |
| **#6** | `fix/mobile-tls-verification-v1.3.0` (`ad75f3920731c195e481e7e819b969d6cab47c8a`) | `062ceaffc8f925d44a651db50e4d0ceb9e10f494` | `2026-12-25T21:13:13Z` | `51848297568` (`success`, `965/964/0/1`, `32373.17ms`) |
| **#7** | `fix/mobile-security-evidence-v1.3.0` (`8321fbbfdb10bd14445e70a8e210fe7f3de1faea`) | `b3e2cd3fa6e764d355d0fad291f9014cd8a1a959` | `2026-12-25T21:13:19Z` | `51848337688` (`success`, `968/967/0/1`, `35562.21ms`) |
| **#8** | `fix/mobile-lastfm-credential-ownership-v1.3.0` (`c13c80b8f8ae4f1af6ae9a354870392463b57616`) | `429d6947eb0da025be3be0a36cdaa77dcca57245` | `2026-12-25T21:13:25Z` | `51848373639` (`success`, `964/963/0/1`, `35044.10ms`) |

---

## 4. Changed-File List (`049f48f..429d694` Summary & `2656d50..429d694` Exact List)

- **Full PR #4 diff summary (`049f48f..429d694`):** **415 files changed, +74135/-35419** (includes 160 commits already published in `v1.2.0` plus 62 commits from `b87fe68..429d694`).
- **Delta since `v1.2.0` (`b87fe68..429d694`):** **181 files changed, +48419/-29519**.
- **Exact remediation diff (`2656d50..429d694`, 13 files, `+2193/-340`):**
  1. `.github/validate-release-tag.js` (`+88/-...`, `88` changed) — rejects `workflow_dispatch`, adds `validateReleaseNotesFile()` & `expectedVersionCode`
  2. `.github/workflows/release.yml` (`209` changed) — tag-push-only, `concurrency`, `umask 077`, `Inspect Release APK Metadata`, strict `.apk` allowlist
  3. `docs/release-rules.md` (`16` changed) — updated Sections 4, 6, 8 for tag-push-only release workflow
  4. `docs/release/eclipse-mobile-v1.3.0-security-audit.md` (`276` changed) — refreshed audit with `P1-3`, `P1-4`, `P2-7`
  5. `docs/release/lastfm-credential-ownership-v1.3.0.md` (`+122`, new) — `P1-1` Model A/B assessment
  6. `mobile/shims/crypto.js` (`121` changed) — 4 fail-closed/correctness fixes
  7. `src/renderer/features/lastfm.js` (`97` changed) — localized setup handling & `#lastfm-input-secret` clear
  8. `src/server/server.js` (`137` changed) — TLS/redirect hardening (PR #6) + Last.fm env hook & `503` guards (PR #8)
  9. `test/backup-core.test.js` (`+46`) — explicit Last.fm credential/session/vault exclusion regression test
  10. `test/crypto-shim-security.test.js` (`+245`, new) — 9 behavioral & static crypto shim tests
  11. `test/lastfm.test.js` (`386` changed) — removed duplicate upstream literal; synthetic env tests
  12. `test/release-hardening.test.js` (`283` changed) — tag-push-only, `validateReleaseNotesFile`, `Prepare APK Asset` matrix
  13. `test/zingmp3-tls-security.test.js` (`+507`, new) — 6 ephemeral ECDSA X.509 v3 TLS tests
- **Docs refresh branch additions/updates (on top of `429d694`):**
  - Updated: `docs/release/eclipse-mobile-v1.3.0-release-preparation-report.md`, `docs/release/universal-apk-migration-v1.3.0.md`, `docs/release/eclipse-mobile-v1.3.0-security-audit.md`, `release_notes_v1.3.0.md`
  - Created: `docs/release/eclipse-mobile-v1.3.0-release-final-report.md`, `docs/release/eclipse-mobile-v1.3.0-final-security-and-pr-readiness.md`

---

## 5. TLS Remediation Evidence (`P1-2` — CLOSED via PR #6 `062ceaf`)

- **Before fix (`2656d50`):** Exact `2` production `rejectUnauthorized: false` hits across tracked source:
  - `src/server/server.js:4455` (`ac.mp3.zing.vn` fallback search)
  - `src/server/server.js:4497` (`zingmp3.vn/api/v2/lyric/get/lyric`, sends provider `Cookie`)
- **Zero other bypasses:** No `NODE_TLS_REJECT_UNAUTHORIZED`, custom `https.Agent`/`tls.connect` bypasses, `checkServerIdentity`, `TrustManager`/`HostnameVerifier`, `onReceivedSslError`, or `NSAllowsArbitraryLoads` hits in `src/`, `mobile/`, `android/`, `ios/`, `tools/`, `.github/workflows/`, or `scripts/`.
- **Fixes merged (`062ceaf`):**
  - Removed both `rejectUnauthorized: false` options (zero insecure retry).
  - Refused `3xx` redirects (`res.resume()` + return empty) in `fetchZingCookies`, `zingmp3.vn` search, `ac.mp3.zing.vn` fallback (`server.js:4469-4477`), `zingmp3.vn` lyric fetch (`server.js:4521-4525`), and `jsonObj.data.file`.
  - Omitted empty `Cookie` headers (`server.js:4520`).
  - Enforced `https:` URL protocol check and timeout handler on `jsonObj.data.file`.
- **Live upstream TLS diagnostic (no cookies/secrets sent):**
  - `zingmp3.vn:443`: **`authorized: true`**, `TLSv1.3`, `subjectCN: *.zingmp3.vn`, issuer `RapidSSL G5 TLS ECC P-384 SHA384 2022 CA1`, valid `Nov 17 2026 GMT` – `Jun 3 2027 GMT`, `GET /` HTTP `200`, `location: null`, `hasSetCookie: true`.
  - `ac.mp3.zing.vn:443`: **`authorized: false`**, **`ERR_TLS_CERT_ALTNAME_INVALID`** (SANs serve `*.global.mp3.zing.vn` hosts, not `ac.mp3.zing.vn`). Kept as standard-TLS fallback so it **fails closed** without bypass or cookie forwarding (preserving `test/lyrics-handle.test.js:229`).
- **Regression suite:** `test/zingmp3-tls-security.test.js` (`6` tests, pure in-memory ephemeral ECDSA X.509 v3 cert generator — zero static keys/fixtures/external `openssl`).
- **Residual upstream note:** `@capacitor/android` `native-bridge.js:526-532` and `@capacitor/ios` `HttpRequestHandler.swift` do not pass/expose `disableRedirects` for direct `window.fetch` calls (not patched locally without native device verification); `mobile/dev-server.mjs` is dev-only.

---

## 6. Last.fm Credential Architecture & Owner Gate Status (`P1-1` — **OPEN**)

Full doc: `docs/release/lastfm-credential-ownership-v1.3.0.md`.
- **Status:** **`P1-1` remains OPEN / UNRESOLVED.** Upstream-published application pair (`LASTFM_API_KEY` / `LASTFM_API_SECRET`) remains temporarily at `src/server/server.js:7943-7944` (moved from `7907-7908` after PR #8) so existing default-connected users do not silently break.
- **Bundling truth:** `mobile/build.mjs:30-50` bundles `mobile/bridge.js:133` -> `src/server/server.js` directly into `www/mobile-bridge.js` (Android/iOS) and desktop Electron packages `src/server/server.js`. Any shared secret embedded in client artifacts (even via `.env` or GitHub Secrets at build time) is **not confidential**.
- **Duplicate removed:** Hardcoded upstream `LASTFM_API_SECRET` literal removed from `test/lastfm.test.js` (replaced with synthetic env fixtures).
- **Safe hooks added (PR #8 `429d694`):** `resolveLastfmDefaultPair()` (`server.js:7951-7968`) supports `ECLIPSE_LASTFM_API_KEY` + `ECLIPSE_LASTFM_API_SECRET` (fail-closed on partial/malformed override) and `ECLIPSE_LASTFM_DISABLE_DEFAULT=1` (Model A kill switch); auth routes return `503` / `code: 'not_configured'`; scrobble/now-playing preserve stored sessions on missing default; `lastfmGet` never borrows another profile's custom key; `lastfm.js` shows localized `T(...)` setup state and clears `#lastfm-input-secret` on close.
- **Owner gate decision:** Pick **Option 1 — Strict Model A (BYO)** (remove `server.js:7943-7944`, zero backend, accept disabled `lastfmSimilarTracks` without key) **or Option 2 — Model B (Eclipse backend proxy)** (register Eclipse-owned app, hold secret exclusively server-side, migrate existing sessions).

---

## 7. Release Workflow Manual-Dispatch Behavior (`P1-5` — CLOSED via PR #5 `ea6703a`)

- **`workflow_dispatch:` removed completely from `.github/workflows/release.yml`** (and rejected on all refs including `refs/heads/main` inside `validateReleaseSource()`).
- **Why:** `.github/workflows/ci.yml` already provides zero-secret `workflow_dispatch` on any branch (`contents: read`, full `npm test`, `assembleDebug`, exact-1 Universal `app-debug.apk`, exact-boundary `Inspect Debug APK Metadata`, fail-closed `:app:validateSigningRelease --no-daemon`, artifact upload). Retaining `workflow_dispatch` on secret-bearing `release.yml` kept signing steps reachable on manual runs.
- **Tradeoff:** macOS unsigned iOS compilation (`build-ipa` on `macos-15-intel`) runs only on stable `vX.Y.Z` tag pushes reachable from `origin/main` (not via manual `release.yml` dispatch).

---

## 8. Main-Only Stable Tag Behavior (`.github/workflows/release.yml` + `.github/validate-release-tag.js`)

- Trigger strictly `on: push: tags: ['v*']`; `permissions: contents: read` at top level (`contents: write` scoped exclusively to `publish-release` at `L394-395`).
- `concurrency: group: mobile-release-${{ github.event_name }}-${{ github.ref }}`, `cancel-in-progress: false`.
- All 3 jobs (`build-apk`, `build-ipa`, `publish-release`) carry job-level `if: github.event_name == 'push' && startsWith(github.ref, 'refs/tags/')`.
- Pre-build gate in all 3 jobs (`fetch-depth: 0`, `git fetch origin main`, `VALIDATE_MODE: source`, `REQUIRE_RELEASE_NOTES: 'true'`) checks strict `vX.Y.Z` tag matching `package.json`, `origin/main` ancestry, optional `expectedVersionCode`, and non-empty regular file `release_notes_<tag>.md` via `validateReleaseNotesFile()` **before** JDK, `npm ci`, secrets, keystore decode, builds, or artifact downloads.
- Step-scoped secret bindings only (`L67` `RELEASE_KEYSTORE_BASE64`; `L83-85` `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, `ECLIPSE_KEY_ALIAS`), `umask 077` before decoding `android/eclipse-release.jks`, `if: always()` cleanup (`L296-298`), zero `${{ }}` inside `run:`, zero `-P` CLI secrets, zero `set -x`.
- `Inspect Release APK Metadata` (`L174`) enforces exact-boundary `aapt2`/`aapt`/`apkanalyzer` metadata (`com.valzevox.eclipsemobile`, `10300`, `1.3.0`), `apksigner verify`, and rejects `CN=Android Debug` certificates before artifact upload.
- `publish-release` enforces exact `.apk` allowlist (`Eclipse.apk`, `Eclipse-${tag}.apk`), rejects `*vivo*`, verifies 64-byte Base64 SHA-512 & byte size, and hardcodes `draft: true`, `prerelease: false`, `make_latest: 'false'` (`L575-577`).

---

## 9. ECC Tools Findings & Dispositions (PR #4 @ `429d694`, comment `8076004272`)

- **Live status (`2026-12-25T21:15:21Z`):** **NOT green** — **2 passed · 2 neutral · 2 failed · 0 pending · 0 errored** (`Checks: read and write` denied/unavailable for app).

| Check | Status | Exact Finding & Disposition |
| --- | --- | --- |
| `ECC Tools / PR Config Audit` | **Failed (`action_required`)** | `[high] Environment variable with secret exposed (.github/workflows/release.yml)` (no line/var/rule emitted). **Disposition:** Static heuristic false positive on active leak — all 4 secret mappings are step-scoped, quoted, never passed via `-P`, never logged/uploaded, deleted `if: always()`, and `workflow_dispatch` is now removed (`ea6703a`). Cannot confirm rule ID without ECC scanner detail. |
| `ECC Tools / Security Evidence` | **Failed (`action_required`, `Mode: enforce`)** | Flags `mobile/shims/crypto.js` (`1 security-sensitive paths changed; 0 security scanner or security-focused validation artifacts changed`). **Disposition:** Unit tests (`test/crypto-shim-security.test.js`, 9 tests) are merged and passing, but do **not** satisfy ECC's SARIF/scanner-artifact heuristic. Requires owner decision on adding SARIF/scanner CI upload or accepting documented waiver. |
| `ECC Tools / PR Harness Audit` | **Passed (`success`)** | No harness issues across `ci.yml` and `release.yml`. |
| `ECC Tools / Hosted Promotion Readiness` | **Passed (`success`)** | No hosted promotion evidence gaps across `415` changed files (`0` corpus matches). |
| `ECC Tools / PR Risk Taxonomy` | **Neutral** | 3 buckets across `415` files: `2` security-sensitive, `2` install/manifest, `142` CI/workflow paths. |
| `ECC Tools / Reference Set Readiness` | **Neutral** | Reference evidence present for `1/7` areas (`14%`) across `415` changed files. |

---

## 10. Secret Scanner Method & Limitations

- **Unavailable scanners locally:** `gitleaks`, `trufflehog`, `semgrep`, and `detect-secrets` are **not installed** in this environment.
- **Methods used:** Custom redacted Node.js scanners covering tracked files (`511` at `2656d50`: `451` text scanned, `60` binary skipped; `514` tracked files at `429d694` after 3 new files in PRs #6–#8), `049f48f..2656d50` diff scan (`72,252` added lines), targeted `git log --all -G/-S` history checks, `gh secret list` (names/timestamps only), line-by-line review of `ci.yml`/`release.yml`/`mobile/shims/crypto.js`, and behavioral regression tests.
- **Explicit limitation:** Because dedicated entropy/history scanners are absent, this dossier does **not** claim "zero secrets exist anywhere in the repository or Git history."

---

## 11. Full Test Results & CI Links (Local vs Live CI)

### Live GitHub Actions CI Runs
| Run ID | Trigger / Ref / SHA | Result | Test Counts | Link |
| --- | :--- | :--- | :--- | :--- |
| **`51848843787`** | `push` / `dev` @ `429d694` | **`success`** (`3m15s`) | `980` total \| `979` pass \| `0` fail \| `1` skip (`34979.47ms`) | https://github.com/valzevox/eclipse-mobile/actions/runs/51848843787 |
| **`51848849802`** | `pull_request` / PR #4 @ `429d694` | **`success`** (`2m41s`) | `980` total \| `979` pass \| `0` fail \| `1` skip (`33747.49ms`) | https://github.com/valzevox/eclipse-mobile/actions/runs/51848849802 |
| `51848143014` | `pull_request` / PR #5 @ `7833378` | `success` | `960/959/0/1` (`34069.49ms`) | https://github.com/valzevox/eclipse-mobile/actions/runs/51848143014 |
| `51848297568` | `pull_request` / PR #6 @ `ad75f39` | `success` | `965/964/0/1` (`32373.17ms`) | https://github.com/valzevox/eclipse-mobile/actions/runs/51848297568 |
| `51848337688` | `pull_request` / PR #7 @ `8321fbb` | `success` | `968/967/0/1` (`35562.21ms`) | https://github.com/valzevox/eclipse-mobile/actions/runs/51848337688 |
| `51848373639` | `pull_request` / PR #8 @ `c13c80b` | `success` | `964/963/0/1` (`35044.10ms`) | https://github.com/valzevox/eclipse-mobile/actions/runs/51848373639 |
| `51845352799` | `pull_request` / PR #4 @ `2656d50` | `success` | Prior pre-remediation baseline | https://github.com/valzevox/eclipse-mobile/actions/runs/51845352799 |
| `51844985228` | `push` / `dev` @ `2656d50` | `success` | Prior pre-remediation baseline | https://github.com/valzevox/eclipse-mobile/actions/runs/51844985228 |
| `51844510835` | `pull_request` / PR #3 @ `5f81608` | `success` | Exact-boundary `aapt2` fix verified | https://github.com/valzevox/eclipse-mobile/actions/runs/51844510835 |
| `51843947575` | `pull_request` / PR #3 @ `9c6f30c` | `failure` | Fixed by `5f81608` | https://github.com/valzevox/eclipse-mobile/actions/runs/51843947575 |

### Local Remediation-Branch Test Results (Post-`node mobile/build.mjs`)
- PR #5 (`7833378`): `960` total | `957` pass | `0` fail | `3` skip (`50243.1ms`, exit `0`); `bash -n` `19/19` OK, `0` `${{` in `run:`; `Inspect Release APK Metadata` stub matrix `11/11` pass.
- PR #6 (`ad75f39`): `965` total | `962` pass | `0` fail | `3` skip (`38426.5ms`, exit `0`); pre-build flake `test/server-stability.test.js:570` (`Genius first...`), solo `20` total | `19` pass | `0` fail | `1` skip.
- PR #7 (`8321fbb`): `968` total | `965` pass | `0` fail | `3` skip (`37151.8989ms`, exit `0`); targeted crypto/bridge `19/19` pass.
- PR #8 (`c13c80b`): `964` total | `960` pass | `1` fail (unrelated parallel flake `test/image-proxy.test.js:24`) | `3` skip (`31231.0ms`, exit `1`); solo `image-proxy.test.js` `1/1` pass (`1831.6ms`); targeted Last.fm/backup `45/45` pass.
- Integrated `429d694` local QA: tracked by `final-qa` (Phase 2).

---

## 12. Universal APK Verification (Debug CI Only vs Signed Release)

- **Verified in Debug CI (`51848843787`, `51848849802`):**
  - Exact-1 `app-debug.apk` produced (zero `*vivo*` or `*standard*` APK assets).
  - `Inspect Debug APK Metadata`: `packageName=com.valzevox.eclipsemobile`, `versionCode=10300`, `versionName=1.3.0`.
  - Artifact sizes & digests:
    - Run `51848843787` (artifact `17873257815`, zip `9561991` B, APK `9.8M`): APK SHA-256 `96492d44365350bf7bee84fcc23f3043807fcd5d6564dde7f7f9f7d745b9dd28`; zip SHA-256 `2b42e54e676e0e2b17aaa95ddc7b51b5d74f3d6999092e4240f00ccfdcb93022`.
    - Run `51848849802` (artifact `17872902966`, zip `9561986` B, APK `9.8M`): APK SHA-256 `3b4848f9b9270b1722db6cbb91d09187b147ca241f3b8e29cb30452477ec2c28`; zip SHA-256 `71270c84cff2437dc449194372a84570b98af73f17ca53c0ffa8da8f5148df55`.
  - Fail-closed `:app:validateSigningRelease --no-daemon` without signing secrets passed in `6s`.
- **Signed Release APK (`assembleRelease`, `apksigner` cert/lineage, `release.yml` Draft Release):** **`UNVERIFIED / NOT RUN`**.

---

## 13. Backup Security State

- **PR #2 (`a28888e`) + PR #8 (`429d694`) verified:** `src/renderer/features/backup-core.js:141-147` excludes `eclipse_listenbrainz_token`, `eclipse_secret_*`, `eclipse_lastfm_(?!enabled$)`, `eclipse_sync_*`, `eclipse_profiles?(?:_|$)`, `eclipse_p:`, custom CSS/backgrounds, and device-bound/installation keys. Legacy `riff_*` variants map through `fromRiff()` (`L219,233`) and are stripped into `skipped` on restore. `eclipse_listenbrainz_token` remains per-profile in `profiles-core.js`.
- **Known residual storage risks:**
  - **`P2-1`:** `eclipse_listenbrainz_token` stored in profile-local WebView `localStorage` (`mobile/listenbrainz.js:4,26,29`).
  - **`P2-2`:** Mobile `__eclipseVault` (`mobile/bridge.js:116-124`) stores `eclipse_secret_*` (Last.fm session keys & custom pairs) in plaintext WebView `localStorage`.
  - **`P1-4` (OPEN):** `src/server/ytm-auth.js:144-146` falls back to plaintext `type: 'base64'` mislabeled `enc: true` (no `createCipheriv` in `mobile/shims/crypto.js`, no `__eclipseHardwareVault` registered), and on **iOS** `/data` maps to Files-visible, backed-up `Directory.Documents` (`mobile/shims/store.js:10-11`).

---

## 14. Updated Migration Documentation Summary (All 6 Paths)

Refreshed in `docs/release/universal-apk-migration-v1.3.0.md` with dedicated subsections for all 6 user/runtime paths:
1. Legacy Standard (`com.valzevox.eclipsemobile`) with **same** signing certificate (in-place update by design, `UNVERIFIED`)
2. Legacy Standard (`com.valzevox.eclipsemobile`) with **new** signing certificate (blocked by `sameSigner` + OS; v3 lineage does not revoke compromised key; Backup -> Uninstall -> Install -> Restore)
3. Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`) (different package boundary; updater refuses in-place & shows Vietnamese modal)
4. **Fresh Universal install** (Android 10 & 11+ onboarding, permissions, `Music/Eclipse` / private fallback)
5. **Vivo / iQOO runtime on Universal** (`islandState()` `"universal"` + `vendor: "vivo"`, `VivoIsland` vs `IslandOverlay` fallback)
6. **Other Android manufacturers** (Samsung, Xiaomi, Pixel — `IslandOverlay`, API 36 promoted notification declaration, OEM battery optimization caveat)

Also documents backup format `version: 1`, per-profile exports, re-sign-in requirement, excluded local bytes/caches/CSS/Sync/widgets/permissions, `src/renderer/modules/library-hub.js:160`, and `MIGRATION_GUIDE_URL` (`blob/main/...`).

---

## 15. `P0` Signing State (Boolean Metadata Only)

- **`P0-1` (OPEN):** Legacy `android/eclipse-release.jks` (`2,730` B, blob `8bbe1fe1...`) is absent from tracked files (`.gitignore:49-54`) and `android/app/build.gradle` has zero literal fallbacks, **but** the legacy keystore remains publicly reachable in Git history (`a1f3a88`, `e8026dd`, `8ead890`, `4ae8053`; historic signing fallbacks removed in `cedb509`).
- **`P0-2` (OPEN):** Live `gh secret list -R valzevox/eclipse-mobile --json name,updatedAt`:
  - `RELEASE_KEYSTORE_BASE64`: **PRESENT** (`updatedAt: 2026-11-29T19:26:08Z`, predates rotation — stale/legacy)
  - `ECLIPSE_KEYSTORE_PASSWORD`: **MISSING**
  - `ECLIPSE_KEY_PASSWORD`: **MISSING**
  - `ECLIPSE_KEY_ALIAS`: **MISSING**

---

## 16. Real-Device QA (All 9 Scenarios `UNVERIFIED`)

1. Legacy Standard same-signer -> Universal `v1.3.0`: **UNVERIFIED**
2. Legacy Standard new-signer cutover -> Universal `v1.3.0`: **UNVERIFIED**
3. Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`): **UNVERIFIED**
4. Fresh Universal install (Android 10 & Android 11+): **UNVERIFIED**
5. Vivo / iQOO runtime on Universal (`VivoIsland` vs `IslandOverlay`): **UNVERIFIED**
6. Samsung / Xiaomi / Pixel runtime on Universal: **UNVERIFIED**
7. Signed release APK, `apksigner` cert check, & `release.yml` Draft Release: **UNVERIFIED**
8. Live auto-updater E2E (`latest.json`, SHA-512, HTTP `200`/`206`, install prompt): **UNVERIFIED**
9. Physical iOS sideload / SideStore install, OAuth pop-up sign-in, `.m4a` lyric timing, & audio/visual QA: **UNVERIFIED**

---

## 17. Remaining Blockers by Gate (A–D)

- **Gate A — Automated Code & CI (`dev` @ `429d694`):** **PASS (Debug CI only)** — no remaining code-test blocker; local `final-qa` run separate.
- **Gate B — PR #4 Promotion & ECC Tools:** **BLOCKED**
  - PR #4 requires 1 approving review (`REVIEW_REQUIRED`, `dismiss_stale_reviews: true`, 0 reviews).
  - ECC Tools comment `8076004272` has 2 failed checks (`PR Config Audit`, `Security Evidence`) and missing `Checks: read and write` app permission.
- **Gate C — Security & Signing Ownership:** **BLOCKED**
  - `P0-1` / `P0-2`: Compromised historical keystore + stale `RELEASE_KEYSTORE_BASE64` + 3 missing signing secrets.
  - `P1-1`: Upstream Last.fm key pair active at `src/server/server.js:7943-7944` (Model A/B decision pending).
  - `P1-3`: Embedded `GENIUS_CLIENT_TOKEN` (`src/server/server.js:3824`, `scripts/probe-genius.js:9`).
  - `P1-4`: Mobile `ytm-auth.js` Base64 `enc: true` fallback + no `__eclipseHardwareVault` + iOS `Directory.Documents` exposure.
  - *(Note: `P1-2` TLS and `P1-5` `release.yml` `workflow_dispatch` are CLOSED.)*
- **Gate D — Signed Production Artifacts & Real-Device QA:** **UNVERIFIED**
  - Zero signed `v1.3.0` APKs, zero unsigned `v1.3.0` IPAs built from `main`, zero Draft Releases, and 9/9 QA scenarios `UNVERIFIED`.

---

## 18. Exact Owner Actions Required

1. **[Gate C — `P0-1` / `P0-2`]** Generate a brand-new Android release keystore offline (never committed), approve clean-break signing cutover, replace `RELEASE_KEYSTORE_BASE64`, and create `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` in GitHub Secrets.
2. **[Gate C — `P1-1`]** Choose Last.fm **Option 1 (strict Model A BYO)** — approve deprecation and remove `src/server/server.js:7943-7944` — or **Option 2 (Model B backend proxy)** — register an Eclipse-owned app and host a server-side signing proxy before removing lines `7943-7944`.
3. **[Gate C — `P1-3`]** Confirm ownership of `GENIUS_CLIENT_TOKEN` (`src/server/server.js:3824`, `scripts/probe-genius.js:9`); rotate if owned or move to opt-in user token / backend proxy and remove duplicate in `scripts/probe-genius.js`.
4. **[Gate C — `P1-4`]** Prioritize native Android Keystore / iOS Keychain vault wiring for `__eclipseHardwareVault`, remove silent `enc: true` Base64 fallback in `src/server/ytm-auth.js`, and move iOS encrypted account files out of Files-visible `Directory.Documents` (and decide timing for `P2-1`/`P2-2` `localStorage` migration).
5. **[Gate B — Workflow & ECC Tools]** Confirm removal of `workflow_dispatch` from `release.yml` (accepting manual macOS iOS builds only run on `main` tag pushes unless a zero-secret workflow is added); decide whether to grant ECC Tools `Checks: read and write` and add CI SARIF/scanner evidence (e.g., `gitleaks`/CodeQL) to satisfy `ECC Tools / Security Evidence`; review and merge this docs refresh branch and then PR #4 (`dev` -> `main`).
6. **[Gate D — Tag, Draft Release & Real-Device QA]** Only after Gates B–C pass, push stable tag `v1.3.0` on `origin/main`, inspect Draft Release assets (`Eclipse.apk`, `Eclipse-v1.3.0.apk`, `latest.json`, unsigned `.ipa`, `sidestore.json`, `release_notes_v1.3.0.md`), verify zero `*vivo*.apk` assets, execute all 9 real-device QA scenarios in `docs/release/universal-apk-migration-v1.3.0.md`, and manually promote from Draft to Latest.
7. **[Optional Hygiene]** Remove cookie stdout log in `scripts/probe-zing.js:98`, deduplicate Zing constants / `test/crypto-shim-hmac.test.js`, add `persist-credentials: false` on `actions/checkout@v4`, and add `retention-days` cap on `ci.yml` `eclipse-android-debug-apks`.

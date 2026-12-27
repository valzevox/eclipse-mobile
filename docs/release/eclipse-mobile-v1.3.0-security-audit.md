# Eclipse Mobile v1.3.0 — Security & Secret Exposure Audit

- **Audit Date (UTC):** 2026-12-25 (post-merge SHA/line references refreshed 2026-12-25T21:18Z)
- **Repository:** `valzevox/eclipse-mobile`
- **Audited Base Commit:** `2656d502cbee9eab15c8dba6454b1c7ceba9e4bb` (`origin/dev`, merged PR #3 `release/v1.3.0-prep`)
- **Audit Branch / Worktree:** `fix/mobile-security-evidence-v1.3.0` (`D:\Eclipse\eclipse-mobile-sec-audit-v1.3.0`)
- **Post-Merge Integration SHA:** `429d6947eb0da025be3be0a36cdaa77dcca57245` (`origin/dev`, after merging PRs #5–#8; tracked files now `514`)
- **PR #4 Diff Range Audited:** `049f48f..2656d50` (`origin/main..origin/dev`, `72,252` added lines; live PR #4 tip is now `429d694`, `415 files changed, +74135/-35419`)
- **Redaction Policy:** Zero secret, password, key, alias, token, cookie, or credential values appear in this report. Findings record `file:line`, identifier/category, length/format metadata, reachability, and classification only.
- **Scanner Availability & Limitations:** `gitleaks`, `trufflehog`, `semgrep`, and `detect-secrets` are **not installed** in this environment. Coverage uses custom redacted Node.js scanners (`git ls-files` over all **511** tracked files: **451** text scanned, **60** binary skipped), a full `049f48f..2656d50` diff scan, targeted `git log --all -G` / `-S` metadata checks, `gh secret list` (names and `updatedAt` timestamps only), manual line-by-line review of `.github/workflows/release.yml`, `.github/workflows/ci.yml`, and `mobile/shims/crypto.js`, and behavioral verification via `node --test` and `mobile/build.mjs`. Because dedicated entropy/history scanners are absent, this report does **not** claim "zero secrets" exist anywhere in the repo or history.

## 1. Audited Git Refs & PR #4 ECC Tools Status

| Ref | Full SHA | Short SHA | Notes |
| --- | --- | --- | --- |
| `origin/dev` (base of this branch) | `2656d502cbee9eab15c8dba6454b1c7ceba9e4bb` | `2656d50` | Merged PR #3 (`release/v1.3.0-prep` @ `5f81608`) |
| `origin/main` | `049f48f36efe330daf7e3197a57a8edd834659e2` | `049f48f` | PR #4 base (`v1.1.0`, `dev-build`, `di-test`) |
| `origin` tag `v1.2.0` | `b87fe681ebe12a9b87128c2aad01df2a0e4b2078` | `b87fe68` | Remote published `v1.2.0` (local lightweight tag `v1.2.0`: `92a1a8d`) |
| Remediation PR #7 (this branch) | `b3e2cd3fa6e764d355d0fad291f9014cd8a1a959` | `b3e2cdf` | Merged `fix/mobile-security-evidence-v1.3.0` (`8321fbb`, `2026-12-25T21:13:19Z`) |
| Integrated `origin/dev` (PR #4 head) | `429d6947eb0da025be3be0a36cdaa77dcca57245` | `429d694` | After PRs #5 (`ea6703a`), #6 (`062ceaf`), #7 (`b3e2cdf`), #8 (`429d694`) |

### PR #4 ECC Tools Audit Snapshot (`429d694`, comment `8076004272`, `2026-12-25T21:15:21Z`)

- **Status:** **NOT green** — 2 passed (`PR Harness Audit`, `Hosted Promotion Readiness`), 2 neutral (`PR Risk Taxonomy`, `Reference Set Readiness`), **2 failed (`action_required`)**:
  1. `ECC Tools / PR Config Audit`: `[high] Environment variable with secret exposed (.github/workflows/release.yml)` (no line number, variable name, or rule ID emitted by scanner).
  2. `ECC Tools / Security Evidence` (`Mode: enforce`): flagged `mobile/shims/crypto.js` (`1 security-sensitive paths changed; 0 security scanner or security-focused validation artifacts changed`).
- **GitHub App Note:** Check publication was denied/unavailable; an app owner must enable `Checks: read and write` and the installation owner must approve the updated permission before check runs can publish directly.
- **Note:** This audit does **not** claim ECC Tools is passing while those checks remain failed or pending re-run after PR merges.

---

## 2. Executive Summary

| Severity | Count | Summary |
| --- | ---: | --- |
| **P0** (blocks production release) | **2** | Compromised legacy Android keystore + historic fallback signing literals in public Git history; incomplete GitHub Actions signing secrets with pre-rotation `RELEASE_KEYSTORE_BASE64` |
| **P1** (must fix / owner gate before public migration) | **3 OPEN / 2 CLOSED** | **OPEN:** `P1-1` upstream Last.fm key/secret (`server.js:7943-7944`; test duplicate removed in PR #8), `P1-3` embedded `GENIUS_CLIENT_TOKEN` (`server.js:3824` + `scripts/probe-genius.js:9`), `P1-4` mobile `ytm-auth.js` Base64 fallback with no hardware vault on iOS Files-visible `/data`. **CLOSED:** `P1-2` Zing MP3 TLS (`PR #6` `062ceaf`), `P1-5` `release.yml` `workflow_dispatch` (`PR #5` `ea6703a`) |
| **P2** (accepted limitations / hardening) | **7** | `eclipse_listenbrainz_token` excluded from backups (PR #2 verified) but in WebView `localStorage`; mobile `__eclipseVault` plaintext `localStorage`; Zing MP3 public web-client constants (`server.js:4426,4487-4488`, `probe-zing.js:17-18`, `test/crypto-shim-hmac.test.js:18,29,30`) + dev probe cookie log; public Discord `CLIENT_ID`; fixed `.rfacc` packaging key; synthetic test fixtures; non-secret `Math.random()` ID fallback + legacy identifiers |
| **FIXED (this branch)** | **1** | Hardened `mobile/shims/crypto.js` (4 fail-closed/correctness fixes) + added `test/crypto-shim-security.test.js` (9 regression tests) |

**Release Security Verdict:** **NO-GO for production signing/release** until **P0-1**, **P0-2**, and the **P1** remediation/owner gates are closed.

---

## 3. ECC Tools / PR Config Audit — `.github/workflows/release.yml` (Read-Only)

Every `${{ secrets.* }}` reference and `env:` block in `.github/workflows/release.yml` and `.github/workflows/ci.yml` at `2656d50` was inspected line by line:

| File & Lines | Step / Scope | Variable / Secret Name | Usage & Exposure Assessment |
| --- | --- | --- | --- |
| `release.yml:19-20, 170-171` | Job `build-apk`, `build-ipa` | `ELECTRON_SKIP_BINARY_DOWNLOAD: '1'` | Non-secret build flag |
| `release.yml:65-66` | Step `Decode Release Keystore` (step-scoped) | `RELEASE_KEYSTORE_BASE64: ${{ secrets.RELEASE_KEYSTORE_BASE64 }}` | Checked via quoted `"$RELEASE_KEYSTORE_BASE64"`, piped via `printf '%s'` to `base64 -d > android/eclipse-release.jks`. Deleted under `if: always()` (`release.yml:164-166`). Not echoed, logged, uploaded, or written to `GITHUB_OUTPUT`/`GITHUB_ENV` |
| `release.yml:79-82` | Step `Build Android Release APK` (step-scoped) | `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, `ECLIPSE_KEY_ALIAS` | Checked via indirect `${!var}` (prints variable *name* only on failure). Passed to `./gradlew assembleRelease --no-daemon` via environment, **not** `-P` CLI args. Not written to artifacts, logs, build metadata, `GITHUB_OUTPUT`, or `GITHUB_ENV` |
| `release.yml:35-39, 102-103, 186-190, 225-226, 235-241, 270-274, 290-294, 334-339` | Validation / packaging / release metadata steps | Event, ref, SHA, tag, `RELEASE_NOTES` | Non-secret metadata; **0** `${{ }}` expressions appear inside any `run:` block |
| `release.yml:9-10, 254-255` | Permissions | Top-level `contents: read`; `publish-release` `contents: write` | Properly scoped |
| `ci.yml` (all lines) | All CI jobs/steps | **0** `${{ secrets.* }}` references | `Verify Release Signing Fails Closed` explicitly `unset`s all 5 signing env vars (`ci.yml:175`). Zero `set -x` or `-P` secrets |

- **Additional checks:** Zero `set -x`, zero `ACTIONS_STEP_DEBUG`, zero `upload-artifact` paths matching `*.jks` (`release.yml:161` uploads `build-artifacts/*.apk` only). Note: `actions/checkout@v4` omits `persist-credentials: false` (minor hardening note).
- **Verdict on ECC Tools `PR Config Audit`:**
  1. **Likely static heuristic false positive on active leak:** Because all 4 secret mappings are step-scoped, quoted, never passed via `-P`, never written to outputs/logs/artifacts, and cleaned up with `if: always()`, **no active secret exfiltration/logging leak** exists in the YAML shell steps. (Exact scanner rule ID cannot be confirmed because ECC Tools omitted line, var name, and rule ID.)
  2. **Confirmed related workflow-scope gap (`P1-5` — CLOSED post-merge by PR #5 `ea6703a`):** On `2656d50`, `build-apk` lacked a tag-push `if:` guard so `workflow_dispatch` on `refs/heads/main` reached `Decode Release Keystore` (`release.yml:64`) and `Build Android Release APK` (`release.yml:78`). PR #5 (`7833378`, merged `ea6703a`) removed `workflow_dispatch` completely from `release.yml` and gated all 3 jobs to tag pushes.

---

## 4. ECC Tools / Security Evidence — `mobile/shims/crypto.js` Audit & Hardening

### Bundle & Call-Site Reachability

- **Bundled in production mobile output:** Verified `mobile/build.mjs:42` aliases `crypto` to `mobile/shims/crypto.js` and `mobile/electron-api.js:3` imports it directly. Running `node mobile/build.mjs` confirmed the hardened shim is compiled into `www/mobile-bridge.js` (`BRIDGE_HAS_CSPRNG_GUARD=True`, `BRIDGE_HAS_ARRAYBUFFER_ISVIEW=True`, `BRIDGE_HAS_GETRANDOMVALUES=True`).
- **Callers in `src/` and `mobile/`:** `src/server/server.js` (PKCE S256, `SERVER_TOKEN`, `timingSafeEqual`, Zing MP3 HMAC-SHA512, Last.fm MD5 `api_sig`, cache keys), `src/server/tools.js` (SHA-256), `src/server/sp-web-client.js` (HMAC-SHA1), `src/server/ytm-auth.js` (CSPRNG + SAPISIDHASH; lacks `createCipheriv` on mobile — see **P1-4**), `mobile/electron-api.js` (`_sha1` local file ID).
- **Algorithms & legacy compat:** `sha256` and `sha512` back PKCE and HMAC-SHA512. `sha1` (cache keys / YouTube SAPISIDHASH) and `md5` (Last.fm `api_sig`) are retained strictly for legacy external protocol compatibility and non-security identifiers — never for passwords, keys, or secrets. Zero hardcoded keys or secrets exist in `mobile/shims/crypto.js`.

### Threat Model & Real Weaknesses Found and Fixed

| # | Weakness Found (`2656d50`) | Risk / Impact | Fix Applied (`fix/mobile-security-evidence-v1.3.0`) |
| --- | --- | --- | --- |
| 1 | `timingSafeEqual(a, b)` indexed `.length` / `a[i] ^ b[i]` without checking `ArrayBuffer.isView` | **Critical fail-open bug:** in JS, `'abc' ^ 'xyz'` coerces non-digits to `0`, so `timingSafeEqual('secretA', 'secretB')` returned `true`; multi-byte TypedArrays compared by element count instead of `byteLength` | Added `toByteView()` requiring `ArrayBuffer.isView(v)` (else `TypeError`), comparing exact raw `byteLength` (`RangeError` on mismatch) and bytes in constant time |
| 2 | `randomBytes(n)` called `crypto.getRandomValues(new Uint8Array(n))` with no size validation, explicit CSPRNG guard, or chunking | `NaN`/`undefined`/`null`/`'abc'` silently returned `0` random bytes; floats truncated silently; requests `> 65536` bytes hit WebCrypto `QuotaExceededError` | Enforced `Number.isInteger(n) && n >= 0` (`RangeError`), explicit `getRandomValues` availability check (`globalThis.crypto` with lexical `crypto` fallback for VM sandboxes; zero `Math.random()` fallback; throws `CSPRNG unavailable`), and 65,536-byte chunked fills |
| 3 | `HASHES` was a plain object indexed by `String(alg).toLowerCase()` | Prototype keys (`constructor`, `toString`, `__proto__`, `valueOf`, `hasOwnProperty`) bypassed the missing-algorithm guard | Converted `HASHES` to `Object.create(null)`, enforced `typeof alg === 'string'`, and checked `Object.prototype.hasOwnProperty.call` |
| 4 | `toBytes` / `update` / `digest` / `bytesOut.toString` lacked encoding, type, view-slice, copy-isolation, and lifecycle checks | Unsupported input encodings (e.g., `'hex'`, `'base64'`) were silently hashed as UTF-8; unsupported output encodings silently returned Base64; `null`/`undefined` hashed as empty bytes; `Uint16Array` truncated mod 256; post-`update()` buffer mutation altered digests; post-`digest()` reuse remained allowed | Strict `utf8`/`utf-8` input encoding check; strict `hex`/`base64`/`base64url` output encoding check; `TypeError` for non-string/non-buffer inputs; raw-byte `.slice()` copy for `ArrayBufferView`/`ArrayBuffer`; post-`digest()` finalization guard (`Digest already called`) plus best-effort `.fill(0)` cleanup on transient key/pad buffers |

- **Regression Test Evidence:** Added [`test/crypto-shim-security.test.js`](../../test/crypto-shim-security.test.js) (9 tests) verifying `node:crypto` reference vectors, `Buffer` subarrays/`DataView`/`Uint16Array`/`ArrayBuffer`, copy isolation, strict CSPRNG usage (`Math.random` patched to throw), fail-closed behavior when CSPRNG is absent or size is invalid, `> 65536`-byte chunking, `timingSafeEqual` string/array rejection, prototype-key rejection, unsupported encoding/input/reuse rejection, and static hygiene assertions (zero `Math.random`, zero hardcoded credential patterns).

---

## 5. P0 Findings — Block Production Release

### P0-1: Legacy Android Release Keystore & Historic Signing Fallbacks Compromised in Public History

- **Current Tree Status (`429d694`):** **ABSENT** from `git ls-files`. `.gitignore` ignores `*.jks`, `*.keystore`, `*.p12`, `*.pfx`, `*.key`, and `*.pem`. `android/app/build.gradle:47-111` enforces fail-closed release signing via environment variables with zero literal fallbacks.
- **Historical Exposure (Public Reachable History):**
  - Identical Git blob `8bbe1fe17cff98e884009a1fd33f037bc1bc036a` (`android/eclipse-release.jks`, `2,730` bytes) was committed twice and removed twice: `a1f3a88` (2026-11-02), `e8026dd` (2026-11-20), `8ead890` (2026-11-30), `4ae8053` (2026-11-30). Confirmed reachable on `origin/main` and `origin/dev` (and remediation branches branched from `2656d50`).
  - Historic Groovy Elvis-operator signing fallbacks existed in `android/app/build.gradle` (history commits `a1f3a88`, `7275b21`, `d2d73e9`, `c36b386`; removed in `cedb509`).
  - Historic hardcoded `ECLIPSE_KEYSTORE_PASSWORD` / `ECLIPSE_KEY_PASSWORD` / `ECLIPSE_KEY_ALIAS` exports existed in `.github/workflows/release.yml` (history commits `7275b21`, `cedb509`; removed in `cedb509`).
- **Required Remediation:** Offline generation of a new release keystore (never committed), clean-break signing cutover, zero reuse of legacy cert/passwords/alias. Do **not** rewrite public Git history without explicit owner approval.

### P0-2: GitHub Actions Signing Secrets Missing / Pre-Rotation

- **Live Source:** `gh secret list -R valzevox/eclipse-mobile --json name,updatedAt` (names and timestamps only; zero values inspected):

| Secret Name | Present | Last Updated (UTC) | Assessment |
| --- | --- | --- | --- |
| `RELEASE_KEYSTORE_BASE64` | **Yes** | `2026-11-29T19:26:08Z` | Predates offline keystore rotation; treat as stale/legacy until replaced |
| `ECLIPSE_KEYSTORE_PASSWORD` | **No** | — | Missing; blocks signed release |
| `ECLIPSE_KEY_PASSWORD` | **No** | — | Missing; blocks signed release |
| `ECLIPSE_KEY_ALIAS` | **No** | — | Missing; blocks signed release |

---

## 6. P1 Findings — Must Resolve / Gate Before Public Migration

### P1-1: Upstream-Published Last.fm Application Key & Secret (**OPEN** — Test Duplicate Removed in PR #8)

- **Locations:** `src/server/server.js:7943` (`LASTFM_API_KEY`, 32-char hex, redacted) and `src/server/server.js:7944` (`LASTFM_API_SECRET`, 32-char hex, redacted) — shifted from `7907-7908` after PR #8 (`c13c80b`, merged `429d694`). The duplicate literal in `test/lastfm.test.js:154` was removed in PR #8.
- **Status:** **OPEN / UNRESOLVED** — PR #8 added `resolveLastfmDefaultPair()` override/disable hooks, `503` / `not_configured` guards, localized setup guidance, and `docs/release/lastfm-credential-ownership-v1.3.0.md`. Per-user session keys (`sk`) and optional custom key pairs are stored separately via `lastfmVault()` (`server.js:7975+`). Moving a shared secret into `.env` / GitHub Secrets / client bundle does **not** make it confidential. Owner decision required (Model A BYO vs Model B backend signing proxy).

### P1-2: Disabled TLS Certificate Verification (`rejectUnauthorized: false`) — **CLOSED via PR #6 (`062ceaf`)**

- **Historical Locations (`2656d50`):** `src/server/server.js:4455` (`ac.mp3.zing.vn`) and `src/server/server.js:4497` (`zingmp3.vn`, sends provider `Cookie` header). Total production occurrences across tracked source at `429d694`: **`0`**.
- **Status:** **CLOSED** — PR #6 (`ad75f39`, merged `062ceaf`) removed both `rejectUnauthorized: false` options, refused `3xx` redirects, omitted empty `Cookie` headers, enforced `https:` + timeout on `data.file`, and added `test/zingmp3-tls-security.test.js` (`6` tests). Live check: `zingmp3.vn:443` passes TLS 1.3; `ac.mp3.zing.vn:443` fails closed with `ERR_TLS_CERT_ALTNAME_INVALID`.

### P1-3 (NEW): Embedded `GENIUS_CLIENT_TOKEN` Duplicated in Server & Dev Script

- **Locations:** `src/server/server.js:3824` (`GENIUS_CLIENT_TOKEN`, 64-char URL-safe literal, redacted; sent as `Authorization: Bearer` to `https://api.genius.com/search` at line `3931`; shifted from `3821`/`3928` after PRs #6–#8) and identically duplicated in `scripts/probe-genius.js:9` (`TOKEN`, 64-char, redacted; sends `Authorization: Bearer` to `api.genius.com`).
- **History:** Introduced in `051c0a8` (2026-11-03) and carried into `d849747` (2026-12-12). Zero `process.env` fallback exists.
- **Impact:** Bearer client token embedded in an open-source client bundle cannot remain confidential; subject to third-party revocation, quota exhaustion, or abuse against the registering account.
- **Required Remediation:** Confirm token ownership; rotate if owned, or replace with opt-in user-supplied token / Eclipse backend proxy before public migration. Remove the duplicate literal from `scripts/probe-genius.js`.

### P1-4 (NEW): Mobile `ytm-auth.js` Plaintext Base64 Fallback Without Hardware Vault

> **Update 2026-12-27 — fixed in code, open until checked on physical phones.** Phones encrypt all account files (`ytm-`, `sc-`, `sp-accounts.enc`) with AES-256-GCM. The key comes from the Android Keystore (`SessionVault.java`) or the iPhone Keychain (`SessionKey` in `AppDelegate.swift`) through `mobile/session-vault.js`. The Base64 fallback is gone: without a key nothing is saved. Files from before are read once and saved again encrypted. The files stay in the folder the Files app shows on iPhone, now unreadable without the key. The findings below describe the state before.

- **Locations:** `src/server/ytm-auth.js:26, 144-146, 159-161`, `mobile/shims/crypto.js` (no `createCipheriv`/`createDecipheriv`), `mobile/shims/fs.js:7-10`, `mobile/shims/store.js:10-11`, `src/server/server.js:5980, 5990`.
- **Findings:**
  1. Zero provider registers `globalThis.__eclipseHardwareVault` (or legacy `__murielVault` at `ytm-auth.js:26`) anywhere in `mobile/`, `android/`, or `ios/` — contradicting the comment at `src/server/server.js:5980` (`hardware vault on phones`).
  2. Because `mobile/shims/crypto.js` does not implement `createCipheriv`, `YtmAuthManager._encryptData()` (`ytm-auth.js:144-146`) silently falls back to `{ enc: true, v: 2, type: 'base64', data: ... }` (unencrypted Base64 mislabeled `enc: true`).
  3. On **Android**, `/data` maps to `Directory.Data` (app-private, not hardware-encrypted). On **iOS**, `/data` maps to `Directory.Documents` (`mobile/shims/store.js:10-11`), which is **visible in the Files app and included in backups** — affecting `ytm-accounts.enc` (and `.ytm-master-key.bin`), and any store sharing that path (`sc-accounts.enc`).
- **Required Remediation:** Implement native Android Keystore / iOS Keychain hardware vault wiring for `__eclipseHardwareVault`, store mobile encrypted credentials outside iOS `Directory.Documents` (Files-visible folder), remove the silent `enc: true` Base64 fallback (or fail closed when encryption is unavailable), and remove the legacy `__murielVault` reference.

### P1-5: `workflow_dispatch` Reaches Signing Steps in `.github/workflows/release.yml` — **CLOSED via PR #5 (`ea6703a`)**

- **Historical Location (`2656d50`):** `.github/workflows/release.yml:64-99` (`build-apk` lacked a tag-push `if:` guard).
- **Status:** **CLOSED** — PR #5 (`7833378`, merged `ea6703a`) removed `workflow_dispatch` completely from `.github/workflows/release.yml`, gated all 3 jobs to tag pushes, added pre-build gates (`REQUIRE_RELEASE_NOTES: 'true'`), `umask 077`, and `Inspect Release APK Metadata`.

---

## 7. P2 Findings — Accepted Limitations & Future Hardening

| ID | Location | Classification & Notes |
| --- | --- | --- |
| **P2-1** | `src/renderer/features/backup-core.js:144,219,233`, `profiles-core.js:16-33`, `mobile/listenbrainz.js:4,26,29` | `eclipse_listenbrainz_token` is excluded from backups and legacy mapped `riff_listenbrainz_token` is stripped into `skipped` (PR #2 verified on `2656d50`). Still stored in profile-local WebView `localStorage` rather than hardware-backed storage |
| **P2-2** | `mobile/bridge.js:116-124` (`__eclipseVault`) | Stores `eclipse_secret_*` (Last.fm session keys / optional custom API pair) as plaintext JSON in WebView `localStorage`. Device-scoped (`profiles-core.js:32`), excluded from backups (`backup-core.js:141`), and outside Files-visible `/data`, but lacks OS Keystore/Keychain encryption |
| **P2-3** | `src/server/server.js:4433, 4435, 4507-4508`, `scripts/probe-zing.js:17-18, 98`, `test/crypto-shim-hmac.test.js:18, 29, 30` | Public Zing MP3 web-client signing constants (shifted from `4426, 4487-4488` after PR #6; SHA-256 verified identical across `server.js`/`probe-zing.js`; distinct from Last.fm constants). Dev-only `scripts/probe-zing.js:98` logs cookie text via `console.log` without truncation/redaction |
| **P2-4** | `src/main/discord.js:8` | Public Discord Application `CLIENT_ID` (19 digits, no `CLIENT_SECRET` in repo). Accepted |
| **P2-5** | `src/renderer/features/backup-core.js:286` | Fixed public packaging key (`SHA-256('eclipse-account-key-v1')`) for legacy `.rfacc` AES-256-GCM format compatibility — documented as packaging, not confidentiality |
| **P2-6** | `test/account-store.test.js:54`, `test/backup-core.test.js:256`, `test/facebook-import.test.js:47`, `test/lastfm.test.js` (synthetic env fixtures post-PR #8), `test/profiles-core.test.js:228`, `test/sc-account.test.js:5,98,125`, `test/smoke.test.js:114`, `test/soundcloud-fallback.test.js:106`, `test/soundcloud-hls.test.js:52`, `test/spotify-auth.test.js:75`, `test/ytm-auth.test.js:134,136,148` | Synthetic non-live test fixtures (`test/lastfm.test.js:154` duplicate literal removed in PR #8 `429d694`; `test/crypto-shim-hmac.test.js:18,29,30` → **P2-3**) |
| **P2-7** | `src/renderer/features/profiles-core.js:105-106`, `src/server/ytm-auth.js:26`, `android/app/` | `profiles-core.js` `randomId()` falls back to `Math.random()` for non-secret profile ID namespaces; `src/renderer/features/sync.js:31,306` uses `crypto.getRandomValues` with no fallback (minor modulo bias note on pairing code alphabet). Legacy `muriel` identifiers remain in `ytm-auth.js:26` and Android package/action names |

---

## 8. Redacted Whole-Repo & Diff Scan Summary (`2656d50` and `049f48f..2656d50`)

- **Tracked files (`git ls-files`):** `511` total (`451` text scanned, `60` binary skipped).
- **PR #4 diff (`049f48f..2656d50`):** `72,252` added lines scanned.
- **Note:** `src/server/sc-account.js:210` and `vendor/monaco/.../css.js:10` were inspected and confirmed non-secret false positives (comment text and CSS tokenizer keyword, respectively). `docs/` and `release_notes_v1.3.0.md` hits on `rejectUnauthorized: false` are prose references to P1-2.

| Pattern Class | Tracked Prod Hits (Excl. Prose/FP) | History Matches (`git log --all`) | Classification |
| --- | ---: | ---: | --- |
| Private keys (`BEGIN .* PRIVATE KEY`, SSH keys) | 0 | 0 | Clean within regex scope |
| Keystore / cert / `.env` / `.enc` / `.sqlite` / `.db` / `.log` filenames | 0 | 4 commits (`android/eclipse-release.jks`) | **P0-1** |
| Build artifacts (`www/`, `dist/`, `*.apk`, `*.ipa`, `*.aab`) | 0 | — | Clean (`www/` gitignored) |
| Service-account JSON, PATs (`gh*`, `github_pat_`, `glpat-`), AWS (`AKIA`/`ASIA`), Google (`AIza`/`GOCSPX-`), Slack (`xox*`), Stripe, OpenAI `sk-` | 0 | 0 | Clean within regex scope |
| JWT literals, hardcoded `Authorization: Bearer`/`Basic` literal, URL creds, Firebase `auth=` | 0 | — | Clean within regex scope |
| Discord / Slack webhook URLs | 0 | 2 commits (`3d265e1` `src/services/scrobbler.ts:16`, `d30b472`); `hasNumericIdAndToken: false` | No live webhook token detected |
| `rejectUnauthorized: false` / `NODE_TLS_REJECT_UNAUTHORIZED=0` | 0 at `429d694` (2 at `2656d50`: `server.js:4455, 4497`) | — | **P1-2** (CLOSED in PR #6 `062ceaf`) |
| Hardcoded `API_KEY` / `API_SECRET` / `SECRET_KEY` / `CLIENT_TOKEN` / `CLIENT_ID` | 11 (`server.js:3824,4433,4435,4507,4508,7943,7944`, `probe-genius.js:9`, `probe-zing.js:17,18`, `discord.js:8`) | `LASTFM_API_SECRET`: 2 (`d30b472`, `a57ce5f`); `GENIUS_CLIENT_TOKEN`: 2 (`051c0a8`, `d849747`) | **P1-1**, **P1-3**, **P2-3**, **P2-4** |
| Historic Gradle / workflow signing literal fallbacks | 0 | `build.gradle`: 5 (`a1f3a88`..`cedb509`); `release.yml`: 2 (`7275b21`, `cedb509`) | **P0-1** (removed in `cedb509`) |
| Sensitive `console.*` / `eclipseLog` logging | 1 (`scripts/probe-zing.js:98`, dev CLI) | — | **P2-3** |

---

## 9. Owner Gates & Action Items

1. **[Owner — P0-1/P0-2]** Generate a new Android release keystore offline, approve clean-break signing cutover, rotate `RELEASE_KEYSTORE_BASE64`, and set `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` in GitHub Secrets.
2. **[Owner — P1-1]** Decide Last.fm credential model (Option 1 strict Model A BYO vs Option 2 Model B backend proxy) before removing `src/server/server.js:7943-7944` (`test/lastfm.test.js:154` duplicate already removed in PR #8 `429d694`).
3. **[CLOSED — P1-2]** PR #6 (`062ceaf`) removed both `rejectUnauthorized: false` calls and added redirect refusal + ephemeral ECDSA TLS tests.
4. **[Owner — P1-3]** Verify ownership of `GENIUS_CLIENT_TOKEN` (`src/server/server.js:3824`, `scripts/probe-genius.js:9`); rotate/replace with opt-in user token or backend proxy.
5. **[Pre-migration / Hardening — P1-4, P2-1, P2-2]** Wire native Android Keystore / iOS Keychain for `__eclipseHardwareVault`, move iOS account files out of Files-visible `Directory.Documents`, and remove the silent `enc: true` Base64 fallback in `src/server/ytm-auth.js`.
6. **[CLOSED — P1-5]** PR #5 (`ea6703a`) removed `workflow_dispatch` from `.github/workflows/release.yml` and gated all 3 jobs to tag pushes.
7. **[GitHub App Owner]** Enable `Checks: read and write` for ECC Tools if direct check publishing is desired, and re-run ECC Tools after remediation PRs merge.
8. **[Hygiene — P2-3]** Remove cookie output from `scripts/probe-zing.js:98` and deduplicate Zing MP3 constants / remove `test/crypto-shim-hmac.test.js` literal duplication if desired.

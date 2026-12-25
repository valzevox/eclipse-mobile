# Eclipse Mobile v1.3.0 — Security & Secret Exposure Audit

- **Audit Date (UTC):** 2026-12-25
- **Repository:** `valzevox/eclipse-mobile` (local worktree: `D:\Eclipse\eclipse-mobile-release-v1.3.0-prep`)
- **Mode:** Strictly read-only audit (no application, workflow, test code, or Git history modified)
- **Redaction Policy:** Zero secret, password, key, alias, token, or credential values appear in this report. Findings record `file:line`, secret type, metadata, reachability, and classification only.
- **Tooling Note:** Neither `gitleaks` nor `trufflehog` is installed in this environment. Scanning used custom redacted Node.js scanners covering all **510** tracked files (`git ls-files`), a secondary authorization/URL/cookie rule pass, redacted `git log --all -G` history checks, targeted metadata-only line inspections, `gh secret list` (names and `updatedAt` timestamps only), and behavioral verification via `node -e` and `node --test`.

## 1. Audited Git Refs

| Ref | Full SHA | Short SHA | Notes |
| --- | --- | --- | --- |
| `release/v1.3.0-prep` (`HEAD`) | `a6cbd454c00ca48598eae5d9a2efdce9743590da` | `a6cbd45` | Integration branch containing merged PR #1 (`4667ce6`) and PR #2 (`a28888e`) |
| `origin/dev` | `a28888e0dd18d6525cdf11efc002c0155d87d50e` | `a28888e` | Merged PR #2 (`fix/backup-credential-safety-v1.3.0`) |
| `origin/main` | `049f48f36efe330daf7e3197a57a8edd834659e2` | `049f48f` | Tagged `v1.1.0`, `dev-build`, `di-test` |
| Local `main` / tag `v1.2.0` | `92a1a8d5b1b382df4bc684f214973993feb2b231` | `92a1a8d` | Ancestor of `a6cbd45` |
| Merged PR #1 | `4667ce6e63df6f29f4aefd90cda9c73f21e251d2` | `4667ce6` | `fix/mobile-release-readiness-v1.3.0` |

## 2. Executive Summary

| Severity | Count | Summary |
| --- | ---: | --- |
| **P0** (blocks production release) | **2** | Compromised legacy Android keystore + historic fallback signing literals in public Git history; incomplete GitHub Actions signing secrets with pre-rotation `RELEASE_KEYSTORE_BASE64` |
| **P1** (must fix before public migration) | **2** | Upstream-published Last.fm application key/secret embedded in `src/server/server.js`; outbound TLS verification disabled (`rejectUnauthorized: false`) in two lyrics requests |
| **P2** (accepted limitation / future hardening) | **6** | `eclipse_listenbrainz_token` excluded from backups (PR #2 verified) but still in WebView `localStorage`; mobile `__eclipseVault` plaintext `localStorage`; public Zing MP3 web-client constants + dev probe cookie log; public Discord Application ID; fixed `.rfacc` packaging key; synthetic test fixtures |

**Release Security Verdict:** **NO-GO for production signing/release** until **P0-1** and **P0-2** are resolved via owner-approved offline keystore generation and full GitHub Actions secret rotation. PR #2 backup credential safety fixes are **verified present and passing** on `release/v1.3.0-prep` (`a6cbd45`).

---

## 3. P0 Findings — Block Production Release

### P0-1: Legacy Android Release Keystore & Historic Signing Fallbacks Compromised in Public History

- **Type:** Exposed binary release signing keystore (`.jks`) + historic hardcoded Gradle signing fallback literals
- **Current Tree Status (`a6cbd45`):** **ABSENT** from `git ls-files`. `.gitignore` lines 49–54 ignore `*.jks`, `*.keystore`, `*.p12`, `*.pfx`, `*.key`, and `*.pem`. Current `android/app/build.gradle` lines 47–87 enforce fail-closed signing via environment variables (`ECLIPSE_KEYSTORE`, `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_ALIAS`, `ECLIPSE_KEY_PASSWORD`) with **zero** literal fallbacks.
- **Historical Exposure (Public Reachable Blobs):**
  - Identical Git blob SHA `8bbe1fe17cff98e884009a1fd33f037bc1bc036a` (`android/eclipse-release.jks`, `2,730` bytes) was committed twice and removed twice:
    1. Added: `a1f3a88` (2026-11-02)
    2. Untracked: `e8026dd` (2026-11-20)
    3. Re-added: `8ead890` (2026-11-30)
    4. Untracked: `4ae8053` (2026-11-30)
  - Reachability of `a1f3a88`: `origin/main`, `origin/dev`, `origin/release/v1.3.0-prep`, `main`, `release/v1.3.0-prep`, `fix/mobile-release-readiness-v1.3.0`, `fix/backup-credential-safety-v1.3.0`, tags `dev-build`, `di-test`, `v1.0.12`–`v1.0.51`, `v1.1.0`, `v1.2.0`.
  - Reachability of `8ead890`: `origin/dev`, `origin/release/v1.3.0-prep`, `origin/fix/mobile-release-readiness-v1.3.0`, `main`, `release/v1.3.0-prep`, `fix/mobile-release-readiness-v1.3.0`, `fix/backup-credential-safety-v1.3.0`, tag `v1.2.0`.
- **Historic Fallback Credentials:** In `android/app/build.gradle` lines 27–29 (confirmed present across `a1f3a88`, `e8026dd`, `8ead890`, `049f48f` / `origin/main`, and `92a1a8d` / `v1.2.0`), hardcoded Groovy fallback literals existed for `storePassword`, `keyPassword`, and `keyAlias` (values **redacted**). These literals were removed in `cedb509` (PR #1) and are absent on `a6cbd45`.
- **Impact:** Anyone with read access to the public repository history can retrieve the legacy `.jks` blob and its historic fallback credentials to sign spoofed APKs with the legacy identity.
- **Required Remediation:**
  1. Generate a **new release keystore offline** (never committed to Git) under owner approval.
  2. Treat the legacy key (`8bbe1fe1...`) as permanently compromised; do **not** reuse its certificate, passwords, or alias.
  3. Execute the documented clean-break signing key cutover in `v1.3.0` migration notes.
  4. Do **not** rewrite public Git history without an explicit owner decision (rewriting breaks existing tags/mirrors and still cannot un-expose already-cloned keys).

### P0-2: GitHub Actions Signing Secrets Missing / Pre-Rotation

- **Source:** `gh secret list -R valzevox/eclipse-mobile --json name,updatedAt` (names and timestamps only; no secret values inspected or retrieved)

| Secret Name | Present | Last Updated (UTC) | Assessment |
| --- | --- | --- | --- |
| `RELEASE_KEYSTORE_BASE64` | **Yes (`true`)** | `2026-11-29T19:26:08Z` | Predates new offline keystore rotation; aligned with historic `8ead890` / `4ae8053` window (2026-11-30 +07:00). Treat as stale/legacy until replaced |
| `ECLIPSE_KEYSTORE_PASSWORD` | **No (`false`)** | — | Missing; blocks release build |
| `ECLIPSE_KEY_PASSWORD` | **No (`false`)** | — | Missing; blocks release build |
| `ECLIPSE_KEY_ALIAS` | **No (`false`)** | — | Missing; blocks release build |

- **Workflow Verification:** `.github/workflows/release.yml` lines 64–98 decode `RELEASE_KEYSTORE_BASE64` and fail closed if any of the 4 secrets or decoded keystore file is missing/empty. Cleanup step `rm -f android/eclipse-release.jks` executes under `if: always()` (lines 164–166).
- **Required Remediation:** After offline key generation (P0-1), replace `RELEASE_KEYSTORE_BASE64` and set `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` in repository/environment secrets before running any signed release workflow.

---

## 4. P1 Findings — Must Fix Before Public Migration

### P1-1: Upstream-Published Last.fm Application Key & Secret in `src/server/server.js`

- **Locations:** `src/server/server.js:7907` (`LASTFM_API_KEY`, 32-char hex literal, redacted) and `src/server/server.js:7908` (`LASTFM_API_SECRET`, 32-char hex literal, redacted). Referenced at lines `1020`, `7983`, `7984`, and `8080`.
- **Origin & Scope:** SHA-256 equality check confirms the exact same values have existed since `d30b472` (2026-11-02, originally in `server.js`, relocated to `src/server/server.js` in `a57ce5f` on 2026-12-21).
- **Application Credentials vs Per-User Tokens:** Code comments at `src/server/server.js:7905-7906` explicitly identify this pair as **upstream-published application credentials** (not per-user session tokens or passwords). Per-user session keys (`sk`) and optional custom user-entered API pairs are stored separately via `lastfmVault()` (`src/server/server.js:7916-7933`, desktop `lastfm-auth.enc` with `safeStorage` and `0o600` atomic write). Direct sign-in passwords are sent once to Last.fm and never persisted or logged.
- **Why P1 (Not P2):**
  1. Eclipse does not own or control the upstream Last.fm API application registration; upstream revocation, quota exhaustion, or abuse can break scrobbling for all Eclipse users without notice.
  2. Shipping a shared `api_secret` inside an open-source client bundle means simple rotation alone cannot keep a client-embedded secret confidential.
- **Required Remediation:** Register an Eclipse-owned Last.fm API application before public migration (or proxy `api_sig` signing through an Eclipse-controlled backend if secret confidentiality is required). Preserve the existing user-supplied custom key pair dialog override.

### P1-2: Disabled TLS Certificate Verification (`rejectUnauthorized: false`)

- **Locations:**
  - `src/server/server.js:4455` (HTTPS search request to `ac.mp3.zing.vn`)
  - `src/server/server.js:4497` (HTTPS lyrics request to `zingmp3.vn`, includes provider `Cookie` header)
- **Count Across Tracked Source:** `2` occurrences total in production JS/TS/Java/Swift files.
- **Impact:** Outbound HTTPS connections skip certificate chain and hostname verification, allowing network-level MITM interception or response injection.
- **Required Remediation:** Remove `rejectUnauthorized: false` at both lines and verify connectivity against standard system trust roots before public migration (if an upstream certificate chain issue exists, address it with explicit pinned/bundled public chain handling rather than disabling verification globally).

---

## 5. P2 Findings — Accepted Limitations & Future Hardening

### P2-1: `eclipse_listenbrainz_token` Excluded From Backups (PR #2 Verified), Retained in Profile-Local WebView `localStorage`

- **Code Verification (`a28888e` merged into `a6cbd45`):**
  - `src/renderer/features/backup-core.js:144` — `NEVER` includes `/^eclipse_listenbrainz_token$/` (alongside `/^eclipse_secret_/`, `/^eclipse_sync_/`, `/^eclipse_lastfm_(?!enabled$)/`, and device-bound installation keys).
  - `src/renderer/features/backup-core.js:219,233` — `fromRiff()` rewrites legacy `riff_` keys to `eclipse_`, so `riff_listenbrainz_token` maps to `eclipse_listenbrainz_token`, fails `backupKeyAllowed()`, and is pushed into `skipped` rather than restored.
  - `src/renderer/features/profiles-core.js:16-33` — `DEVICE` and `DEVICE_PREFIXES` do **not** include `eclipse_listenbrainz_token`; `isDevice('eclipse_listenbrainz_token')` is `false`, keeping tokens isolated per profile (`default` plain key; secondary profiles under `eclipse_p:<id>:eclipse_listenbrainz_token`).
  - Note: On `049f48f` (`origin/main`, `v1.1.0`), `mobile/listenbrainz.js` did not exist yet; on `92a1a8d` (`v1.2.0`), `eclipse_listenbrainz_token` was **not** excluded; on `a28888e` and `a6cbd45`, exclusion **is** active.
- **Runtime Behavioral Check (`node -e`, read-only):**
  - `backupKeyAllowed('eclipse_listenbrainz_token', profiles.isDevice)` = `false`
  - `keepOnRestore('eclipse_listenbrainz_token', profiles.isDevice)` = `true`
  - `profiles.isDevice('eclipse_listenbrainz_token')` = `false`, `profiles.DEVICE.has(...)` = `false`
  - Profile view isolation verified (`defaultSees: true`, `secondSeesNull: true`, `secondStoresNamespaced: true`)
  - `makeBackup()`: excludes `eclipse_listenbrainz_token`, `eclipse_lastfm_session`, `eclipse_sync_group`; preserves `eclipse_lastfm_enabled`, `eclipse_theme`, `devsize_playlists`
  - `readBackup()` (Eclipse v1): excludes token (`entryHasToken: false`, `skippedHasToken: true`); preserves `eclipse_theme` and `playlists` (`1`)
  - `readBackup()` (legacy `source: 'riff'` with `riff_listenbrainz_token`): strips both `eclipse_listenbrainz_token` and `riff_listenbrainz_token` (`skippedHasMappedToken: true`); preserves mapped theme (`eclipse_theme: 'neon'`) and `playlists` (`1`)
- **Automated Test Check:** `node --test test/backup-core.test.js test/profiles-core.test.js` → **22 pass, 0 fail, 0 skipped, exit code `0`**.
- **Residual Limitation (P2):** `mobile/listenbrainz.js:4,26,29` stores the token in profile-local WebView `localStorage`, not hardware-backed secure storage. Recommend future migration to Android Keystore / EncryptedSharedPreferences and iOS Keychain.

### P2-2: Mobile `__eclipseVault` Stores `eclipse_secret_*` in Plaintext WebView `localStorage`

- **Location:** `mobile/bridge.js:116-124` (`globalThis.__eclipseVault`)
- **Details:** On mobile, Last.fm session keys (`sk`) and optional custom API pairs saved by `server.js` are serialized as plaintext JSON into `localStorage` under `eclipse_secret_<name>`. Keys are device-scoped (`profiles-core.js:32`), excluded from backups (`backup-core.js:141`), and kept outside external `/data` storage exposed by the Files app, but lack OS hardware-backed encryption (unlike desktop `lastfm-auth.enc` using `safeStorage` at `0o600`).
- **Hardening Path:** Back `__eclipseVault` with native Android Keystore / iOS Keychain storage alongside P2-1.

### P2-3: Public Web-Client Request-Signing Constants (Zing MP3 Lyrics) & Dev Probe Cookie Print

- **Locations:**
  - `src/server/server.js:4487-4488` (`SECRET_KEY`, `API_KEY`, 32-char hex literals, redacted)
  - `scripts/probe-zing.js:17-18` (identical 32-char hex literals confirmed via SHA-256 equality check; distinct from `LASTFM_API_KEY`)
  - `scripts/probe-zing.js:98` (logs retrieved provider cookie snippet to stdout; dev-only CLI script, not loaded by the app or `npm test`)
- **Classification:** Public web-client API parameters embedded for HMAC-SHA512 request signing rather than account credentials or private keys. Deduplicate or externalize if needed, and avoid printing raw cookies in `scripts/probe-zing.js:98`.

### P2-4: Public Discord Application ID

- **Location:** `src/main/discord.js:8` (`CLIENT_ID`, 19-digit numeric identifier, redacted; introduced `6374160`, 2026-11-07)
- **Classification:** Public client identifier for desktop Discord Rich Presence RPC. No `CLIENT_SECRET` exists in the repository. Accepted.

### P2-5: Fixed Public Key in Legacy `.rfacc` Account File Parser

- **Location:** `src/renderer/features/backup-core.js:286` (`SHA-256('eclipse-account-key-v1')` for AES-256-GCM decryption of legacy `.rfacc` files)
- **Classification:** Explicitly documented (`backup-core.js:260-261`) as a fixed packaging key for format compatibility, not confidentiality protection. User-facing docs must not represent `.rfacc` files as strong secret encryption.

### P2-6: Synthetic Credential-Shaped Test Fixtures

All **7** matches inside `test/` were confirmed via metadata-only checks (length, prefix, mock pattern, and surrounding test assertion context) to be synthetic non-live fixtures:
- `test/backup-core.test.js:256` (`riff_listenbrainz_token`, synthetic)
- `test/profiles-core.test.js:228` (`eclipse_listenbrainz_token`, synthetic)
- `test/smoke.test.js:114` (synthetic `access_token` mock)
- `test/soundcloud-fallback.test.js:106` (32-char simple mock `client_id`)
- `test/soundcloud-hls.test.js:52` (32-char simple mock `client_id`)
- `test/spotify-auth.test.js:75` (3-char mock `access_token`/`refresh_token`)
- `test/facebook-import.test.js:47` (URL-safety test fixture)

---

## 6. Broad Secret Scan Coverage

### Tracked Files (`git ls-files`, 510 files)

| Pattern Class | Production Hits (Excl. Known Above) | Test/Doc Hits |
| --- | ---: | ---: |
| Private keys (`BEGIN .* PRIVATE KEY`, SSH keys) | 0 | 0 |
| Keystore / cert / key / provisioning filenames (`.jks`, `.keystore`, `.p12`, `.pfx`, `.pem`, `.key`, `.p8`, `.mobileprovision`) | 0 | 0 |
| Service-account JSON / `google-services.json` / `GoogleService-Info.plist` / `.env` / `.enc` / `.sqlite` / `.db` / `.log` | 0 | 0 |
| GitHub PATs (`gh[pousr]_`, `github_pat_`) | 0 | 0 |
| AWS keys (`AKIA`, `ASIA`), Google API keys (`AIza`), Slack tokens (`xox*`), Stripe keys, OpenAI keys | 0 | 0 |
| JWT literals (`eyJ...`) | 0 | 0 |
| Discord / Slack webhook URLs | 0 | 0 |
| Hardcoded `Authorization: Bearer` / `Basic`, Firebase `auth=`, hardcoded `Cookie` values, URL embedded creds | 0 | 1 (synthetic URL-safety fixture) |
| Hardcoded production `API_KEY` / `API_SECRET` / `CLIENT_ID` | 5 (P1-1: 2, P2-3: 2 in `server.js` + 2 in `probe-zing.js`, P2-4: 1) | 6 (P2-6 synthetic) |
| Sensitive `console.*` logging in production JS | 0 (1 minified bundle `assets/peerjs.min.js:2` keyword match; 1 dev-only script `scripts/probe-zing.js:98`) | — |

### Reachable Git History (`git log --all -G`)

| Pattern Class | Matches Across All Reachable History |
| --- | ---: |
| `PRIVATE_KEY_HEADER` | 0 |
| `GITHUB_PAT` | 0 |
| `AWS_KEY` | 0 |
| `GOOGLE_API_KEY` | 0 |
| `SERVICE_ACCOUNT` | 0 |
| `SLACK_TOKEN` | 0 |
| `storePassword` / `keyPassword` / `keyAlias` plain assignments (`-G`) | 0 (Elvis-operator fallback literals **were** caught separately via targeted `git show` inspection of `android/app/build.gradle` — recorded under **P0-1**) |
| `LASTFM_API_SECRET` | 4 log entries (`d30b472` `server.js` and `a57ce5f` `src/server/server.js` — recorded under **P1-1**) |
| `android/eclipse-release.jks` | 4 commits (`a1f3a88`, `e8026dd`, `8ead890`, `4ae8053`; identical blob `8bbe1fe1...` — recorded under **P0-1**) |

## 7. Action Items Prior to Promotion

1. **[Owner — P0-1/P0-2]** Generate a new Android release keystore offline, approve clean-break signing cutover, rotate `RELEASE_KEYSTORE_BASE64`, and create `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` in GitHub Secrets.
2. **[Pre-migration — P1-1]** Register an Eclipse-owned Last.fm API application (or backend signing proxy) and document ownership cutover.
3. **[Pre-migration — P1-2]** Remove `rejectUnauthorized: false` at `src/server/server.js:4455` and `src/server/server.js:4497` and verify TLS trust chain behavior.
4. **[Future Hardening — P2-1/P2-2]** Migrate `eclipse_listenbrainz_token` and mobile `__eclipseVault` (`eclipse_secret_*`) from WebView `localStorage` to native Android Keystore / EncryptedSharedPreferences and iOS Keychain.
5. **[Hygiene — P2-3]** Optionally avoid printing provider cookies in `scripts/probe-zing.js:98`.

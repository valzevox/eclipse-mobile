# Last.fm Credential Ownership & Client Security Assessment (`v1.3.0` — `P1-1`)

**Status:** **OPEN / UNRESOLVED (`P1-1` NOT closed)** — Hardening hooks, fail-closed missing-configuration paths, client setup handling, and regression tests are implemented, but the legacy upstream-published Last.fm application key pair in `src/server/server.js:7907-7908` remains temporarily active for backward compatibility until the owner chooses a credential model and supplies any required registration/infrastructure.

**Zero Secret Values:** This document contains **no** API keys, shared secrets, session keys, auth tokens, passwords, or hashes. All credential references use symbol names and source line spans only.

---

## 1. Investigation Summary

### 1.1 Upstream Origin & History
- `src/server/server.js:7907` (`LASTFM_API_KEY`) and `src/server/server.js:7908` (`LASTFM_API_SECRET`) were introduced in commit `d30b47203b7790c469343f2b84a3203eb8ea5bbe` (`2026-11-02`, originally `server.js`) and later relocated/rewritten in `ce9d48bf78d14763573c6e025ceb47d357b5c65a` (`2026-12-14`) and `a57ce5f5018abc1d04401b79dc96036660948e82` (`2026-12-21`, CRLF normalization).
- Both are 32-character hexadecimal literals representing an **upstream-published Last.fm application credential pair**, not per-user session tokens or user passwords.
- Before this branch, the upstream `LASTFM_API_SECRET` literal was also duplicated inside `test/lastfm.test.js:154`. That duplicate has been replaced in this branch with synthetic test-only env values.

### 1.2 Packaging & Exposure Surface (Client-Bundled!)
- **Mobile (Android APK & iOS IPA):** `mobile/build.mjs:30-50` bundles `mobile/bridge.js` into `www/mobile-bridge.js` (minified IIFE for WebView), and `mobile/bridge.js:133` calls `require('../src/server/server.js')`. Therefore `src/server/server.js` — including lines `7907-7908` — is shipped directly inside every Android and iOS build.
- **Desktop (Electron):** `package.json:62-78` packages `**/*` (including `src/server/server.js`).
- **Implication:** **No shared secret embedded in any client artifact is confidential.** Moving `LASTFM_API_SECRET` to `.env`, GitHub Secrets, build-time environment defines, generated JS, obfuscated bundles, Android resources, or iOS `Info.plist` does **not** protect confidentiality from extraction out of the APK/IPA/desktop package.

### 1.3 Complete Call-Site Trace
All runtime Last.fm calls target `https://ws.audioscrobbler.com/2.0/`:
1. **Recommendation catalog lookup (unsigned read, `api_key` only):**
   - `src/server/server.js:1019` (`lastfmGet`) -> called by `lastfmSimilarTracks` (`1023-1057`: `track.getsimilar`, `artist.getsimilar`, `artist.gettoptracks`) -> `gatherCandidates` (`1059-1065`, `1378`, `2421`).
   - Uses `resolveLastfmDefaultPair().key` only; never uses `LASTFM_API_SECRET`, never borrows a profile's custom API key (preserving profile isolation), and skips cleanly returning `[]` when no default key is configured.
2. **Signed authentication & scrobbling (`api_key` + `api_sig` via MD5):**
   - `lastfmSign(params, secret)` (`src/server/server.js:7975-7979` area) computes `md5(sortedParamsWithoutFormatOrCallback + secret)` (desktop Node `crypto`; mobile `mobile/shims/crypto.js:60-90`).
   - `lastfmCall(params, pair, method)` invokes `lastfmSign` with `pair` (custom per-profile `{ key, secret }`) or `resolveLastfmDefaultPair()`.
   - Routes dispatched through `handleLastFmRoute` (`src/server/server.js:8624-8626`), all protected by `X-Eclipse-Token` (`routeNeedsToken` at `4779`, `PUBLIC_ROUTES` at `4778` contains only `/api/spotify-callback` and `/api/lyrics-stream`):
     - `POST /api/lastfm/status` — returns profile metadata flags only (`connected`, `username`, `saved`, `configured`, `defaultConfigured`, `usingCustomKey`, `credentialSource`, `needsSetup`, `missingDefaultForSession`, `error`). Never returns keys, secrets, tokens, or session keys.
     - `POST /api/lastfm/token` (`auth.getToken`, `GET`) — uses custom `pair` or `resolveLastfmDefaultPair()`; returns `503` `code: 'not_configured'` when missing; stores pending token in memory (`lastfmPending`) without leaking the token to the renderer.
     - `POST /api/lastfm/session` (`auth.getSession`, `GET`) — consumes `lastfmPending` entry; returns `503` `code: 'not_configured'` if default credentials disappear before approval completes.
     - `POST /api/lastfm/mobile-session` (`auth.getMobileSession`, `POST`) — sends user password once directly to Last.fm over HTTPS; never persists or logs the password; returns `503` `code: 'not_configured'` when missing.
     - `POST /api/lastfm/now-playing` (`track.updateNowPlaying`, `POST`) and `POST /api/lastfm/scrobble` (`track.scrobble`, `POST`) — uses the profile's stored custom `{ key, secret }` if present, else `resolveLastfmDefaultPair()`; returns `code: 'not_configured'` (`retry: false`) without deleting the stored session if default credentials are missing/disabled.
     - `POST /api/lastfm/logout` — clears pending auth and deletes only the requesting profile's entry from `lastfmVault()`.

### 1.4 Credential Storage, Logging & Backup Exclusion
- **Per-user session keys (`sk`) & optional custom key pairs (`{ key, secret }`):**
  - Stored per profile (`default` or `/^[a-z0-9]{4,16}$/`) via `lastfmVault()` (`src/server/server.js:7916-7933`).
  - **Desktop:** `DATA_DIR/lastfm-auth.enc`, encrypted via Electron `safeStorage.encryptString` with atomic `.tmp` write and `mode: 0o600` (rejects Linux `basic_text` backend via `canStoreSpotifyAuth()` at `src/server/server.js:6565-6569`). Without a keychain, sessions remain in memory only until close.
  - **Mobile:** `globalThis.__eclipseVault('lastfm')` (`mobile/bridge.js:116-126`) writes JSON to WebView `localStorage` under `eclipse_secret_lastfm` (device-scoped via `profiles-core.js:32`, outside `/data` Files-app storage). **Known P2-2 limitation:** mobile `localStorage` lacks hardware-backed encryption (Android Keystore / iOS Keychain migration tracked separately under P2-2).
- **Renderer storage (`src/renderer/features/lastfm.js`):**
  - Stores only the non-secret boolean toggle `eclipse_lastfm_enabled` in `localStorage`.
  - Custom `apiKey` / `apiSecret` and `password` are read transiently from DOM inputs and posted to the local/in-app server. `closeDialog()` now clears `#lastfm-input-secret` in addition to `#lastfm-input-pass` (and `connected()` clears `#lastfm-input-secret`).
- **Logging:**
  - `lastfmCall`, `httpGetJson`, and `handleLastFmRoute` never log API keys, shared secrets, passwords, auth tokens, session keys, or request URLs/bodies. Error responses return static safe messages.
- **Plaintext Backup JSON Exclusion (`src/renderer/features/backup-core.js:141-142, 219, 233`):**
  - Already verified excluded without needing edits to `backup-core.js`:
    - `/^eclipse_secret_/` excludes `eclipse_secret_lastfm` (mobile vault).
    - `/^eclipse_lastfm_(?!enabled$)/` excludes all `eclipse_lastfm_*` credential/session keys while keeping the non-secret `eclipse_lastfm_enabled` toggle.
    - Legacy `riff_*` keys pass through `fromRiff()` (`backup-core.js:219, 233`) before `backupKeyAllowed()`, so `riff_lastfm_*` and `riff_secret_lastfm` are stripped into `skipped` on restore.
  - Explicit regression test added in `test/backup-core.test.js`.

---

## 2. Architecture Options: Model A vs Model B

| Criterion | Model A — Bring Your Own Last.fm App Credentials (BYO) | Model B — Eclipse-Controlled Backend Signing Proxy |
| --- | --- | --- |
| Shared secret in client bundle | None (once legacy fallback is removed) | None (secret stays server-side only) |
| Shared secret confidentiality | N/A — each user owns their own API key & secret | **True confidentiality** for Eclipse's `LASTFM_API_SECRET` |
| Upstream third-party ownership risk | Eliminated per user (no single shared key) | Eliminated (Eclipse owns its registered Last.fm app) |
| User onboarding friction | Higher: every user must create a key at `last.fm/api/account/create` and paste 2x 32-hex strings | Seamless: one-click browser/direct sign-in |
| Infrastructure & ops cost | Zero backend required | Requires hosted HTTPS proxy, rate limits, auth/abuse protection, uptime & privacy policy |
| Recommendations (`lastfmSimilarTracks`) without login | Disabled unless user supplies a key (or a separate read-only proxy exists) | Works seamlessly |
| Offline/local-first mobile model | Preserves pure client-only architecture | Adds server dependency for Last.fm auth & scrobbling |

**Interim choice on this branch (backward-compatible bridge, NOT final closure):**
- Do **not** silently remove lines `7907-7908` today because existing users connected without custom credentials would immediately lose scrobbling (`now-playing` / `scrobble`) and login, and the owner has not yet selected Model A (mandatory BYO) vs Model B (backend proxy) vs registering an Eclipse-owned app key.
- Do **not** fabricate any Eclipse API key, secret, or backend endpoint.
- Keep `P1-1` explicitly **OPEN / UNRESOLVED** until the owner completes the cutover decision in Section 4.

---

## 3. Remediation Status Breakdown

### Fixed (verified on this branch)
- Added `resolveLastfmDefaultPair()` ownership/injection hook in `src/server/server.js`:
  - `ECLIPSE_LASTFM_DISABLE_DEFAULT=1` (also `true`/`yes`) disables default app credentials cleanly for strict Model A (BYO) operation.
  - `ECLIPSE_LASTFM_API_KEY` + `ECLIPSE_LASTFM_API_SECRET` override the legacy default pair when both are valid 32-hex values.
  - **Fail-closed override validation:** partial or malformed env overrides return `source: 'none'` instead of silently falling back to the legacy upstream pair.
- Updated all Last.fm server paths (`lastfmGet`, `lastfmSimilarTracks`, `lastfmCall`, `lastfmStatus`, `token`, `session`, `mobile-session`, `now-playing`, `scrobble`) to fail cleanly when unconfigured (`503` + `code: 'not_configured'` on auth routes, `code: 'not_configured'` + `retry: false` without wiping stored sessions on scrobble/now-playing, `[]` skip without outbound requests or cache poisoning in `lastfmSimilarTracks`).
- Enforced strict per-profile isolation for recommendation reads (`lastfmGet` never borrows another profile's custom key).
- Updated `src/renderer/features/lastfm.js` to surface localized setup states (`T(...)`), auto-open the custom API key `<details>` section when `needsSetup` or `not_configured` occurs, preserve existing session visibility if default creds are disabled, and clear `#lastfm-input-secret` on `closeDialog()` (in addition to `connected()`).
- Removed the hardcoded upstream `LASTFM_API_SECRET` literal from `test/lastfm.test.js` (replaced with synthetic env-injected test fixtures) and added comprehensive tests for disabled fallback, fail-closed malformed env overrides, session preservation, custom BYO isolation, recommendation skip, and `lastfm.js` client state.
- Added explicit regression tests in `test/backup-core.test.js` confirming `eclipse_lastfm_api_key`, `eclipse_lastfm_api_secret`, `eclipse_lastfm_apikey`, `eclipse_lastfm_apisecret`, `eclipse_lastfm_sk`, `eclipse_lastfm_session`, `eclipse_lastfm_token`, `eclipse_secret_lastfm`, and legacy `riff_*` variants are excluded from backups and stripped into `skipped` on restore while preserving `eclipse_lastfm_enabled`.

### Prepared But Waiting For Owner Configuration (P1-1 Gate)
- `src/server/server.js:7907-7908` still holds the legacy upstream-published application key pair for backward compatibility until the owner executes one of the options in Section 4.
- Runtime toggle `ECLIPSE_LASTFM_DISABLE_DEFAULT=1` is ready to switch directly to strict Model A (BYO) without altering code paths for custom-key users.
- Env override hooks `ECLIPSE_LASTFM_API_KEY` / `ECLIPSE_LASTFM_API_SECRET` are ready for owner-owned desktop/Node deployment (note: **not** confidential if embedded into client builds).

### Not Possible Without Backend Infrastructure
- **True confidentiality of an Eclipse-owned `LASTFM_API_SECRET`.** Because Last.fm's `api_sig` requires the shared secret at signing time, client-side signing inherently exposes any shared app secret shipped in an APK, IPA, or Electron package. Only a server-side signing proxy (**Model B**) keeps a shared Eclipse secret confidential from client extraction.
- Hardware-backed mobile storage for per-user session keys and custom key pairs (`globalThis.__eclipseVault('lastfm')` in `mobile/bridge.js`) remains tracked separately as **P2-2** (requires native Android Keystore / iOS Keychain bridge).

---

## 4. Exact Owner Actions Needed to Resolve `P1-1`

Choose **one** option before public migration / production closure:

1. **Option 1 — Strict Model A (Recommended if staying zero-backend):**
   - Approve deprecating the upstream-published shared key pair in `v1.3.x` / next release with a user notice explaining existing default-connected profiles must supply their own Last.fm API key pair from `https://www.last.fm/api/account/create`.
   - Remove the two literal constants at `src/server/server.js:7907-7908` (or default `resolveLastfmDefaultPair()` to `source: 'none'`).
   - Accept that `lastfmSimilarTracks` (catalog similarity recommendations) is disabled for profiles/builds without a configured key.
   - Note: Each user's own API key pair remains stored locally per profile (desktop `safeStorage` `lastfm-auth.enc`; mobile currently plaintext `localStorage` until P2-2 lands).

2. **Option 2 — Model B (Required for seamless UX + confidential Eclipse `LASTFM_API_SECRET`):**
   - Register an Eclipse-owned Last.fm API application at `https://www.last.fm/api/account/create` under owner control.
   - Provision a dedicated Eclipse HTTPS backend proxy that holds `LASTFM_API_SECRET` exclusively server-side, authenticates client requests, rate-limits traffic, computes `api_sig`, and forwards signed calls to `https://ws.audioscrobbler.com/2.0/` (plus optional read-only proxy for `track.getsimilar` / `artist.getsimilar` / `artist.gettoptracks`).
   - Plan a clean re-auth migration for existing users who hold session keys bound to the upstream app key, then remove lines `7907-7908` from `src/server/server.js`.

3. **Interim Note on Registering an Eclipse-Owned Key Without a Backend:**
   - Registering an Eclipse-owned Last.fm app removes **upstream revocation/ownership risk**, but embedding its `LASTFM_API_SECRET` in client builds (even via `.env` or GitHub Secrets at build time) **does not make the secret confidential** and would still leave client-extractable-secret risk open. Document that explicitly as an accepted risk if chosen temporarily before Model B.

---

## 5. Remaining Risks
- **P1-1 (OPEN):** Upstream-published application key/secret remain in `src/server/server.js:7907-7908` and are bundled into `www/mobile-bridge.js` and desktop Electron builds; upstream revocation or quota exhaustion can break default-connected Last.fm login/scrobbling and recommendations.
- **P2-2 (OPEN, separate item):** On mobile, `globalThis.__eclipseVault('lastfm')` (`mobile/bridge.js:116-126`) stores per-profile session keys and optional custom API pairs in plaintext WebView `localStorage` (`eclipse_secret_lastfm`).
- **Legacy Git history:** Lines previously committed in `d30b4720`, `ce9d48bf`, `a57ce5f5` (and `test/lastfm.test.js` prior to this branch) remain in Git history; removing client literals does not erase published upstream history.

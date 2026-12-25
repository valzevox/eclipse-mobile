# Eclipse Mobile v1.3.0 — Release Preparation Report

> **Document Scope:** Live release-readiness record for `D:\Eclipse\eclipse-mobile-release-v1.3.0-prep` (`release/v1.3.0-prep`), regenerated from live GitHub state, merged PRs #1 and #2, security audit (`docs/release/eclipse-mobile-v1.3.0-security-audit.md`), Universal APK/updater audit, and main-only release CI hardening.
> **Important:** Current working-tree hardening edits sit on top of `a6cbd45` (uncommitted pending QA and Coordinator push). Final live CI stamps for the pushed commit are clearly marked `PENDING_COORDINATOR_PUSH_AND_CI`.

---

## 1. Executive Status & Release Gate Verdict

- **Release verdict:** **NO-GO FOR PRODUCTION RELEASE (BLOCKED ON P0/P1, PUSHED CI, MERGE TO `main`, & REAL-DEVICE QA)**
- **Target version:** `1.3.0` (`versionCode 10300` / iOS `CURRENT_PROJECT_VERSION = 10300`)
- **Tag / Draft Release status:** Zero `v1.3*` tags exist on `origin`; zero Draft Releases exist; latest published release is `v1.2.0` (`2026-12-21T08:52:16Z`); `release.yml` has **not** been executed for `v1.3.0`.
- **Blocking gates remaining:**
  1. **P0-1 / P0-2 (Signing Key & Secrets):** Legacy `android/eclipse-release.jks` (`2,730` B, blob `8bbe1fe1...`) is compromised in public Git history; `RELEASE_KEYSTORE_BASE64` on GitHub predates rotation (`2026-11-29T19:26:08Z`); `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` are **MISSING**. Requires new offline-generated keystore, owner approval for clean-break cutover, and secret population.
  2. **P1-1 / P1-2 (Pre-Migration Server Hardening):** Register an Eclipse-owned Last.fm API application (or signing proxy) for `src/server/server.js:7907-7908`, and remove `rejectUnauthorized: false` at `src/server/server.js:4455` and `src/server/server.js:4497`.
  3. **Final QA + Push + Live CI:** Run `@qa-verifier` full `npm test` on the current working tree, commit/push `release/v1.3.0-prep`, and record live GitHub Actions `ci.yml` results (including the new `Inspect Debug APK Metadata` check) below.
  4. **Merge to `main`:** Open and merge PR `release/v1.3.0-prep` -> `dev`, then promote `dev` -> `main` before creating tag `v1.3.0` (enforced by the new main-only Draft Release guard).
  5. **Real-device QA:** Execute and sign off all 6 scenarios in `docs/release/universal-apk-migration-v1.3.0.md` (currently all `UNVERIFIED`).
  6. **Draft Release verification & publish:** Push tag `v1.3.0` (reachable from `origin/main`), verify signed single Universal APK (`Eclipse.apk` / `Eclipse-v1.3.0.apk`), `latest.json`, `sidestore.json`, unsigned `.ipa`, `release_notes_v1.3.0.md`, then manually promote from Draft.

---

## 2. Live GitHub, Branch, Worktree & PR Snapshot

- **Remote branches (`git ls-remote origin`):**
  - `origin/main`: `049f48f36efe330daf7e3197a57a8edd834659e2` (`2026-11-23`, `v1.1.0` baseline)
  - `origin/dev`: `a28888e0dd18d6525cdf11efc002c0155d87d50e` (contains merged PR #1 and PR #2)
  - `origin/release/v1.3.0-prep`: `21a5d7e38b68e191600efb3e0ca3aae48bb9f77e` (behind local integration merge `a6cbd45`)
  - `refs/tags/v1.2.0` (on `origin`): `b87fe681ebe12a9b87128c2aad01df2a0e4b2078` (`2026-12-21`, version bump commit)
  - `refs/tags/v1.2.0` (local tag object in worktree): `92a1a8d5b1b382df4bc684f214973993feb2b231` (child of `b87fe68`, CI double-quote fix)
- **Merged Pull Requests (`valzevox/eclipse-mobile`):**
  - **PR #1 — `MERGED`:** `fix(release): harden signing, updater integrity, SideStore, and bump v1.3.0`
    - Branch: `fix/mobile-release-readiness-v1.3.0` (`headRefOid`: `30ec052ac87fe2814835e49a67f26e44940d1da7`) -> `dev`
    - Merged at: `2026-12-25T20:01:54Z`
    - Merge commit: `4667ce6e63df6f29f4aefd90cda9c73f21e251d2`
    - Commits included: `cedb509`, `44b4504`, `30ec052`
  - **PR #2 — `MERGED`:** `fix(backup): exclude ListenBrainz token and device-bound keys from backup/restore`
    - Branch: `fix/backup-credential-safety-v1.3.0` (`headRefOid`: `76cffc9555e19e8b5023f60aa65738764177614c`) -> `dev`
    - Merged at: `2026-12-25T20:03:44Z`
    - Merge commit: `a28888e0dd18d6525cdf11efc002c0155d87d50e`
- **Local worktrees (`git worktree list`):**
  - `D:\Eclipse\eclipse-mobile`: `main` @ `92a1a8d`
  - `D:\Eclipse\eclipse-mobile-remediation-v1.3.0`: `fix/mobile-release-readiness-v1.3.0` @ `30ec052`
  - `D:\Eclipse\eclipse-mobile-backup-fix-v1.3.0`: `fix/backup-credential-safety-v1.3.0` @ `76cffc9`
  - `D:\Eclipse\eclipse-mobile-release-v1.3.0-prep`: `release/v1.3.0-prep` @ `a6cbd454c00ca48598eae5d9a2efdce9743590da` (`chore(release): merge latest dev (PR #1 and PR #2) into release/v1.3.0-prep`, merging `21a5d7e` + `a28888e`), plus uncommitted audit/hardening edits from this round.
- **Published GitHub Releases:** Latest = `v1.2.0` (`2026-12-21T08:52:16Z`); older = `dev-build` (Pre-release, `2026-11-29T19:31:47Z`), `v1.1.0`, `v1.0.51`, `v1.0.50`. Zero `v1.3.0` releases or drafts.

---

## 3. Exact Source Commit Range & Version Alignment

- **`b87fe68..a28888e` (`origin` `v1.2.0` -> `origin/dev`):** **48 total commits / 45 non-merge commits** (3 merges: `bb553ee`, `4667ce6`, `a28888e`; `171 files changed, +44318/-29340`).
- **`92a1a8d..a28888e` (local `v1.2.0` tag -> `origin/dev`):** **47 total commits / 44 non-merge commits** (excludes `92a1a8d`, already present in local `v1.2.0` tag).
- **`release/v1.3.0-prep` integration commits ahead of `origin/dev`:** `2fb6f23` (Universal APK migration), `21a5d7e` (prior prep report update), `a6cbd45` (merge of PR #1 + PR #2 from `origin/dev`), plus uncommitted working-tree hardening/audit/doc edits.
- **Context vs `v1.1.0`:** `v1.1.0..v1.2.0` contained 161 commits already shipped in `v1.2.0`.
- **Version alignment (`1.3.0` / `10300`):**
  - `package.json:3`: `"version": "1.3.0"`
  - `ios/App/App.xcodeproj/project.pbxproj:409,416,431,438,452,461,477,486`: `MARKETING_VERSION = 1.3.0`, `CURRENT_PROJECT_VERSION = 10300` (4 build configs)
  - `android/app/build.gradle:7,38`: single `applicationId "com.valzevox.eclipsemobile"`, semver-derived `versionCode` (`Math.max(envCode, semverCode)` -> `10300`)

---

## 4. Single Universal Android APK & Updater Audit (Verified on `a6cbd45`)

Read-only audit by `@android-updater` confirmed **zero production defects** across the Universal APK and updater layers (zero production code churn; additional matrix assertions added to `test/updater-integrity.test.js`, `+94/-7`):
- **`android/app/build.gradle`:** Single `applicationId "com.valzevox.eclipsemobile"`, zero `productFlavors`/`flavorDimensions`, single variant (`android/app/src/{main,test,androidTest}`), `versionName` from `package.json` (`1.3.0`), `versionCode = Math.max(envCode, 10300)`, fail-closed release signing in both `signingConfigs.release` and `tasks.matching(...Release...).configureEach { doFirst }`.
- **`AppUpdater.java`:** Strict 64-byte Base64 SHA-512 validation in `status()`/`start()`/`download()`/`install()`, `size > 0` + exact `part.length() != size` check (`part.delete()`), HTTPS-only start/`download()`/redirect loop (`MAX_REDIRECTS = 5`, `setInstanceFollowRedirects(false)`, per-hop + post-loop protocol check), HTTP `200`/`206` + `parseContentRange` (`range[0] == have && range[2] == size`) + HTTP `200` reset, `verifyApk` (`packageName`, `versionCode >`, null-safe `sameSigner`), re-hash before install.
- **`MediaControlsPlugin.java`:** Zero `downloadAndInstall`; `startUpdate` checks `https://`, `isValidSha512Base64`, `size > 0`; `installApk` enforces `isValidSha512Base64`, `sha512Base64(file)`, and `verifyApkSecurity` -> `AppUpdater.verifyApk`; `islandState()` reports `"universal"` / `"legacy-vivo"` / `"unknown"`.
- **Vivo / iQOO runtime hardware support preserved:** `VivoIsland.java`, `IslandOverlay.java`, `MediaControlsPlugin.java` (`VENDOR`, `VIVO_CHANNEL`, `VIVO_MIN_SDK`, `VIVO_BUTTONS`/`VIVO_PLAIN`/`VIVO_LIVE`, `postVivo`, `readVivoAnswer`, `cancelIsland`, `defaultOn`, `promoted`, `refused`), `mobile/media-controls.js` (`s.vendor === 'vivo' && !s.supported`), and `mobile/mobile-ui.js` (`Origin Island`) remain intact.
- **`src/renderer/ui/update-notifier.js`:** Canonical `com.valzevox.eclipsemobile`, `packages.universal` + `packages.standard` compat alias ONLY (zero `packages.vivo`), rejects `com.spotify.music` in-place (even blocked/mandatory) with Vietnamese migration modal + guide URL, fails closed on unknown/missing Android package IDs, checks `packageName` match across `universal`/`standard`/`ios`/legacy single-URL entries, preserves `minSupportedVersion || minSupported`, `sha512`, `size`, Unicode `•`, Vietnamese i18n, inline `Thử lại`, zero `openExternal` fallback, API fallback excluding `*vivo*.apk`.
- **Test result (`@android-updater`):** `node --test test/updater-integrity.test.js test/android-updater.test.js test/vivo-island.test.js test/media-controls.test.js test/overlay-policy.test.js` -> **40 tests | 40 pass | 0 fail | 0 cancelled | 0 skipped | `4102.6286ms` | exit `0`**.

---

## 5. Backup Credential Safety — Verified (PR #2 Merged)

PR #2 (`76cffc9`, merged into `dev` at `a28888e`, integrated into `release/v1.3.0-prep` at `a6cbd45`) is **VERIFIED PRESENT AND PASSING**:
- `src/renderer/features/backup-core.js:144-147`: `NEVER` excludes `/^eclipse_listenbrainz_token$/` plus device-bound/installation-specific keys (`eclipse_exit_reports`, `eclipse_installed_(?:flavor|asset_pattern)`, `eclipse_downloaded_tracks`, `eclipse_cached_tracks`, `eclipse_first_launch_`, `eclipse_perm_intro_done`, `eclipse_island_(?:asked|refused_seen)`, `eclipse_durable_v1`, `eclipse_idb_migrated_v1`, `eclipse_accounts_synced_at`, `eclipse_yt_after_switch`).
- `src/renderer/features/backup-core.js:219,233,235`: `fromRiff()` maps legacy `riff_listenbrainz_token` -> `eclipse_listenbrainz_token`, which `readBackup()` strips into `skipped` while preserving valid playlists, favorites, history, and settings (`version: 1` compatibility intact).
- `src/renderer/features/profiles-core.js:26-27`: Adds only truly device-bound keys (`eclipse_exit_reports`, `eclipse_installed_flavor`, `eclipse_installed_asset_pattern`, `eclipse_durable_v1`, `eclipse_idb_migrated_v1`) to `DEVICE`. Keeps `eclipse_listenbrainz_token` **per-profile** (`isDevice('eclipse_listenbrainz_token') === false`), preventing cross-profile leakage on shared devices.
- **Residual P2 limitation:** `eclipse_listenbrainz_token` still resides in plaintext profile-local WebView `localStorage` (`mobile/listenbrainz.js:4,26,29`) until migrated to Keystore/Keychain (Security Audit **P2-1**).
- **Test result (`@sec-auditor`):** `node --test test/backup-core.test.js test/profiles-core.test.js` -> **22 tests | 22 pass | 0 fail | 0 skipped | exit `0`** (plus `node -e` behavioral check passed all assertions).

---

## 6. Security & Secret Exposure Audit Summary

Full report: `docs/release/eclipse-mobile-v1.3.0-security-audit.md` (**2 P0 | 2 P1 | 6 P2**; zero secret values printed; `510` tracked files + `git log --all -G` history checked; `gitleaks`/`trufflehog` unavailable so redacted Node.js scanners used).

- **P0-1 (Blocks release):** Legacy `android/eclipse-release.jks` (`2,730` B, blob `8bbe1fe1...`) is absent from tracked files (`.gitignore:49-54`), but remains reachable in public Git history (`a1f3a88`, `e8026dd`, `8ead890`, `4ae8053`) across `origin/main`, `origin/dev`, `v1.0.12`–`v1.0.51`, `v1.1.0`, `v1.2.0`. Historic Elvis fallback literals in `android/app/build.gradle:27-29` were removed in `cedb509` (PR #1). **Action:** Generate a new keystore offline and approve clean-break cutover; do not rewrite public history without explicit owner decision.
- **P0-2 (Blocks release):** Boolean-only `gh secret list -R valzevox/eclipse-mobile`:
  - `RELEASE_KEYSTORE_BASE64`: **PRESENT** (`updatedAt: 2026-11-29T19:26:08Z`, predates new offline rotation — treat as stale/legacy)
  - `ECLIPSE_KEYSTORE_PASSWORD`: **MISSING**
  - `ECLIPSE_KEY_PASSWORD`: **MISSING**
  - `ECLIPSE_KEY_ALIAS`: **MISSING**
- **P1-1 (Fix before public migration):** `src/server/server.js:7907-7908` embeds upstream-published Last.fm application `LASTFM_API_KEY`/`LASTFM_API_SECRET` (not per-user session tokens; user `sk` lives in `lastfmVault()`). Register an Eclipse-owned app (or backend signing proxy).
- **P1-2 (Fix before public migration):** `rejectUnauthorized: false` at `src/server/server.js:4455` (`ac.mp3.zing.vn`) and `src/server/server.js:4497` (`zingmp3.vn`, sends provider `Cookie` header).
- **P2-1..P2-6 (Accepted / future hardening):** `eclipse_listenbrainz_token` WebView `localStorage` (PR #2 verified excluded from backups); mobile `__eclipseVault` (`eclipse_secret_*`, `mobile/bridge.js:116-124`) plaintext WebView `localStorage`; Zing MP3 public web-client signing constants (`src/server/server.js:4487-4488`, `scripts/probe-zing.js:17-18`, plus dev-only cookie print at `scripts/probe-zing.js:98`); public Discord `CLIENT_ID` (`src/main/discord.js:8`); fixed `.rfacc` packaging key (`src/renderer/features/backup-core.js:286`); 7 synthetic test fixtures in `test/`.

---

## 7. Main-Only Release Guard & CI APK Metadata Hardening

Hardening implemented by `@ci-release-sec` on top of `a6cbd45` (4 files, pure CRLF, `+752/-135`):
- **`.github/workflows/ci.yml` (`+81/-0`):** Keeps `push`/`pull_request` on `[main, dev]`, `workflow_dispatch:`, `permissions: contents: read`, `npm ci`, `node mobile/build.mjs`, `mobile-bridge-startup.test.js`, full `npm test`, `npx cap sync android`, `./gradlew assembleDebug --no-daemon`, exact-1 `app-debug.apk` check, and fail-closed `:app:validateSigningRelease --no-daemon`. **Added `Inspect Debug APK Metadata`**: locates `aapt2`/`aapt` (or `apkanalyzer` fallback), fails loudly if missing or unreadable, and asserts exact `packageName === 'com.valzevox.eclipsemobile'`, `versionCode === maj*10000+min*100+pat` (`10300` dynamically from `package.json`), and `versionName === pkg.version`.
- **`.github/validate-release-tag.js` (`+219/-15`):** Keeps `validateReleaseTag()` backwards-compatible for `.github/sidestore-source.js`; adds `MAIN_BRANCH_REF`, `parseSemver()`, `checkAncestorOfMain()` (array-arg `git rev-parse` + `git merge-base --is-ancestor`, fails closed), and `validateReleaseSource()`. CLI supports `VALIDATE_MODE=source` and `OUTPUT_FORMAT=json`.
- **`.github/workflows/release.yml` (`+106/-115`):**
  - Removed `prerelease`/`release_tag` dispatch inputs, the `dev-build` draft publishing path, and the `git log` notes fallback completely.
  - `workflow_dispatch` restricted strictly to `refs/heads/main` and **build/test-only** (`canPublish: false`).
  - `push` restricted strictly to stable `vX.Y.Z` tags reachable from `origin/main` and matching `package.json` (`canPublish: true`).
  - `build-apk`, `build-ipa`, and `publish-release` all check out with `fetch-depth: 0`, fetch `origin/main`, and validate via `VALIDATE_MODE: source` BEFORE JDK, `npm ci`, secrets, builds, or artifact downloads.
  - `publish-release` gated by `if: github.event_name == 'push' && startsWith(github.ref, 'refs/tags/')`, hardcodes `prerelease: false`, keeps `draft: true` and `make_latest: 'false'`, `contents: write` scoped exclusively to `publish-release`, step-scoped signing secrets, `if: always()` JKS cleanup, `npm ci`, zero `${{ }}` in `run:`.
  - Both `Prepare Release Notes` and `Generate Auto-Updater latest.json Manifest` re-verify `origin/main` ancestry, reject empty notes and invalid `GITHUB_REPOSITORY`, reject `*vivo*.apk`, enforce identical Base64 SHA-512 & byte size on `Eclipse.apk` and `Eclipse-${TAG}.apk`, and emit `packages.universal` + `packages.standard` alias only.
- **`test/release-hardening.test.js` (`+384/-39`):** Expanded assertions covering `Inspect Debug APK Metadata`, `validateReleaseSource()` unit + temp-git CLI tests, `Prepare Release Notes`, and `latest.json` fail-closed paths.
- **Verification (`@ci-release-sec`):**
  - `yaml.safe_load` + `bash -n` + `${{` scan: `ci.yml` (`9` `run:` blocks, `0` `${{`, `0` errors), `release.yml` (`18` `run:` blocks, `0` `${{`, `0` errors).
  - `node --test test/release-hardening.test.js test/sidestore-source.test.js` -> **27 tests | 27 pass | 0 fail | 0 cancelled | 0 skipped | `4830.7811ms` | exit `0`**.
  - `Inspect Debug APK Metadata` script stub matrix (`8` cases in Git Bash) -> **8/8 pass | exit `0`**.

---

## 8. Release Notes, Migration Guide & Release Rules Status

- `release_notes_v1.3.0.md`: Re-audited across all `48` total / `45` non-merge commits (`b87fe68..a28888e`), PR #1, PR #2, and `release/v1.3.0-prep`. Removed stale `eclipse_listenbrainz_token` leak warning and replaced with verified PR #2 behavior; `renderMarkdown()` compatible (no `[text](url)`, numbered lists, tables, or single-asterisk italics); bare changelog URL `https://github.com/valzevox/eclipse-mobile/compare/v1.2.0...v1.3.0`.
- `docs/release/universal-apk-migration-v1.3.0.md`: Updated to reflect merged PR #2 backup credential safety behavior and residual P2 `localStorage` limitation; covers all 3 upgrade paths, complete excluded-items list, and all 6 scenarios marked **`UNVERIFIED (pending real-device QA)`**.
- `docs/release-rules.md`: Documents the main-only Draft Release source policy, removed `dev-build` path, CI APK metadata inspection gate, and PR #2 backup credential safety invariant.
- `.gitignore:45` ignores `release-notes-*.md` (hyphen), not `release_notes_v1.3.0.md` (underscore).

---

## 9. iOS Unsigned IPA & Build Notes

- `.github/workflows/release.yml` builds iOS on `macos-15-intel` (`523a9b2`, `30b9f7d`, `ce22342`) with `CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""`.
- Both `Eclipse.ipa` and `Eclipse-v1.3.0.ipa` are **unsigned** packages for sideloading via **SideStore**, **AltStore**, or **Sideloadly**.
- `.github/sidestore-source.js` aligns `downloadURL` with the exact selected IPA filename (`44b4504`).
- Physical iOS sideload installation, native OAuth pop-up sign-in, and `.m4a` lyric timing were **not** executed during prep.

---

## 10. GitHub Actions CI Record (Prior Runs vs Pending Current Tree)

### Prior Completed Runs (Context Only — Predate Current Uncommitted Tree)
- **Run `51840653820` (`CI`, `push`, `dev` @ `a28888e`):** `completed / success` (`2026-12-25T20:03:46Z` -> `2026-12-25T20:07:21Z`, post-PR #2 merge; predates Universal APK migration and `Inspect Debug APK Metadata`).
- **Run `51840437472` (`CI`, `push`, `dev` @ `4667ce6`):** `completed / cancelled` (`2026-12-25T20:01:56Z`, superseded by PR #2 merge push).
- **Run `51839953888` (`CI`, `workflow_dispatch`, `release/v1.3.0-prep` @ `2fb6f23`):** `completed / success` (`2026-12-25T19:57:51Z` -> `2026-12-25T20:01:26Z`, prior to PR #2 integration and prior to `Inspect Debug APK Metadata` / main-only release guard).
- **Run `51812284829` (`CI`, `pull_request`, `fix/mobile-release-readiness-v1.3.0` @ `30ec052`):** `completed / success` (`2026-12-25T16:09:59Z`).

### Current Updated `release/v1.3.0-prep` Verification Stamps (Coordinator / QA to Fill Before Promotion)
- **Final QA full `npm test` (current tree, 137+ files):** `PENDING_QA_VERIFIER_RUN`
- **Final pushed commit SHA (`release/v1.3.0-prep`):** `PENDING_COORDINATOR_PUSH_AND_CI`
- **Live `ci.yml` Run ID / URL / conclusion:** `PENDING_COORDINATOR_PUSH_AND_CI`
- **Live `Inspect Debug APK Metadata` (`packageName`, `versionCode`, `versionName`):** `PENDING_COORDINATOR_PUSH_AND_CI`
- **Live `app-debug.apk` size / SHA-256 / artifact ID:** `PENDING_COORDINATOR_PUSH_AND_CI`
- **Live `:app:validateSigningRelease` fail-closed result:** `PENDING_COORDINATOR_PUSH_AND_CI`
- **PR `release/v1.3.0-prep` -> `dev` & `dev` -> `main`:** `PENDING_COORDINATOR_AND_OWNER`

---

## 11. Unverified Items & Real-Device QA Matrix

All items below are explicitly **UNVERIFIED (pending real-device QA)** or **NOT RUN**:
- Scenario 1: Legacy Standard (`com.valzevox.eclipsemobile`) same-signer -> Universal `v1.3.0` — **UNVERIFIED (pending real-device QA)**
- Scenario 2: Legacy Standard (`com.valzevox.eclipsemobile`) new-signer -> Universal `v1.3.0` — **UNVERIFIED (pending real-device QA)**
- Scenario 3: Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`) — **UNVERIFIED (pending real-device QA)**
- Scenario 4: Fresh install of Universal APK (`com.valzevox.eclipsemobile`) — **UNVERIFIED (pending real-device QA)**
- Scenario 5: Vivo / iQOO device running new Universal APK (`VivoIsland` vs `IslandOverlay`) — **UNVERIFIED (pending real-device QA)**
- Scenario 6: Samsung / Xiaomi / Pixel device running new Universal APK — **UNVERIFIED (pending real-device QA)**
- Signed release APK build (`release.yml`): **NOT RUN**
- Draft Release upload, `latest.json` checksum verification, and live updater E2E test: **NOT RUN**
- Physical iOS sideload / SideStore install, OAuth pop-up sign-in, & `.m4a` lyric timing QA: **NOT RUN**
- Real audio listening / visual UI QA: **NOT PERFORMED**

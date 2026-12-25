# Eclipse Mobile v1.3.0 — Release Preparation Report

> **Document Scope:** Pre-release engineering readiness record for `D:\Eclipse\eclipse-mobile-release-v1.3.0-prep` (`release/v1.3.0-prep`).
> **Note:** Fields marked `PENDING_FINAL_VERIFICATION` will be populated by `@prep-verifier` after all worker edits, backup PR creation, full local `npm test`, and live GitHub Actions `ci.yml` (`workflow_dispatch`) complete.

---

## 1. Executive Status & Release Gate Verdict

- **Release verdict:** **NOT READY TO PUBLISH (PREP ONLY — BLOCKED ON GATES)**
- **Target version:** `1.3.0` (`versionCode 10300` / iOS `CURRENT_PROJECT_VERSION = 10300`)
- **Tag / Draft Release status:** No `v1.3.0` tag created; no Draft Release created; `release.yml` not executed.
- **Blocking gates remaining:**
  1. Owner signing-key decision (keep existing signing key vs clean cutover to a new key; historical keystore exposure in Git history is not revoked by moving to GitHub Secrets or v3 lineage).
  2. Merge order approval (`PR #1` -> `fix/backup-credential-safety-v1.3.0` -> `release/v1.3.0-prep` into `dev`, then `dev` -> `main`).
  3. Real-device QA across all 6 scenarios in `docs/release/universal-apk-migration-v1.3.0.md`.
  4. Signed release build (`release.yml` Draft-only), dual-asset checksum verification, and owner-approved publish.

## 2. Repository, Branch, Worktree & PR Snapshot

- **Primary repo (`D:\Eclipse\eclipse-mobile`):** `main` at `92a1a8d5b1b382df4bc684f214973993feb2b231` (pre-existing local dirty files `src/renderer/build-info.js`, `src/renderer/ui/update-notifier.js` — untouched).
- **PR #1 worktree (`D:\Eclipse\eclipse-mobile-remediation-v1.3.0`):** `fix/mobile-release-readiness-v1.3.0` at `30ec052ac87fe2814835e49a67f26e44940d1da7` (clean, untouched).
- **PR #1 (`valzevox/eclipse-mobile`):** `OPEN`, `dev` <- `fix/mobile-release-readiness-v1.3.0`, `headRefOid`: `30ec052ac87fe2814835e49a67f26e44940d1da7`.
- **Remote branch heads at snapshot:**
  - `origin/main`: `049f48f36efe330daf7e3197a57a8edd834659e2`
  - `origin/dev`: `951c03932a12b2ca6f4bbd1ebe05d1ef0c47e43c`
  - `origin/fix/mobile-release-readiness-v1.3.0`: `30ec052ac87fe2814835e49a67f26e44940d1da7`
  - `refs/tags/v1.2.0` (lightweight tag, latest published stable): `92a1a8d5b1b382df4bc684f214973993feb2b231`
- **Prep worktree (`D:\Eclipse\eclipse-mobile-release-v1.3.0-prep`):** `release/v1.3.0-prep` branched from `origin/fix/mobile-release-readiness-v1.3.0` (`30ec052ac87fe2814835e49a67f26e44940d1da7`). Final HEAD SHA: `PENDING_FINAL_VERIFICATION`.
- **Backup fix worktree (`D:\Eclipse\eclipse-mobile-backup-fix-v1.3.0`):** `fix/backup-credential-safety-v1.3.0` branched from `origin/dev` (`951c03932a12b2ca6f4bbd1ebe05d1ef0c47e43c`).

## 3. Exact Source Commit Range & Version Alignment

- **Latest published stable baseline:** `v1.2.0` (`92a1a8d5b1b382df4bc684f214973993feb2b231`; parent release-bump commit `b87fe681ebe12a9b87128c2aad01df2a0e4b2078`).
- **`origin/dev` changes since `v1.2.0` (`v1.2.0..951c039`):** 41 total commits (40 non-merge commits excluding merge `bb553ee`).
- **`origin/dev` commits since `b87fe68` (`b87fe68..951c039`):** 42 total commits (41 non-merge commits; includes `92a1a8d`, already part of `v1.2.0`).
- **Context vs `v1.1.0`:** `v1.1.0..v1.2.0` contained 161 commits already shipped in `v1.2.0`.
- **PR #1 hardening commits (`951c039..30ec052`):** 3 commits (`cedb509`, `44b4504`, `30ec052`).
- **Version alignment (`1.3.0` / `10300`):**
  - `package.json`: `"version": "1.3.0"`
  - `ios/App/App.xcodeproj/project.pbxproj`: `MARKETING_VERSION = 1.3.0`, `CURRENT_PROJECT_VERSION = 10300` (4 build config entries)
  - `android/app/build.gradle`: single `applicationId "com.valzevox.eclipsemobile"`, semver-derived `versionCode` (`10300` for `1.3.0`; verified at `android/app/build.gradle:7,38-39`).
  - `src/renderer/build-info.js`: version `1.3.0` (`node mobile/build.mjs` confirmed `www/build-info.js` has `"version": "1.3.0"`, `"channel": "android"`, and `www/meta.json` does not exist; timestamp-only `src/renderer/build-info.js` churn reverted).

## 4. Single Universal Android APK Architecture Changes

- Removed `flavorDimensions = ['channel']` and `productFlavors` (`standard` and `vivo` / `com.spotify.music`) from `android/app/build.gradle` (`+2/-12`), and updated the flavorless release task regex to `/^(?:pre|validateSigning|package|assemble|bundle).*Release.*/`.
- Zero flavor-only Android source-set directories existed (`android/app/src/` contained only `main`, `test`, `androidTest`).
- `.github/workflows/release.yml` (`+130/-57`): migrated to single `./gradlew assembleRelease --no-daemon`; `Prepare APK Asset` asserts exact count === `1` (excluding `androidTest`), rejects `*vivo*`/`*standard*`/`*unsigned*`, requires `*release*.apk`, copies identical `Eclipse.apk` and `Eclipse-v1.3.0.apk` with matching SHA-256 and non-zero size, and sets `if-no-files-found: error` on `Upload APK Artifact`.
- `.github/workflows/ci.yml` (`+26/-11`): added `workflow_dispatch`, asserted exact debug APK count === `1` (basename `app-debug.apk`, rejecting `*vivo*`/`*standard*`), prints `ls -lh` + `sha256sum`, and updated fail-closed signing verification task to `:app:validateSigningRelease --no-daemon`.
- `docs/release-rules.md` (`+35/-23`): updated to document the single Universal Android APK policy, preserved Vivo/iQOO runtime detection, `latest.json` schema, exact-1 APK CI/release checks, `ci.yml` `workflow_dispatch`, separate signing/package migration gates, and `release_notes_vX.Y.Z.md` requirement.
- Static & temp-dir dry-run checks by `@android-ci-universal`: YAML + `bash -n` (`ci.yml` 8 `run:` blocks / 0 `${{`, `release.yml` 18 `run:` blocks / 0 `${{`), `node --check` on extracted scripts, dry-runs for `Prepare Release Notes`, `latest.json`, `Prepare APK Asset`, and `ci.yml` APK check all exited `0`. Full post-integration verification passed (see Section 13).

## 5. Preserved Vivo / iQOO Runtime Hardware Support

All runtime OriginOS / Vivo hardware Island integration remains intact inside the single Universal APK:
- `android/app/src/main/java/io/github/cloverscripts/muriel/VivoIsland.java`
- `android/app/src/main/java/io/github/cloverscripts/muriel/IslandOverlay.java`
- `android/app/src/main/java/io/github/cloverscripts/muriel/MediaControlsPlugin.java` (runtime `VENDOR` / `vendor()` hardware detection, `VIVO_CHANNEL`, `postVivo`, `readVivoAnswer`, `islandState` preserved; package flavor reporting audited by `@updater-and-tests`)
- `mobile/media-controls.js` and `mobile/mobile-ui.js` (runtime `s.vendor === 'vivo'` Origin Island logic and settings)
- `test/media-controls.test.js`, `test/overlay-policy.test.js`, `test/vivo-island.test.js`

## 6. Auto-Updater & `latest.json` Schema Changes

- Canonical Android package ID: `com.valzevox.eclipsemobile`.
- `latest.json` sets `minSupportedVersion: "1.0.0"`, `blocked: []`, and emits `packages.universal` (`url`, `fallbackUrl`, `packageName`, `sha512`, `size`) plus an exact compatibility alias `packages.standard` (`{ ...universalPkg }`) pointing to the same binary, URL, SHA-512, and size. `packages.vivo` is removed, and the manifest step rejects any `*vivo*.apk` in `release-assets/`.
- `src/renderer/ui/update-notifier.js`:
  - Selects `packages.universal` first (falling back to `packages.standard` alias) only for `com.valzevox.eclipsemobile`.
  - Refuses to download or install the Universal APK on legacy `com.spotify.music`, returning a legacy migration notice instead.
  - Fails closed on unknown or mismatched Android package IDs.
  - GitHub Releases API fallback excludes `*vivo*.apk` and returns `packages.universal` + `packages.standard` only.
  - Preserves localized Vietnamese UI strings, `Retry`, `minSupportedVersion || minSupported`, fail-closed SHA-512 and HTTP `206` `Content-Range` checks, HTTPS-only redirect checks, `verifyApk` (`packageName`, `versionCode`, `sameSigner`), and zero `openExternal` fallback.
- Exact test pass summary for updater/integrity tests: targeted suite (`release-hardening`, `updater-integrity`, `android-updater`, `sidestore-source`, `mobile-bridge-startup`, `vector-drawables`) passed **47/47** (`0` fail, `0` skipped, `3216.3589ms`, exit `0`); `@updater-and-tests` suite including `vivo-island`, `media-controls`, `overlay-policy` passed **63/63** (`0` fail, `0` skipped, `4110.1507ms`, exit `0`).

## 7. Release Workflow & Security Hardening

- Preserved all PR #1 hardenings (`cedb509`, `44b4504`, `30ec052`):
  - Top-level `permissions: contents: read`; `contents: write` scoped exclusively to `publish-release`.
  - `draft: true`, `make_latest: 'false'` on release uploads (`softprops/action-gh-release@v2`).
  - Step-scoped signing secrets and `if: always()` decoded keystore cleanup.
  - Early `rel_tag` validation via `.github/validate-release-tag.js` strictly before JDK/build/keystore decode in `build-apk` and `build-ipa`, plus independent validation in `publish-release`.
  - Zero `${{ }}` expression interpolations inside any `run:` block.
  - `npm ci --no-audit --no-fund` across build jobs.
  - SideStore `downloadURL` matches exact packaged IPA filename.
- Added in `release/v1.3.0-prep`: `Prepare Release Notes` validates `TARGET_TAG` via `.github/validate-release-tag.js`, CRLF-normalizes `release_notes_${tag}.md`, fails closed (`exit 1`) when missing or empty for stable `vX.X.X` tags (falling back to `git log` only on `dev-build` with `isDispatch && prerelease`), and writes via random hex delimiter (`NOTES<<EOF_<32hex>`).

## 8. Separate Backup Credential Safety PR Summary

- **Branch:** `fix/backup-credential-safety-v1.3.0` (base `origin/dev` `951c03932a12b2ca6f4bbd1ebe05d1ef0c47e43c`)
- **PR URL:** https://github.com/valzevox/eclipse-mobile/pull/2 (`OPEN`, `base: dev` <- `head: fix/backup-credential-safety-v1.3.0`)
- **Commit SHA:** `76cffc9555e19e8b5023f60aa65738764177614c`
- **Scope:** Exclude `eclipse_listenbrainz_token` (plus legacy `riff_listenbrainz_token` via `fromRiff()`) and confirmed device-bound keys from backup/restore while keeping backup `version: 1` compatibility intact (`eclipse_listenbrainz_token` remains per-profile, not in `profiles-core.js` `DEVICE`, preventing cross-profile token leakage on shared devices).
- **Test summary:** `node --test test/backup-core.test.js test/profiles-core.test.js`: **22 tests | 22 pass | 0 fail | 0 skipped | exit `0`**. Full `npm test` on raw `origin/dev` (without `www/` build or PR #1 fixes): `918` tests | `904` pass | `11` fail | `3` skipped | exit `1` (all 11 failures are pre-existing/unrelated on raw `origin/dev`). Note: GitHub Actions CI will not auto-run on PR #2 until PR #1 (which adds the `dev` trigger to `ci.yml`) merges into `dev`.
- **Note:** PR remains `OPEN` (not merged). Until it merges and is included in the release branch, `release/v1.3.0-prep` still carries the `eclipse_listenbrainz_token` plaintext backup warning documented in `release_notes_v1.3.0.md` and `docs/release/universal-apk-migration-v1.3.0.md`.

## 9. Release Notes Summary & `renderMarkdown()` Compatibility

- **File:** `release_notes_v1.3.0.md` (note: `.gitignore:45` ignores `release-notes-*.md`, not `release_notes_v1.3.0.md`).
- **Source range audited:** `v1.2.0` (`92a1a8d`) -> `origin/dev` (`951c039`, 40 non-merge commits) plus `release/v1.3.0-prep` hardening/Universal APK work, with context vs `v1.1.0` (161 earlier commits in `v1.2.0`).
- **Format compatibility with `src/renderer/ui/update-notifier.js` `renderMarkdown()`:** Uses only `#`-`####` headings, `-` bullets, `**bold**`, `` `code` ``, and bare URLs (`https://github.com/valzevox/eclipse-mobile/compare/v1.2.0...v1.3.0`). Avoids `[text](url)` markdown links, numbered lists, tables, and single-asterisk italics.
- **Branding check:** English-only, zero competitor prose brand names; references `com.spotify.music` strictly as the immutable legacy Vivo package ID for user safety.

## 10. Universal APK & Signing Migration Risk Summary

See `docs/release/universal-apk-migration-v1.3.0.md` for full matrix and step-by-step guide:
- **Path 1 — Legacy Standard (`com.valzevox.eclipsemobile`), same signer:** Eligible for in-place OTA update (`10200 -> 10300`).
- **Path 2 — Legacy Standard (`com.valzevox.eclipsemobile`), new signer:** Rejected by Android signature mismatch and `AppUpdater.sameSigner`; requires Backup -> Uninstall -> Install -> Restore.
- **Path 3 — Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`):** Cross-package boundary cannot update in place; updater blocks Universal APK download on `com.spotify.music`. Requires Backup -> Uninstall -> Install -> Restore.
- **High-visibility data risks:** Multi-profile backup exports active profile only; accounts/sessions, custom CSS/backgrounds, sync links, widgets, permissions, and raw audio files are excluded from JSON backups; Android 11+ Scoped Storage detaches ownership of `Music/Eclipse` files across uninstall/reinstall or package changes (`mobile/shims/store.js:245-247`); `eclipse_listenbrainz_token` plaintext leak caveat until backup PR merges.

## 11. Signing Key Decision & Key Compromise Notice

- `android/app/build.gradle` fails closed with `GradleException` when any required signing input is absent.
- Moving a previously committed keystore into GitHub Secrets does **not** revoke the historical blob in Git history.
- **APK Signature Scheme v3 lineage does NOT revoke compromise:** v3 rotation establishes forward trust without untrusting the old compromised key on un-updated installs.
- **Action required (owner):** Explicitly decide whether to (a) continue with the existing signing key (Path 1 for Standard installs, accepting historical exposure risk) or (b) perform a clean cutover to a new unrelated signing keystore (Path 2 for all Standard installs). No keystore was generated or modified during prep.

## 12. iOS Unsigned IPA & Build Runner Notes

- `.github/workflows/release.yml` builds iOS on `macos-15-intel` (`ce22342`) with `CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""`.
- Both `Eclipse.ipa` and `Eclipse-v1.3.0.ipa` are **unsigned** packages for sideloading via **SideStore**, **AltStore**, or **Sideloadly**.
- `ios/App/App.xcodeproj/project.pbxproj` aligns `MARKETING_VERSION = 1.3.0` and `CURRENT_PROJECT_VERSION = 10300`.
- Physical iOS sideload installation, native OAuth pop-up sign-in, and `.m4a` lyric timing were **not** executed during prep.

## 13. Local Verification Results

- `git status -s` / `git -c core.whitespace=cr-at-eol diff --check`: exit `0` (8 modified tracked files + `release_notes_v1.3.0.md` + `docs/release/`).
- `node --check` across modified/added JS files (`src/renderer/ui/update-notifier.js`, `test/release-hardening.test.js`, `test/updater-integrity.test.js`): all exit `0`.
- YAML `yaml.safe_load` + Git Bash `bash -n` + `${{` scan on `ci.yml` & `release.yml`: `ci.yml` (`YAML_OK=True`, `top_perms={'contents': 'read'}`, 8 `run:` blocks, 0 `${{`, 0 `bash -n` errors), `release.yml` (`YAML_OK=True`, `top_perms={'contents': 'read'}`, 18 `run:` blocks, 0 `${{`, 0 `bash -n` errors), exit `0`.
- Brand / secret scan on all added lines vs `30ec052` plus all 3 new docs (`1336` scanned lines): `SECRET_HITS=0`; `36` legacy/package/path matches verified strictly as immutable `com.spotify.music` package ID refs, existing Java path `io/github/cloverscripts/muriel`, or `riff_listenbrainz_token`/`fromRiff()` legacy key ref (zero competitor prose brand names).
- `node mobile/build.mjs`: `www/ ready`, exit `0`; `www/meta.json` absent (`False`); `www/build-info.js` confirmed `"version": "1.3.0"`, `"channel": "android"`; timestamp-only `src/renderer/build-info.js` churn reverted.
- Targeted tests (`release-hardening`, `updater-integrity`, `android-updater`, `sidestore-source`, `mobile-bridge-startup`, `vector-drawables`): **47 tests | 47 pass | 0 fail | 0 skipped | `3216.3589ms` | exit `0`**.
- Full `npm test` (137 of 137 test files): **950 tests | 947 pass | 0 fail | 3 skipped | `22650.2724ms` | exit `0`**.

## 14. Live GitHub Actions CI Verification

- **Workflow:** `ci.yml` via `workflow_dispatch` on `release/v1.3.0-prep`
- **Run ID / URL:** `PENDING_FINAL_VERIFICATION`
- **CI `npm test` result:** `PENDING_FINAL_VERIFICATION`
- **CI `mobile-bridge-startup.test.js` result:** `PENDING_FINAL_VERIFICATION`
- **Single Universal Android Debug APK (`app-debug.apk`):**
  - Exact built APK count (`=== 1`): `PENDING_FINAL_VERIFICATION`
  - Size (bytes): `PENDING_FINAL_VERIFICATION`
  - SHA-256: `PENDING_FINAL_VERIFICATION`
- **Isolated `:app:validateSigningRelease` fail-closed step:** `PENDING_FINAL_VERIFICATION`

## 15. Unverified Items & Real-Device QA Matrix

All items below are explicitly **UNVERIFIED (pending real-device QA)** or **not executed**:
- Scenario 1: Legacy Standard (`com.valzevox.eclipsemobile`) same-signer -> Universal `v1.3.0` — **UNVERIFIED (pending real-device QA)**
- Scenario 2: Legacy Standard (`com.valzevox.eclipsemobile`) new-signer -> Universal `v1.3.0` — **UNVERIFIED (pending real-device QA)**
- Scenario 3: Legacy Vivo (`com.spotify.music`) -> Universal (`com.valzevox.eclipsemobile`) — **UNVERIFIED (pending real-device QA)**
- Scenario 4: Fresh install of Universal APK (`com.valzevox.eclipsemobile`) — **UNVERIFIED (pending real-device QA)**
- Scenario 5: Vivo / iQOO device running new Universal APK (`VivoIsland` vs `IslandOverlay`) — **UNVERIFIED (pending real-device QA)**
- Scenario 6: Samsung / Xiaomi / Pixel device running new Universal APK — **UNVERIFIED (pending real-device QA)**
- Signed release APK build (`release.yml`): **NOT RUN**
- Draft Release upload, `latest.json` checksum verification, and live updater E2E test: **NOT RUN**
- Physical iOS sideload / SideStore install & sign-in QA: **NOT RUN**
- Real audio listening / visual UI QA: **NOT PERFORMED**

## 16. Remaining Actions Before Publishing `v1.3.0` & Safety Confirmation

### Remaining Actions
1. Owner reviews and approves **PR #1** (`fix/mobile-release-readiness-v1.3.0` -> `dev`).
2. Owner reviews and merges **Backup Credential Safety PR** (`fix/backup-credential-safety-v1.3.0` -> `dev`), then rebase/sync `release/v1.3.0-prep` so the ListenBrainz token exclusion fix lands before release notes drop the warning.
3. Owner decides signing-key strategy (same key vs clean cutover to new key) and updates GitHub Secrets if rotating.
4. Execute and sign off all 6 real-device QA scenarios in `docs/release/universal-apk-migration-v1.3.0.md`.
5. Merge `release/v1.3.0-prep` -> `dev` -> `main`, tag `v1.3.0` strictly, run `release.yml` to produce a **Draft Release**, verify SHA-512 / asset count (no `*vivo*.apk`) / `latest.json` / `sidestore.json` / unsigned IPA / `release_notes_v1.3.0.md`, then manually publish as Latest.

### Safety Confirmation
- `origin/main` untouched: `PENDING_FINAL_VERIFICATION`
- `origin/dev` untouched: `PENDING_FINAL_VERIFICATION`
- PR #1 untouched (`OPEN`, head `30ec052`): `PENDING_FINAL_VERIFICATION`
- `D:\Eclipse\eclipse-mobile` & `D:\Eclipse\eclipse-mobile-remediation-v1.3.0` untouched: `PENDING_FINAL_VERIFICATION`
- Backup PR (`fix/backup-credential-safety-v1.3.0` -> `dev`) `OPEN` (not merged): `PENDING_FINAL_VERIFICATION`
- Zero `v1.3.0` tags and zero Draft Releases on GitHub: `PENDING_FINAL_VERIFICATION`

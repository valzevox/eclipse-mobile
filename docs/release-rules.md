# Auto-Updater & Release Hard Rules (Eclipse Mobile)

1. **Single Universal Android `applicationId` (Canonical)** — `SUPPORTED`
   - Universal APK `applicationId = com.valzevox.eclipsemobile` (`android/app/build.gradle`, flavorless single variant).
   - The legacy `vivo` product flavor and its separate package ID (`com.spotify.music`) are removed starting with `v1.3.0`. Do not reintroduce `flavorDimensions` or `productFlavors` without an explicit architecture decision.
   - Vivo/iQOO runtime hardware detection (`VivoIsland.java`, `MediaControlsPlugin.java` vendor detection, `IslandOverlay.java`, and related JS/UI layers) is preserved in the single Universal APK and activates by device vendor at runtime, not by package ID.

2. **Signing Certificate & Fail-Closed Secrets** — `SUPPORTED` (config) / `ACTION REQUIRED` (separate signing migration gate)
   - Every release APK uses `signingConfigs.release` with `ECLIPSE_KEYSTORE` / `eclipse-release.jks` (`android/app/build.gradle`).
   - Flavorless release tasks (`preReleaseBuild`, `validateSigningRelease`, `packageRelease`, `assembleRelease`, `bundleRelease`) fail closed with `GradleException` when any required signing input is missing.
   - Required GitHub Secrets for `.github/workflows/release.yml` (all **fail-closed**; missing/empty values abort the build with exit code `1` or `GradleException`):
     - `RELEASE_KEYSTORE_BASE64` — base64-encoded release keystore decoded to `android/eclipse-release.jks`.
     - `ECLIPSE_KEYSTORE_PASSWORD` — keystore password.
     - `ECLIPSE_KEY_PASSWORD` — signing key password.
     - `ECLIPSE_KEY_ALIAS` — signing key alias.
   - Zero plaintext password or alias fallbacks are permitted in `android/app/build.gradle` or `.github/workflows/release.yml`. All `secrets.*` mappings remain strictly step-scoped with `if: always()` keystore cleanup and zero `${{ }}` interpolation inside `run:` blocks.
   - Moving a previously committed keystore into GitHub Secrets does **not** revoke the historical blob in Git history. Key rotation (same package ID, new signer) is a separate migration gate from package ID migration (legacy `com.spotify.music` to `com.valzevox.eclipsemobile`); both require owner approval and explicit Backup → Uninstall → Install → Restore guidance before publishing.

3. **`versionCode` & iOS `CURRENT_PROJECT_VERSION` Formula** — `SUPPORTED`
   - Both Android `versionCode` and iOS `CURRENT_PROJECT_VERSION` derive from semantic version: `major * 10000 + minor * 100 + patch` (e.g., `1.3.0` = `10300`).
   - `android/app/build.gradle` fails with `GradleException` if `package.json` version is missing/invalid semver or if `minor >= 100` or `patch >= 100`. `ECLIPSE_VERSION_CODE` is only used if higher than the semver-derived value.
   - `.github/workflows/release.yml` derives `ECLIPSE_VERSION_CODE` (Android) and `CURRENT_PROJECT_VERSION` (iOS) from the same semver formula instead of `github.run_number`.
   - Keep `package.json`, `package-lock.json` (root + `packages[""]`), and `ios/App/App.xcodeproj/project.pbxproj` (`MARKETING_VERSION` / `CURRENT_PROJECT_VERSION`) aligned on every version bump.

4. **Release Tag, Title & Release Notes (`release_notes_vX.Y.Z.md`)** — `SUPPORTED`
   - Production release tag **and** title must strictly be `"v"` + `version` from `package.json` (e.g., `v1.3.0`, no app-name prefix or suffix), validated early in every job via `.github/validate-release-tag.js`.
   - Stable releases (`vX.Y.Z`) **must** provide a non-empty `release_notes_<tag>.md` at the repository root (for example, `release_notes_v1.3.0.md`). `release.yml` fails closed (`exit 1`) if that file is missing or empty and does **not** fall back to `git log HEAD`.
   - Only `workflow_dispatch` with `prerelease=true` and `release_tag=dev-build` may fall back to a concise `git log` summary if `release_notes_dev-build.md` is absent or empty.
   - Releases upload as `draft: true` with `make_latest: 'false'` until the owner verifies artifacts and promotes the release manually.
   - `workflow_dispatch` test builds pass `target_tag` consistently to APKs, IPA, `sidestore.json`, `latest.json`, and GitHub Release.

5. **Updater Endpoint, Integrity & `latest.json` Schema** — `SUPPORTED`
   - `update-notifier.js` fetches `releases/latest/download/latest.json`, falls back to GitHub API `releases/latest`, and compares semver.
   - `latest.json` includes `version`, `versionCode`, `minSupportedVersion`, `releaseDate`, `page`, `notes`, `blocked`, and `packages`:
     - `packages.universal` (canonical): `packageName: "com.valzevox.eclipsemobile"`, `url: .../Eclipse.apk`, `fallbackUrl: .../Eclipse-vX.Y.Z.apk`, `sha512` (Base64), and non-zero `size`.
     - `packages.standard` (compatibility alias): exact copy of `packages.universal` pointing to the same binary, URL, `fallbackUrl`, `sha512`, and `size`.
     - `packages.vivo` is **removed** and must never be emitted by `release.yml`.
   - Pre-releases (`dev-build`) are never returned as `latest`.
   - Android APK downloads/installs must pass fail-closed SHA-512 verification, HTTPS-only URLs (including redirects), HTTP `200`/`206` `Content-Range` checks, and `verifyApk` (`packageName`, `versionCode`, `sameSigner`).
   - Legacy `com.spotify.music` installs must never be offered or allowed to download the Universal `com.valzevox.eclipsemobile` APK; they must be directed to the migration guide for Backup → Uninstall → Install → Restore.

6. **Single Universal APK Asset Names & Build Assertions** — `SUPPORTED`
   - Both `ci.yml` and `release.yml` assert an **exact count of 1** built Android APK (excluding `androidTest`) and reject any `*vivo*` or `*standard*` flavor APK paths.
   - `ci.yml` verifies `app-debug.apk` and checks that `:app:validateSigningRelease --no-daemon` fails closed without secrets.
   - `release.yml` verifies the single signed release APK, rejects `*unsigned*`, copies it to both `Eclipse.apk` and `Eclipse-vX.Y.Z.apk`, and verifies identical SHA-256/SHA-512 and non-zero byte size in both packaging and `latest.json` generation.
   - `Eclipse-vivo.apk` and `Eclipse-vX.Y.Z-vivo.apk` must never be emitted or uploaded.
   - SideStore / AltStore exact IPA filename and metadata generation remain unchanged.

7. **Manual Workflow Dispatch** — `SUPPORTED`
   - `ci.yml` supports `workflow_dispatch` so release-prep branches can run full Android Gradle CI without modifying `main` or `dev`.
   - When running `release.yml` manually for testing: ALWAYS set `prerelease=true` and `release_tag=dev-build`. Running with `prerelease=false` publishes a non-prerelease build once promoted from draft.

8. **Feature PR Isolation & Migration Gates** — `SUPPORTED`
   - Feature PRs must NOT modify: `update-notifier.js`, `.github/workflows/release.yml`, Android `applicationId`/signing config, or `MediaControlsPlugin.downloadAndInstall` / `installApk` unless explicitly authorized for a release-hardening PR.
   - Signing key cutover (`com.valzevox.eclipsemobile` old signer vs new signer) and package ID migration (legacy `com.spotify.music` vs Universal `com.valzevox.eclipsemobile`) are independent release gates and must both pass owner sign-off and real-device migration QA before publishing a stable release.

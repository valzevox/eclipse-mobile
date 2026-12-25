# Auto-Updater & Release Hard Rules (Eclipse Mobile)

1. **`applicationId` (Immutable)** — `SUPPORTED`
   - `standard = com.valzevox.eclipsemobile` (`android/app/build.gradle`)
   - `vivo = com.spotify.music` (`android/app/build.gradle`)
   - Never change these IDs.

2. **Signing Certificate & Fail-Closed Secrets** — `SUPPORTED` (config) / `ACTION REQUIRED` (key rotation decision)
   - Every release APK uses `signingConfigs.release` with `ECLIPSE_KEYSTORE` / `eclipse-release.jks` (`android/app/build.gradle`).
   - Required GitHub Secrets for `.github/workflows/release.yml` (all **fail-closed**; missing/empty values abort the build with exit code `1` or `GradleException`):
     - `RELEASE_KEYSTORE_BASE64` — base64-encoded release keystore decoded to `android/eclipse-release.jks`.
     - `ECLIPSE_KEYSTORE_PASSWORD` — keystore password.
     - `ECLIPSE_KEY_PASSWORD` — signing key password.
     - `ECLIPSE_KEY_ALIAS` — signing key alias.
   - Zero plaintext password or alias fallbacks are permitted in `android/app/build.gradle` or `.github/workflows/release.yml`.
   - Note: Moving a previously committed keystore into GitHub Secrets does **not** revoke the historical blob in Git history. Key rotation requires an explicit migration plan (see owner approval before generating a new keystore).

3. **`versionCode` & iOS `CURRENT_PROJECT_VERSION` Formula** — `SUPPORTED`
   - Both Android `versionCode` and iOS `CURRENT_PROJECT_VERSION` derive from semantic version: `major * 10000 + minor * 100 + patch` (e.g., `1.3.0` = `10300`).
   - `android/app/build.gradle` fails with `GradleException` if `package.json` version is missing/invalid semver or if `minor >= 100` or `patch >= 100`. `ECLIPSE_VERSION_CODE` is only used if higher than the semver-derived value.
   - `.github/workflows/release.yml` derives `ECLIPSE_VERSION_CODE` (Android) and `CURRENT_PROJECT_VERSION` (iOS) from the same semver formula instead of `github.run_number`.
   - Keep `package.json`, `package-lock.json` (root + `packages[""]`), and `ios/App/App.xcodeproj/project.pbxproj` (`MARKETING_VERSION` / `CURRENT_PROJECT_VERSION`) aligned on every version bump.

4. **Release Tag & Title Format** — `SUPPORTED`
   - Production release tag **and** title must strictly be `"v"` + `version` from `package.json` (e.g., `v1.3.0`, no app-name prefix or suffix).
   - `workflow_dispatch` test builds pass `target_tag` consistently to APKs, IPA, `sidestore.json`, `latest.json`, and GitHub Release.

5. **Updater Endpoint, Integrity & Semver** — `SUPPORTED`
   - `update-notifier.js` fetches `releases/latest/download/latest.json`, falls back to GitHub API `releases/latest`, and compares semver.
   - `latest.json` includes `version`, `versionCode`, `minSupportedVersion`, `releaseDate`, `page`, `notes`, `blocked`, and `packages.{standard,vivo}` with `sha512` (Base64) and non-zero `size`.
   - Pre-releases (`dev-build`) are never returned as `latest`.
   - Android APK downloads/installs must pass fail-closed SHA-512 verification, HTTPS-only URLs (including redirects), HTTP `200`/`206` `Content-Range` checks, and `verifyApk` (`packageName`, `versionCode`, `sameSigner`).

6. **Flavor-Based APK Selection & Asset Names** — `SUPPORTED`
   - Updater selects APK by installed `packageName` (`standard` vs `vivo`).
   - Asset names `Eclipse.apk`, `Eclipse-vivo.apk`, `Eclipse-vX.Y.Z.apk`, `Eclipse-vX.Y.Z-vivo.apk` must not be changed.

7. **Manual `release.yml` Dispatch** — `SUPPORTED`
   - When running `release.yml` manually for testing: ALWAYS set `prerelease=true` and `release_tag=dev-build`.
   - Running with `prerelease=false` publishes a dev build to all users.

8. **Feature PR Isolation** — `SUPPORTED`
   - Feature PRs must NOT modify: `update-notifier.js`, `.github/workflows/release.yml`, product flavors, signing config, or `MediaControlsPlugin.downloadAndInstall` / `installApk` unless explicitly authorized for a release-hardening PR.

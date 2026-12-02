# Auto-Updater & Release Hard Rules (Eclipse Mobile)

1. **`applicationId` (Immutable)** — `SUPPORTED`
   - `standard = com.valzevox.eclipsemobile` (`android/app/build.gradle:7`)
   - `vivo = com.spotify.music` (`android/app/build.gradle:48`)
   - Never change these IDs.

2. **Signing Certificate** — `SUPPORTED` (config) / `UNPROVEN` (secret fingerprint)
   - Every release APK uses `signingConfigs.release` with `ECLIPSE_KEYSTORE` / `eclipse-release.jks` (`android/app/build.gradle:26-34, 61`).
   - Required SHA-256 fingerprint: `52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8` (matches v1.1.0; stored in GitHub Secrets). Never change keystore, alias, or `signingConfig`.

3. **`versionCode` Formula** — `SUPPORTED`
   - `versionCode = max(ECLIPSE_VERSION_CODE (github.run_number), major*10000 + minor*100 + patch)` (`android/app/build.gradle:11-15`, `.github/workflows/release.yml:68`).
   - `v1.1.0` = `10100` (`package.json:3`, `android/app/build.gradle:11-13`). New releases must bump `version` in `package.json`, keeping `minor < 100` and `patch < 100`.

4. **Release Tag Format** — `SUPPORTED`
   - Release tag must be `"v"` + `version` from `package.json` (e.g. `v1.1.0`).

5. **Updater Endpoint & Semver** — `SUPPORTED`
   - `update-notifier.js` fetches `releases/latest/download/latest.json` (`update-notifier.js:242`), falls back to GitHub API `releases/latest` (`update-notifier.js:263`), and compares semver.
   - Pre-releases (`dev-build`) are never returned as `latest`.

6. **Flavor-Based APK Selection & Asset Names** — `SUPPORTED`
   - Updater selects APK by installed `packageName` (`standard` vs `vivo`) (`update-notifier.js:63-72, 99-118, 141-158`).
   - Asset names `Eclipse.apk`, `Eclipse-vivo.apk`, `Eclipse-vX.Y.Z.apk`, `Eclipse-vX.Y.Z-vivo.apk` must not be changed (`.github/workflows/release.yml:102, 107, 234, 241`; `update-notifier.js:145-147, 158, 280, 292, 296-298`).

7. **Manual `release.yml` Dispatch** — `SUPPORTED`
   - When running `release.yml` manually for testing: ALWAYS set `prerelease=true` and `release_tag=dev-build` (`.github/workflows/release.yml:9-17, 260-268, 301`).
   - Running with `prerelease=false` publishes a dev build to all users.

8. **Feature PR Isolation** — `SUPPORTED`
   - Feature PRs must NOT modify: `update-notifier.js`, `.github/workflows/release.yml`, product flavors, signing config, or `MediaControlsPlugin.downloadAndInstall` / `installApk`.

9. **Known Bugs (Separate PR Only, Do Not Bundle)** — `SUPPORTED`
   - `latest.json` writes `minSupportedVersion` (`.github/workflows/release.yml:228`) while client reads `minSupported` (`update-notifier.js:536`).
   - `latest.json` lacks `notes` / `page` fields (`.github/workflows/release.yml:220-248`, `update-notifier.js:567`).
   - `setStatus` uses `textContent` with `&bull;` (`update-notifier.js:481-483, 585`).

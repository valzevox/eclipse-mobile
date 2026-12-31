# Auto-Updater & Release Hard Rules (Eclipse Mobile)

1. **Single Universal Android `applicationId` (Canonical)** — `SUPPORTED`
   - Universal APK `applicationId = com.valzevox.eclipsemobile` (`android/app/build.gradle`, flavorless single variant).
   - The legacy `vivo` product flavor and its separate package ID (`com.spotify.music`) are removed starting with `v1.3.0`. Do not reintroduce `flavorDimensions` or `productFlavors` without an explicit architecture decision.
   - Vivo/iQOO runtime hardware detection (`VivoIsland.java`, `MediaControlsPlugin.java` vendor detection, `IslandOverlay.java`, and related JS/UI layers) is preserved in the single Universal APK and activates by device vendor at runtime, not by package ID. `MediaControlsPlugin.islandState()` reports `"universal"` for `com.valzevox.eclipsemobile`, `"legacy-vivo"` for `com.spotify.music`, and `"unknown"` otherwise.

2. **Signing Certificate & Fail-Closed Secrets** — `SUPPORTED` (config) / `ACTION REQUIRED` (owner signing rotation gate)
   - Every release APK uses `signingConfigs.release` with `ECLIPSE_KEYSTORE` / `eclipse-release.jks` (`android/app/build.gradle`).
   - Flavorless release tasks (`preReleaseBuild`, `validateSigningRelease`, `packageRelease`, `assembleRelease`, `bundleRelease`) fail closed with `GradleException` when any required signing input is missing.
   - Required GitHub **Environment** secrets for `mobile-signing` (shared by `.github/workflows/dev-build.yml` on `branch: dev` and `.github/workflows/release.yml` on `tag: v*`; **no** repository-level fallback; all **fail-closed** — missing/empty values abort the build with exit code `1` or `GradleException`):
     - `RELEASE_KEYSTORE_BASE64` — base64-encoded release keystore decoded to `android/eclipse-release.jks`.
     - `ECLIPSE_KEYSTORE_PASSWORD` — keystore password.
     - `ECLIPSE_KEY_PASSWORD` — signing key password.
     - `ECLIPSE_KEY_ALIAS` — signing key alias.
   - Only `build-apk` in `.github/workflows/dev-build.yml` (`refs/heads/dev` only) and `build-apk` in `.github/workflows/release.yml` (tag-push-only `v*` from `origin/main`) may reference `environment: mobile-signing`. `preflight`, `build-ipa`, `publish-release`, `publish-dev-release`, `ci.yml`, `integration.yml`, and `ios-preview.yml` must never reference `mobile-signing` or signing secrets.
   - Release APK verification pins the exact production signing certificate SHA-256 (`37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`), rejects `CN=Android Debug`, rejects the compromised historical certificate (`52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8`), and fails on missing, multiple, or malformed digests.
   - Zero plaintext password or alias fallbacks are permitted in `android/app/build.gradle` or `.github/workflows/release.yml`. All `secrets.*` mappings remain strictly step-scoped with `if: always()` keystore cleanup and zero `${{ }}` interpolation inside `run:` blocks.
   - Moving a previously committed keystore into GitHub Secrets does **not** revoke the historical blob in Git history. Key rotation (same package ID, new signer) is a separate migration gate from package ID migration (legacy `com.spotify.music` to `com.valzevox.eclipsemobile`); both require owner approval and explicit Backup → Uninstall → Install → Restore guidance before publishing.

3. **`versionCode` & iOS `CURRENT_PROJECT_VERSION` Formula** — `SUPPORTED`
   - Both Android `versionCode` and iOS `CURRENT_PROJECT_VERSION` derive from semantic version: `major * 10000 + minor * 100 + patch` (e.g., `1.3.0` = `10300`, `1.3.1` = `10301`).
   - `android/app/build.gradle` fails with `GradleException` if `package.json` version is missing/invalid semver or if `minor >= 100` or `patch >= 100`. `ECLIPSE_VERSION_CODE` is only used if higher than the semver-derived value.
   - `.github/workflows/release.yml` derives `ECLIPSE_VERSION_CODE` (Android) and `CURRENT_PROJECT_VERSION` (iOS) from the same semver formula instead of `github.run_number`.
   - Keep `package.json`, `package-lock.json` (root + `packages[""]`), and `ios/App/App.xcodeproj/project.pbxproj` (`MARKETING_VERSION` / `CURRENT_PROJECT_VERSION`) aligned on every version bump.

4. **Main-Only Draft Release Source Policy, Tag & Release Notes** — `SUPPORTED`
   - Production release tag **and** title must strictly be `"v"` + `version` from `package.json` (e.g., `v1.3.0`, matching `/^v[0-9]+\.[0-9]+\.[0-9]+$/`, no app-name prefix or suffix).
   - **Strictly tag-push-only from `main` (zero `workflow_dispatch`, `workflow_call`, `schedule`, branch-push, or pull-request triggers):**
     - Only a **`push` of a stable tag `vX.Y.Z`** that is **reachable from `origin/main`** (`git merge-base --is-ancestor "$GITHUB_SHA" origin/main`), **matches `package.json`** (`tag === "v" + pkg.version`), and has matching semver-derived Android `versionCode` / iOS `CURRENT_PROJECT_VERSION` (`10300` for `1.3.0`) is eligible to run `.github/workflows/release.yml`.
     - `validateReleaseSource()` rejects `workflow_dispatch` on all refs (including `dev` and `main`).
     - A dedicated `preflight` job (zero `environment`, zero `secrets`, `contents: read`) checks out with `fetch-depth: 0`, runs `git fetch --no-tags origin +refs/heads/main:refs/remotes/origin/main`, and runs `node .github/validate-release-tag.js` (`VALIDATE_MODE: source`, `REQUIRE_RELEASE_NOTES: 'true'`) **before** `build-apk` (`needs: [preflight]`, `environment: mobile-signing`) or `build-ipa` (`needs: [preflight]`, unsigned, zero `environment`, zero `secrets`) may start. `build-apk`, `build-ipa`, and `publish-release` also re-validate independently (`concurrency: { group: mobile-release-${{ github.event_name }}-${{ github.ref }}, cancel-in-progress: false }`) and decode the keystore (`umask 077`) only after validation passes.
     - `build-ipa` validates the unsigned IPA with `unzip -t`, exact-1 `.app` under `Payload/`, `Info.plist` (`CFBundleIdentifier`, `CFBundleShortVersionString`, `CFBundleVersion`, `MinimumOSVersion` matching `IPHONEOS_DEPLOYMENT_TARGET` `16.2`), zero `_CodeSignature` / `embedded.mobileprovision` / `.p12` / `.xcarchive`, and confirms `codesign --verify --strict` fails as expected for an unsigned artifact. SideStore metadata derives `buildVersion` deterministically from `parseSemver(pkgVersion).versionCode` (never `github.run_number`).
   - **Mandatory release notes (`release_notes_<tag>.md`):** Stable releases (`vX.Y.Z`) **must** provide a non-empty regular file (no symlink) `release_notes_<tag>.md` at the repository root (for example, `release_notes_v1.3.0.md`). All 4 jobs verify it before JDK/install/secrets/builds via `validateReleaseNotesFile()`, and `Prepare Release Notes` and `Generate Auto-Updater latest.json Manifest` fail closed (`exit 1`) when missing or empty and re-verify `origin/main` ancestry.
   - **Draft-only uploads (stable tags):** `softprops/action-gh-release@v2` uploads strictly with `draft: true`, `make_latest: 'false'`, and hardcoded `prerelease: false` until the owner verifies artifacts and promotes the release manually.
   - Top-level workflow permissions remain `contents: read`; `contents: write` is scoped exclusively to `publish-release` (no `environment`, no `secrets`).

5. **Updater Endpoint, Integrity & `latest.json` Schema** — `SUPPORTED`
   - `update-notifier.js` fetches `releases/latest/download/latest.json`, falls back to GitHub API `releases/latest`, and compares semver.
   - `latest.json` validates `GITHUB_REPOSITORY` format, enforces non-empty `notes` identical to the Draft Release body, sets `minSupportedVersion`, `releaseDate`, `page`, `blocked`, and emits `packages`:
     - `packages.universal` (canonical): `packageName: "com.valzevox.eclipsemobile"`, `url: .../Eclipse.apk`, `fallbackUrl: .../Eclipse-vX.Y.Z.apk`, `sha512` (Base64, 64-byte decoded), and non-zero `size`.
     - `packages.standard`, **always the first entry**: package name and the website with the steps (`https://eclipse-player.vercel.app/?update=1`), no APK. Apps up to `v1.2.x` take the first entry; they carry the old signing key, so the APK can never go over them (`v1.3.1`). `v1.3.0` and newer read `packages.universal`.
     - `packages.vivo` is **removed** and must never be emitted by `release.yml` or selected by `update-notifier.js`.
   - Pre-releases are never returned as `latest`.
   - Android APK downloads/installs must pass fail-closed Base64 SHA-512 verification, exact byte-size checks, HTTPS-only URLs (including redirect hops up to `MAX_REDIRECTS = 5` and post-loop protocol check), HTTP `200`/`206` `Content-Range` checks, and `verifyApk` (`packageName`, `versionCode`, null-safe `sameSigner`).
   - Legacy `com.spotify.music` installs must never be offered or allowed to download the Universal `com.valzevox.eclipsemobile` APK (even when blocked or mandatory); they receive migration guidance for Backup → Uninstall → Install → Restore. Unknown/missing Android package IDs fail closed.

6. **Single Universal APK Asset Names, Build Assertions & CI Metadata Gate** — `SUPPORTED`
   - Both `ci.yml` and `release.yml` assert an **exact count of 1** built Android APK (excluding `androidTest`) and reject any `*vivo*` or `*standard*` flavor APK paths.
   - `ci.yml` verifies `app-debug.apk`, runs **`Inspect Debug APK Metadata`** immediately after building (locating `aapt2`/`aapt` in `$ANDROID_HOME`/`$ANDROID_SDK_ROOT` `build-tools` or `PATH`, with `apkanalyzer` fallback; failing loudly if missing or unreadable), asserts exact `packageName === 'com.valzevox.eclipsemobile'`, `versionCode === maj*10000+min*100+pat` derived dynamically from `package.json`, and `versionName === pkg.version`, and confirms `:app:validateSigningRelease --no-daemon` fails closed without signing secrets.
   - `release.yml` verifies the single signed release APK (case-insensitive rejection of `vivo`/`standard`, rejects `*unsigned*` and `*debug*`, requires `*release*.apk`), copies it to both `Eclipse.apk` and `Eclipse-vX.Y.Z.apk`, verifies identical SHA-256, SHA-512, and non-zero byte size (and exact allowlist of `.apk` files in `release-assets/` during `latest.json` generation), and runs **`Inspect Release APK Metadata`** before artifact upload using exact-boundary Node regexes (`packageName === 'com.valzevox.eclipsemobile'`, `versionCode`, `versionName` via `parseSemver()`) plus `apksigner verify` and rejection of `CN=Android Debug` certificates.
   - `Eclipse-vivo.apk` and `Eclipse-vX.Y.Z-vivo.apk` must never be emitted or uploaded.
   - SideStore / AltStore exact IPA filename and metadata generation remain unchanged (`.github/sidestore-source.js`).

7. **Backup Credential Safety Invariant (PR #2)** — `SUPPORTED`
   - `src/renderer/features/backup-core.js` `NEVER` must exclude:
     - Credential and link keys: `eclipse_listenbrainz_token` (also strips legacy mapped `riff_listenbrainz_token` into `skipped` via `fromRiff()` on restore), `eclipse_secret_*`, `eclipse_lastfm_(?!enabled$)`, `eclipse_sync_*`, `eclipse_profiles?(?:_|$)`, `eclipse_p:`.
     - Device-bound and installation-specific state: `eclipse_custom_css*`, `eclipse_bg_(?:url|vpath)`, `eclipse_banner_media`, `eclipse_debug_log`, `eclipse_exit_reports`, `eclipse_installed_(?:flavor|asset_pattern)`, `eclipse_downloaded_tracks`, `eclipse_cached_tracks`, `eclipse_first_launch_*`, `eclipse_perm_intro_done`, `eclipse_island_(?:asked|refused_seen)`, `eclipse_durable_v1`, `eclipse_idb_migrated_v1`, `eclipse_accounts_synced_at`, `eclipse_yt_after_switch`.
   - `eclipse_listenbrainz_token` must remain **per-profile** (never added to `DEVICE` in `src/renderer/features/profiles-core.js`) so scrobble tokens never leak across profiles on a shared device. Only truly device-bound keys (`eclipse_exit_reports`, `eclipse_installed_flavor`, `eclipse_installed_asset_pattern`, `eclipse_durable_v1`, `eclipse_idb_migrated_v1`) belong in `DEVICE`.
   - Backup `version: 1` compatibility, valid playlist/favorite/history/settings restoration, and `keepOnRestore()` preservation of excluded keys must stay green in `test/backup-core.test.js` and `test/profiles-core.test.js`.

8. **Manual Workflow Dispatch** — `SUPPORTED`
   - `ci.yml` supports `workflow_dispatch` so release-prep branches can run full Node and Android Gradle CI (including APK metadata verification and fail-closed release signing check) without modifying `main` or `dev`.
   - `release.yml` has **no** `workflow_dispatch`, `workflow_call`, `schedule`, branch-push, or pull-request triggers. Development Pre-releases use the separate `.github/workflows/dev-build.yml` (`workflow_dispatch`, `refs/heads/dev` only, `prerelease: true`, `make_latest: 'false'`, separate `dev-latest.json` / `dev-sidestore.json`). Non-signing testing uses `ci.yml` (`assembleDebug`) or `.github/workflows/ios-preview.yml` (manual unsigned IPA).

9. **Feature PR Isolation & Migration Gates** — `SUPPORTED`
   - Feature PRs must NOT modify: `update-notifier.js`, `.github/workflows/release.yml`, `.github/validate-release-tag.js`, Android `applicationId`/signing config, `MediaControlsPlugin.startUpdate` / `installApk`, or `backup-core.js` credential exclusions unless explicitly authorized for a release-hardening PR.
   - Signing key cutover (`com.valzevox.eclipsemobile` old signer vs new signer) and package ID migration (legacy `com.spotify.music` vs Universal `com.valzevox.eclipsemobile`) are independent release gates and must both pass owner sign-off, security remediation (**P0/P1**), and real-device migration QA before publishing a stable release.

10. **Branches: only `dev` and `main` stay**
   - Every change starts on a branch of its own, made from the newest `dev` (`feat/...`, `fix/...`, `docs/...`).
   - Test it there. Only when it works, open a pull request into `dev`; merge it when CI is green and there are no conflicts.
   - Delete the branch right after the merge. Before deleting, check that `git rev-list --count origin/dev..origin/<branch>` is `0`; a branch that still has commits of its own is not deleted.
   - `main` gets changes only from `dev`: when `dev` holds everything for a release and has been tested as a whole, open one pull request `dev` -> `main`. A person other than its author approves it; merge with a merge commit, never squash.

11. **Check the update itself, thoroughly, before every release**
   - Test from the APK people really have: download the published previous version **and** the oldest one still in use from GitHub Releases, install it, and update from there. A debug build says nothing about signing keys.
   - Check and write down each time: the certificate of the installed and of the new APK (`apksigner verify --print-certs`), the package name, `versionCode` strictly higher, SHA-512 and size in `latest.json` against the real file, and what `latest.json` makes **each older version** do. An installed app cannot be changed any more; `latest.json` is all it reads.
   - The update has to end with the new version open and the playlists, favorites, history and settings still there.
   - If the update cannot go over the installed app (another key or package name): save the data first, open the website, remove the old app, install, get the data back (`src/renderer/features/move-data.js`). Never offer "Try again" for it, never remove the old app before the file is saved, never put sign-ins in the file.
   - Changing the signing key or the package name again is a decision of the owner, with this way tested first.
   - What was not tested on a real phone is said so in the pull request.

12. **Severe error in a published version: hotfix at once**
   - Severe: the app does not start, does not play, cannot be updated, loses data, or is not safe.
   - Always prepare a **draft release of a new version** right away (next patch number, for example `v1.3.1`). Do not wait for other work and put nothing else into it.
   - Branch `fix/...` from the newest `dev`, a test for the error, pull request into `dev`, then `dev` -> `main`, tag, draft. Rules 4, 10 and 11 stay in force: a person approves, the owner publishes.
   - Tag and title stay exactly `vX.Y.Z`. The word **Hotfix** stands in the first line of the description, with what went wrong, what is fixed and what people have to do.
   - Never change the files of a published release. If the broken version must not be used, add it to `blocked` in the new `latest.json`.
   - Publish with "Set as the latest release", then look at `releases/latest/download/latest.json` and update once from an older version.

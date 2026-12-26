# Eclipse Mobile v1.3.0 — Unsigned iOS Preview Build Guide

> **Purpose:** Operator and tester guide for building, downloading, verifying, and sideloading an unsigned preview `.ipa` of Eclipse Mobile (`v1.3.0`) via GitHub Actions (`.github/workflows/ios-preview.yml`).
> **Status:** `.github/workflows/ios-preview.yml` authored on `feat/ios-preview-workflow-v1.3.0`. Preview execution on GitHub-hosted macOS is **`PENDING_PROMOTION_TO_MAIN`**, and physical iPhone installation/runtime QA is **`UNVERIFIED`**.
> **Important:** Preview builds are unsigned sideloading artifacts only. They are **not** App Store or TestFlight builds and do **not** create tags or GitHub Releases.

---

## 1. How to Run `Eclipse iOS Preview` in GitHub Actions

> **GitHub Actions `workflow_dispatch` Visibility Rule:** GitHub Actions only shows a `workflow_dispatch` workflow in the repository's **Actions** tab and allows manual dispatch after `.github/workflows/ios-preview.yml` has been merged onto the repository's default branch (`main`). While the file exists only on `feat/ios-preview-workflow-v1.3.0` or `dev`, it will **not** appear in the Actions UI for manual runs. Promotion order is strictly: `feat/ios-preview-workflow-v1.3.0` -> `dev` -> `main`.

Once `.github/workflows/ios-preview.yml` is present on `main`:

1. Open `https://github.com/valzevox/eclipse-mobile/actions` in GitHub.
2. Select **Eclipse iOS Preview** in the left workflow list (`.github/workflows/ios-preview.yml`).
3. Click **Run workflow**.
4. In the **Use workflow from** dropdown, choose either **`main`** or **`dev`** (see Section 2).
5. Confirm no extra inputs are required, then click **Run workflow**.
6. Wait for the single job **`build-ios-preview`** on `macos-15-intel` (`timeout-minutes: 45`) to finish, and review the generated **Job Summary** (`GITHUB_STEP_SUMMARY`) for the macOS version, Xcode version, runner architecture, Node/npm versions, commit SHA, run number, IPA file size, SHA-256 digest, and unsigned verification status.

---

## 2. Branch Selection Policy (`main` or `dev` Only)

| Selected Ref | Accepted? | Reason |
| :--- | :---: | :--- |
| `refs/heads/main` (`main`) | **Yes** | Builds the promoted production baseline on `main` without signing secrets or release publishing. |
| `refs/heads/dev` (`dev`) | **Yes** | Builds the integration branch for pre-promotion preview testing on real iOS devices. |
| `refs/tags/*` (e.g. `v1.3.0`) | **No (rejected)** | Tags belong to `.github/workflows/release.yml` (push-triggered Draft Release pipeline), not manual preview runs. |
| Feature/fix/docs branches (e.g. `feat/ios-preview-workflow-v1.3.0`) | **No (rejected)** | Fails fast in the first step before checkout, Node setup, `npm ci`, or Xcode compilation. |

Enforcement details:
- Trigger is strictly `on: workflow_dispatch` (no `push`, `pull_request`, or `schedule` triggers).
- The first step checks `EVENT_NAME == 'workflow_dispatch'` and `REF` strictly equal to `refs/heads/main` or `refs/heads/dev` via step-scoped `env:` variables (zero `${{ }}` interpolation inside `run:` scripts), exiting `1` immediately on any other ref.
- Checkout pins explicitly to `${{ github.sha }}` with `persist-credentials: false`, keeping every preview run tied to one exact commit SHA.

---

## 3. How to Download the `eclipse-ios-preview` Artifact

### Option A — GitHub Web UI
1. Open the completed **Eclipse iOS Preview** workflow run.
2. Scroll to the **Artifacts** section at the bottom of the run summary.
3. Click **`eclipse-ios-preview`** to download the ZIP archive.
4. Extract the ZIP archive locally to obtain **`Eclipse-iOS-preview-1.3.0.ipa`**.

### Option B — GitHub CLI (`gh`)
Replace `<RUN_ID>` with the actual completed workflow run ID from the Actions URL:

```bash
gh run download <RUN_ID> --repo valzevox/eclipse-mobile --name eclipse-ios-preview --dir ./ios-preview-out
ls -lh ./ios-preview-out/
```

Note: GitHub Actions wraps uploaded files inside a `.zip` when downloading from the web UI; `gh run download` extracts the artifact directory automatically so `Eclipse-iOS-preview-1.3.0.ipa` is immediately readable.

---

## 4. Why the Preview IPA Is Unsigned

The `build-ios-preview` job compiles strictly unsigned using:

- `CODE_SIGNING_ALLOWED=NO`
- `CODE_SIGNING_REQUIRED=NO`
- `CODE_SIGN_IDENTITY=""`

Reasons:
- **Zero Apple certificates or provisioning profiles:** No Apple Distribution certificate, Development certificate, `.p12`, or `.mobileprovision` is stored in GitHub Secrets or embedded in the repository.
- **Zero production secrets:** `.github/workflows/ios-preview.yml` contains zero `${{ secrets.* }}` references and runs with top-level read-only `permissions: contents: read`.
- **Fail-closed unsigned verification:** Before packaging, the workflow verifies `App.app/_CodeSignature` and `App.app/embedded.mobileprovision` are absent, runs `codesign -dv --verbose=2` for inspection, asserts `codesign --verify --strict` fails (unsigned), scans `App.app` for stray `*.mobileprovision`, `*.p12`, or `*.xcarchive` files, and after packaging verifies `unzip -t`, `zipinfo -1` (`Payload/App.app/Info.plist` present, no forbidden extensions or `Payload/App.app/_CodeSignature`), and `Info.plist` metadata via `plutil`.
- **Safe community/contributor preview:** Anyone authorized to trigger the workflow can produce an inspectable `.ipa` from `main` or `dev` without exposing signing material.

Because iOS refuses to execute unsigned binaries, **you must re-sign the `.ipa` locally** with your own Apple ID (or signing team) during sideloading.

---

## 5. How to Import into SideStore / AltStore for Re-Signing & Sideloading

> **Verification Status:** Physical iPhone installation and runtime testing of `Eclipse-iOS-preview-1.3.0.ipa` via SideStore / AltStore are currently **`UNVERIFIED`**.

### Prerequisites
- An iPhone running **iOS 16.2 or newer** (`IPHONEOS_DEPLOYMENT_TARGET = 16.2` in `ios/App/App.xcodeproj/project.pbxproj`).
- SideStore or AltStore already installed, paired, and refreshing properly on the device.
- An Apple ID signed into SideStore / AltStore for local re-signing.
- Downloaded and extracted `Eclipse-iOS-preview-1.3.0.ipa` saved to the iPhone **Files** app (iCloud Drive or **On My iPhone**).

### Import Steps
1. Open **SideStore** (or **AltStore**) on your iPhone.
2. Go to **My Apps**.
3. Tap the **`+`** button in the top-left corner.
4. Select **`Eclipse-iOS-preview-1.3.0.ipa`** from the **Files** picker.
5. When prompted about app extensions (such as `LyricsWidget` / `com.valzevox.eclipsemobile.LyricsWidget`), choose whether to **Keep App Extensions** or **Remove App Extensions**:
   - **Paid Apple Developer Account:** Keeping extensions is supported after automatic re-signing and provisioning.
   - **Free Apple ID (Personal Team):** Free accounts have a **3 active app limit** (including SideStore/AltStore itself) and a **10 App IDs per 7 days** limit. Keeping `LyricsWidget` consumes an additional App ID (`com.valzevox.eclipsemobile.LyricsWidget`) and may fail if entitlements or App Groups are unavailable; removing extensions is the standard fallback for free-tier sideloading.
6. Wait for SideStore / AltStore to re-sign and install **Eclipse**.
7. If prompted on iOS, trust your Apple ID profile under **Settings -> General -> VPN & Device Management**, and enable **Developer Mode** under **Settings -> Privacy & Security -> Developer Mode** (if not already enabled).
8. Refresh the app **before every 7-day expiry** when using a free Apple ID (SideStore supports on-device refresh over its configured VPN/pairing setup; AltStore refreshes via AltServer on the same network or USB).

Note: Preview runs do **not** publish a `sidestore.json` source feed; import the `.ipa` file manually.

---

## 6. Why This Build Is NOT App Store or TestFlight-Ready

This preview `.ipa` must **never** be uploaded to App Store Connect, submitted for App Store Review, or distributed through TestFlight:

- **No Apple Distribution signature:** Built with `CODE_SIGNING_ALLOWED=NO`, `CODE_SIGNING_REQUIRED=NO`, and empty `CODE_SIGN_IDENTITY`.
- **No provisioning profile or validated entitlements:** No App Store / Ad Hoc / Development `.mobileprovision` is embedded, and Live Activities (`NSSupportsLiveActivities = true`) plus WidgetKit (`com.valzevox.eclipsemobile.LyricsWidget`) are not signed against a registered Apple Developer team.
- **Direct `.app` zip instead of signed `.xcarchive`:** Packaged via `Payload/App.app` + `zip`, not `xcodebuild archive` + `xcodebuild -exportArchive` with `ExportOptions.plist`.
- **No App Store Connect / TestFlight pipeline:** Zero upload, TestFlight beta review, privacy manifest validation, or App Store compliance sign-off is performed.
- **No physical iOS runtime sign-off:** Real-device audio playback, background audio (`UIBackgroundModes = [audio]`), lock-screen controls, `eclipse://` deep links, `UIFileSharingEnabled`, and Live Activities remain **`UNVERIFIED`**.
- **Historical repo metadata check needed before any future store submission:** `ios/App/App/Info.plist` currently declares `UIRequiredDeviceCapabilities = [armv7]`, `UIFileSharingEnabled = true`, `LSSupportsOpeningDocumentsInPlace = true`, and `ITSAppUsesNonExemptEncryption = false`; those settings require formal review before any store release.

---

## 7. Artifact Retention Policy & Exclusions

- **Artifact name:** `eclipse-ios-preview`
- **Retention period:** **`7` days** (`retention-days: 7`), after which GitHub automatically deletes the downloadable artifact.
- **Uploaded payload:** Strictly **1** file — `Eclipse-iOS-preview-1.3.0.ipa` (verified via exact count, non-zero size, `if-no-files-found: error`, and `unzip -t`).
- **Explicitly excluded from artifact uploads:**
  - `.xcarchive` bundles and Xcode `DerivedData` / intermediate `build/` files
  - `.p12` certificates and certificate exports
  - `.mobileprovision` provisioning profiles
  - Private signing keys or keystores (`.key`, `.pem`, `.jks`)
  - GitHub Secrets or environment dumps
  - `sidestore.json`, `latest.json`, or any Android `.apk`
  - Any GitHub Release asset upload or repository tag

---

## 8. Workflow Comparison Matrix

| Attribute | `Eclipse iOS Preview` (`ios-preview.yml`) | `Mobile Release` (`release.yml`) | `CI` (`ci.yml`) |
| :--- | :--- | :--- | :--- |
| **Trigger** | `workflow_dispatch` only | `push` of tags `v*` only (zero `workflow_dispatch`) | `push` (`main`, `dev`), `pull_request` (`main`, `dev`), `workflow_dispatch` |
| **Allowed refs** | `refs/heads/main`, `refs/heads/dev` only (fails fast) | Stable tags `vX.Y.Z` reachable from `origin/main` matching `package.json` | `main`, `dev`, PRs to `main`/`dev`, manual branch dispatch |
| **Runner(s)** | `macos-15-intel` (`timeout-minutes: 45`) | `ubuntu-latest` (`build-apk`, `publish-release`), `macos-15-intel` (`build-ipa`) | `ubuntu-latest` |
| **Top-level permissions** | `contents: read` (no write anywhere) | `contents: read` (`contents: write` job-scoped to `publish-release` only) | `contents: read` (no write anywhere) |
| **Secrets used** | **None (0)** | Android signing secrets (`RELEASE_KEYSTORE_BASE64`, `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, `ECLIPSE_KEY_ALIAS`) | **None (0)** (verifies release signing fails closed) |
| **Build output** | Unsigned `Eclipse-iOS-preview-1.3.0.ipa` | Signed `Eclipse.apk` + `Eclipse-vX.Y.Z.apk`, unsigned `Eclipse.ipa` + `Eclipse-vX.Y.Z.ipa`, `sidestore.json`, `latest.json` | Universal Debug `app-debug.apk` (`9.8M` typical) + full Node test suite |
| **Artifact name & retention** | `eclipse-ios-preview` (`7` days) | `Eclipse-apk`, `Eclipse-ipa` (workflow default), Draft Release assets | `eclipse-android-debug-apks` (workflow default) |
| **Creates tag / GitHub Release?** | **No** | **Yes** (Draft only: `draft: true`, `prerelease: false`, `make_latest: 'false'`) | **No** |
| **Release notes required?** | **No** | **Yes** (`release_notes_<tag>.md`) | **No** |

---

## 9. Expected Build Metadata & SHA-256 Verification

All version and bundle values are sourced from `package.json`, `capacitor.config.json`, `ios/App/App.xcodeproj/project.pbxproj`, and `ios/App/App/Info.plist`:

| Field | Expected Value (`v1.3.0`) | Source of Truth |
| :--- | :--- | :--- |
| **IPA filename** | `Eclipse-iOS-preview-1.3.0.ipa` | Derived from `package.json` `version` (`1.3.0`) |
| **Artifact name** | `eclipse-ios-preview` | `.github/workflows/ios-preview.yml` |
| **Archive plist path** | `Payload/App.app/Info.plist` | Packaged from `Release-iphoneos/App.app` |
| **`CFBundleIdentifier`** | `com.valzevox.eclipsemobile` | `capacitor.config.json` (`appId`) & `project.pbxproj` |
| **Widget bundle ID** | `com.valzevox.eclipsemobile.LyricsWidget` | `project.pbxproj` (`EclipseWidgets` target) |
| **`CFBundleShortVersionString`** | `1.3.0` | `MARKETING_VERSION` (semver from `package.json`) |
| **`CFBundleVersion`** | `10300` | `CURRENT_PROJECT_VERSION` (`major*10000 + minor*100 + patch`, **not** `github.run_number`) |
| **`IPHONEOS_DEPLOYMENT_TARGET`** | `16.2` | `ios/App/App.xcodeproj/project.pbxproj` |
| **`SWIFT_VERSION`** | `5.0` | `ios/App/App.xcodeproj/project.pbxproj` |
| **`NSSupportsLiveActivities`** | `true` | `ios/App/App/Info.plist` |
| **`UIBackgroundModes`** | `["audio"]` | `ios/App/App/Info.plist` |
| **`CFBundleURLSchemes`** | `["eclipse"]` (`CFBundleURLName`: `com.valzevox.eclipsemobile`) | `ios/App/App/Info.plist` |
| **`UIFileSharingEnabled` / `LSSupportsOpeningDocumentsInPlace`** | `true` / `true` | `ios/App/App/Info.plist` |
| **Code signature** | Unsigned (`_CodeSignature` & `embedded.mobileprovision` absent) | `CODE_SIGNING_ALLOWED=NO` |

### Local Integrity & Metadata Verification

After downloading and extracting `Eclipse-iOS-preview-1.3.0.ipa`, verify that the local SHA-256 digest matches the workflow's **Job Summary** output:

**macOS:**
```bash
shasum -a 256 Eclipse-iOS-preview-1.3.0.ipa
unzip -t Eclipse-iOS-preview-1.3.0.ipa
unzip -p Eclipse-iOS-preview-1.3.0.ipa Payload/App.app/Info.plist | plutil -convert json -o - -
```

**Linux:**
```bash
sha256sum Eclipse-iOS-preview-1.3.0.ipa
unzip -t Eclipse-iOS-preview-1.3.0.ipa
unzip -l Eclipse-iOS-preview-1.3.0.ipa | grep 'Payload/App.app/Info.plist'
```

**Windows (PowerShell):**
```powershell
Get-FileHash -Algorithm SHA256 .\Eclipse-iOS-preview-1.3.0.ipa
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::OpenRead((Resolve-Path .\Eclipse-iOS-preview-1.3.0.ipa)).Entries |
  Where-Object { $_.FullName -eq 'Payload/App.app/Info.plist' }
```

---

## 10. Troubleshooting (Xcode, macOS, Capacitor & SideStore)

| Symptom / Error | Likely Cause | Resolution |
| :--- | :--- | :--- |
| **`Eclipse iOS Preview` missing from GitHub Actions UI or no Run workflow button** | `.github/workflows/ios-preview.yml` is not yet merged onto the default branch (`main`). | Merge `feat/ios-preview-workflow-v1.3.0` -> `dev` -> `main` first; GitHub only surfaces `workflow_dispatch` workflows present on `main`. |
| **Immediate Step 1 failure: invalid ref / event** | Workflow dispatched against a tag (`refs/tags/*`) or a feature/fix/docs branch. | Re-run and select strictly **`main`** or **`dev`**. Use `.github/workflows/release.yml` only for approved `vX.Y.Z` tag pushes on `main`. |
| **macOS runner queue delay or `macos-15-intel` unavailable / Xcode version mismatch** | GitHub-hosted Intel macOS capacity spikes or runner image updates. | Retry after queue pressure eases, inspect `sw_vers` and `xcodebuild -version` in the run log, and check GitHub Actions runner image notices before adjusting `runs-on`. |
| **`npm ci` fails or `mobile/build.mjs` / `tools/build-info.mjs` fails** | Lockfile drift, Node version mismatch, or broken web bundle input. | Verify Node `22` is active, confirm `package.json` and `package-lock.json` match (`1.3.0`), and reproduce `node mobile/build.mjs` locally before re-running. |
| **`npx cap sync ios` or Swift Package Manager (`CapApp-SPM`) resolution error** | Network blip fetching `capacitor-swift-pm` (`8.5.3`), plugin path mismatch, or Xcode SPM cache issue. | Re-run the workflow; check `ios/App/CapApp-SPM/Package.swift` (note: `CapApp-SPM` specifies `.iOS(.v15)` while `project.pbxproj` targets `16.2`, which is compatible as `16.2 >= 15.0`). |
| **`xcodebuild` fails on signing, scheme `App`, or `EclipseWidgets`** | Missing scheme metadata, accidental signing override, or Swift compilation error on a newer Xcode SDK. | Confirm `CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""` are passed verbatim, inspect the compiler line in the log (not only the `-quiet` tail), and verify both `App` and `EclipseWidgets` targets build with `SWIFT_VERSION = 5.0` and `IPHONEOS_DEPLOYMENT_TARGET = 16.2`. Note `ios/App/App.xcodeproj/xcshareddata/xcschemes/` is not committed; Xcode resolves scheme `App` automatically from `project.pbxproj`. |
| **Packaging step fails: `_CodeSignature` or `embedded.mobileprovision` found** | Ad-hoc or automatic signing leaked into the build output. | Confirm no build flag or target override re-enabled `CODE_SIGNING_ALLOWED=YES` or `CODE_SIGN_IDENTITY`. |
| **Packaging step fails: `Info.plist` version/bundle mismatch** | `package.json`, `capacitor.config.json`, or `project.pbxproj` drifted out of sync. | Align `package.json` (`1.3.0`), `package-lock.json`, `capacitor.config.json` (`com.valzevox.eclipsemobile`), and `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` (`1.3.0` / `10300`). |
| **Artifact expired or `404` when downloading** | Artifact exceeded the `7`-day retention window (`retention-days: 7`). | Re-run **Eclipse iOS Preview** on `main` or `dev` to generate a fresh `eclipse-ios-preview` artifact. |
| **SideStore / AltStore fails to install or reports App ID / extension limit** | Free Apple ID 3-app / 10-App-ID cap, or unsupported extension entitlements (`LyricsWidget`). | Retry import selecting **Remove App Extensions** to install the core app without `LyricsWidget`, deactivate unused sideloaded apps, and verify SideStore / AltStore pairing is active. |
| **App crashes on launch or says untrusted / Developer Mode required** | Missing developer trust or incompatible iOS version (`< 16.2`). | Confirm iOS **>= 16.2**, enable **Developer Mode**, trust the signing profile in **Settings -> General -> VPN & Device Management**, and inspect iOS crash logs (**Settings -> Privacy & Security -> Analytics & Improvements -> Analytics Data**). |
| **App stops opening after 7 days** | Free Apple ID provisioning certificate expired. | Re-open SideStore / AltStore and refresh **Eclipse** before the 7-day timer expires. |
| **Release source metadata note (`sidestore.json`)** | `.github/sidestore-source.js:90` still declares `minOSVersion: '15.0'` while Xcode compiles with `IPHONEOS_DEPLOYMENT_TARGET = 16.2`. | Does not affect this preview workflow (which does not emit `sidestore.json`). Track for alignment in a future release-prep PR; iOS testers should use **iOS 16.2+**. |

---

## 11. Final Report & Live Verification Snapshot

Values below reflect only facts verified directly from Git and GitHub as of `2026-12-26`. **No macOS preview run ID, runner image version, Xcode version, IPA size, SHA-256, or Artifact ID is fabricated.**

| Item | Value / Status | Evidence Source |
| :--- | :--- | :--- |
| **`origin/main` baseline** | `ebcc653ffe946be289e5a375baee659bc35d9c6f` | PR #4 merged `2026-12-26T05:29:41Z`; CI `51903166799` `success` |
| **`origin/dev` baseline** | `9b79c9eba10e91388382f1335ed58bae0cef2fbf` | PR #9 merged into `dev`; branch point for this task |
| **Feature branch** | `feat/ios-preview-workflow-v1.3.0` | Branched from `9b79c9e` (temporary branch) |
| **App version / build / bundle ID** | `1.3.0` / `10300` / `com.valzevox.eclipsemobile` (widget: `com.valzevox.eclipsemobile.LyricsWidget`) | `package.json`, `capacitor.config.json`, `project.pbxproj` |
| **Deployment target / Live Activities** | `IPHONEOS_DEPLOYMENT_TARGET = 16.2`, `NSSupportsLiveActivities = true` | `project.pbxproj`, `ios/App/App/Info.plist` |
| **Workflow file & name** | `.github/workflows/ios-preview.yml` (`Eclipse iOS Preview`) | `workflow_dispatch`, `macos-15-intel`, `contents: read`, `retention-days: 7` |
| **Expected artifact & IPA filename** | `eclipse-ios-preview` / `Eclipse-iOS-preview-1.3.0.ipa` | Workflow specification |
| **macOS workflow run URL** | `PENDING_PROMOTION_TO_MAIN` | Requires `ios-preview.yml` merged to `main` before manual dispatch |
| **Runner / macOS version (`sw_vers`)** | `PENDING_PROMOTION_TO_MAIN` | Populate from completed `build-ios-preview` Job Summary |
| **Xcode version (`xcodebuild -version`)** | `PENDING_PROMOTION_TO_MAIN` | Populate from completed `build-ios-preview` Job Summary |
| **IPA file size (bytes / human)** | `PENDING_PROMOTION_TO_MAIN` | Populate from completed `build-ios-preview` Job Summary |
| **IPA SHA-256 digest** | `PENDING_PROMOTION_TO_MAIN` | Populate from completed `build-ios-preview` Job Summary |
| **GitHub Artifact ID** | `PENDING_PROMOTION_TO_MAIN` | Populate from completed GitHub Actions run |
| **Physical iPhone install & runtime QA** | `UNVERIFIED` | SideStore / AltStore re-sign, launch, audio playback, background audio, lock-screen controls, deep links, Live Activities / widget |

---

## 12. Branch Lifecycle Note

- **Permanent branches:** `main` and `dev` are permanent repository branches (`delete_branch_on_merge=false`). Never delete them.
- **Temporary branch:** `feat/ios-preview-workflow-v1.3.0` is a temporary feature branch branched from `origin/dev` (`9b79c9eba10e91388382f1335ed58bae0cef2fbf`).
- **Promotion & cleanup flow:** `feat/ios-preview-workflow-v1.3.0` -> merge to `dev` (delete temporary branch after merge) -> merge `dev` -> `main` (keep both `dev` and `main`) -> dispatch **Eclipse iOS Preview** from `main` or `dev` and update Section 11 with live run evidence.

# Eclipse Mobile — Maintainer Runbook (Dũng Trần)

> **Audience:** Dũng Trần (`trandaidung44-droid`, `write` collaborator, id `362767065`)
> **Repository:** `valzevox/eclipse-mobile` | **Canonical Android `applicationId`:** `com.valzevox.eclipsemobile`
> **Effective Date:** `2026-12-27` | **Target Version / `versionCode`:** `1.3.0` / `10300` | **Dev iOS `CFBundleVersion`:** `10299.<run>.<attempt>`
> **Live Refs:** `main` `268c3c4` | `dev` `95d6f6e` (PR #13 MERGED) | Draft PR #14 (`dev` → `main`) | Open PR #15 (`5a0933d` → `dev`)
> **Gates:** `FULL_HANDOVER_COMPLETE: FALSE` | `ANDROID_SIGNING_KEY_MIGRATION: RELEASE_BLOCKED` | `STABLE_RELEASE_READY: BLOCKED`
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## 1. Quick Boundaries & Operational Limits

- **What you own:** PRs into `dev`, local/CI verification, `dev` integration, manual `dev-build` dispatch on `dev` (once promoted to `main` and `mobile-signing` holds `4/4` secrets), artifact verification, post-first-build cleanup of 4 legacy `dev-build` assets, device QA, and draft release prep.
- **Owner-only (`valzevox`, `admin`):** Repo settings, rulesets (`28351223`, `28351225`), deleting stale repo-level `RELEASE_KEYSTORE_BASE64`, populating `mobile-signing` (`4/4`), optional deletion of `production-signing`, offline `.jks` backup & encrypted `.7z` packaging, `main` promotion merge approval, and **approving/publishing stable `vX.Y.Z` tags and releases**.
- **Single signing identity:** Every `dev-build` and stable Android APK must verify solely as `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358` (reject `52780b5b...` and `CN=Android Debug`).
- **Stable SemVer tags (`vX.Y.Z`):** Never push `vX.Y.Z` without explicit Owner approval (Wave 4 adds a `creation` restriction to `refs/tags/v*`).
- **Unsigned iOS IPA:** `build-ipa` outputs an **unsigned** IPA on `macos-15-intel` (`codesign --verify --strict` is expected to fail). Testers re-sign via AltStore/SideStore.
- **Manual dev channel (Option A):** In-app `update-notifier.js` queries stable `releases/latest` only (`:354`, `:375`).
- **AI / Claude context:** Share **only** safe metadata (`handoff-to-dung-claude-context.md` + public `.pem`). Never attach `.jks`, `.7z`, `.p12`, passwords, literal alias, Base64 blobs, PATs, or owner-only scripts/records.

---

## 2. Seventeen-Step Practical Maintainer Runbook

1. **Pre-flight Git hygiene:** Check current branch, `git status`, `origin/main`, and `origin/dev`; never force-push shared branches or commit `.jks`/`.7z`/`.pem`/`.env` (note `*.7z` is missing on `origin/dev` `95d6f6e` and added by open PR #15 `5a0933d`).
2. **Confirm unsigned Git commit identity (hygiene):** Check `git config user.name` / `user.email` locally. Live `dev` commit `739e170` showed unsigned author/committer `dung369` (`id: 214440292`) while GitHub `activity` API (`id: 56871869711`) recorded push actor `trandaidung44-droid` (`id: 362767065`) — linkage stays **`UNRESOLVED`** unless commit identity/signing is aligned.
3. **Review & help finalize open Wave 2 PR #15 (`5a0933d` → `dev`):** Inspect the SHA-pinned action refs, `*.7z` `.gitignore`, `persist-credentials: false`, dead `outputs:` removal, `CFBundleVersion` `length <= 18`, `INT32_MAX` guard, `EclipseWidgets.appex/Info.plist` check, unified `:app:assembleRelease`, `retention-days: 7`, and IPA SHA-512 parity check. Wait for Owner approval/merge policy (`PR #13` is already **MERGED** at `95d6f6e`).
4. **Run focused local tests (no signing secrets required):**
   ```bash
   node --test test/sidestore-source.test.js test/dev-build-workflow.test.js test/release-hardening.test.js test/ios-preview-workflow.test.js test/updater-integrity.test.js test/android-updater.test.js
   ```
   *(On Windows, full `npm test` fails solely on pre-existing `test/no-mixed-language.test.js:13` due to **CRLF (`\r`) line endings on Windows checkout**: `.split('\n')` + `.replace(/\/\/.*$/, '')` leaves `//` comments containing Vietnamese examples unstripped. Linux LF CI passes: `52049431326` on `95d6f6e` = `1027/1028`, `0` fail, `1` skipped `ffmpeg`; `52050187410` on PR #15 `5a0933d` = `1029/1030`, `0` fail, `1` skipped `ffmpeg`.)*
5. **Respect unprotected `dev` (`protected: false`):** Open PRs into `dev`; never push unreviewed workflow edits straight to `dev` because any edit to `dev-build.yml` on `dev` executes with `mobile-signing` secrets.
6. **Confirm Draft promotion PR #14 (`dev` → `main`) is ready & merged:** GitHub exposes `workflow_dispatch` workflows **only** once present on default branch `main`. Owner approves (ruleset `28351223`) and merges PR #14 via **Merge Commit** (after optional PR #15 merge into `dev` so `main` gets SHA-pinned workflows immediately).
7. **Wait for Owner metadata confirmation (`PRESENT` only, never values):** Owner confirms Wave 4 tag `creation` rule active on `refs/tags/v*`, stale repo-level `RELEASE_KEYSTORE_BASE64` deleted (`0/4` repo), and `mobile-signing` provisioned (`4/4 PRESENT`).
8. **Verify local `.jks` upon encrypted handover (one-time, `DUNG_ACTION_REQUIRED`):** Follow [`DUNG_SIGNING_CREDENTIAL_CUSTODY.md`](./DUNG_SIGNING_CREDENTIAL_CUSTODY.md) Step 7 — verify `.7z` SHA-256, extract strictly outside Git on an encrypted drive, check `.jks` SHA-256 (`7C5D59CE...`), `.pem` SHA-256 (`8DFAE989...`), and `keytool -list -v` (`37ea7fbe...`, not `52780b5b...`) **without** `-storepass` or printing literal alias.
9. **Send custody acknowledgment & delete temporary `.7z`:** Confirm receipt/matching hashes/encrypted disk storage to Owner (zero secrets/alias) so Owner records it locally, then delete temporary `.7z` transfer copies from downloads/chat folders.
10. **Dispatch `Eclipse Mobile Dev Build` on branch `dev`:** Open **GitHub → `valzevox/eclipse-mobile` → Actions → `Eclipse Mobile Dev Build` → Run workflow → select branch `dev` → Run workflow** (0 inputs; any ref other than `refs/heads/dev` fails closed).
11. **Monitor all 4 `dev-build` jobs:** Confirm `preflight` → `build-apk` (`mobile-signing`, `7d` artifact) + `build-ipa` (unsigned, `macos-15-intel`, `7d` artifact) → `publish-dev-release` (`prerelease: true`, `make_latest: 'false'`, updates mutable `refs/tags/dev-build`).
12. **Verify produced Android APK & iOS IPA (`NOT_DEVICE_VERIFIED` until executed):**
    - Android (`Eclipse-dev-build.apk` == `Eclipse.apk`): `apksigner verify --verbose --print-certs` equals `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`; `aapt2 dump badging` confirms `com.valzevox.eclipsemobile`, `versionCode=10300`, `versionName='1.3.0'`.
    - iOS (`Eclipse-dev-build.ipa` == `Eclipse.ipa`): verify `Payload/App.app/Info.plist` **AND `Payload/App.app/PlugIns/EclipseWidgets.appex/Info.plist`** (automated by PR #15; check manually if running pre-PR #15!) for `CFBundleShortVersionString = 1.3.0`, `CFBundleVersion = 10299.<runNumber>.<runAttempt>`, `MinimumOSVersion = 16.2`, and expected `codesign --verify --strict` failure.
13. **Verify isolated dev manifests:** Confirm `dev-latest.json` and `dev-sidestore.json` exist on `dev-build` (`462608724`) and stable `v1.2.0` (`490925650`, `latest.json` `914895132`) is untouched.
14. **Delete the 4 obsolete legacy `dev-build` assets (strictly AFTER Steps 12–13 pass):**
    ```bash
    gh release delete-asset dev-build Eclipse-dev-build-vivo.apk -R valzevox/eclipse-mobile -y
    gh release delete-asset dev-build Eclipse-vivo.apk -R valzevox/eclipse-mobile -y
    gh release delete-asset dev-build latest.json -R valzevox/eclipse-mobile -y
    gh release delete-asset dev-build sidestore.json -R valzevox/eclipse-mobile -y
    ```
    *(Current live IDs as of `2026-12-27`: `938146690`, `938146691`, `938146687`, `938146684`; replaced assets are `938146696`, `938146694`, `938146688`, `938146698`.)*
15. **Run local production-compatible signed build (only when needed):** Use interactive `Read-Host` prompts outside Git (no `-storepass`/`-keypass` flags), clear env vars in `finally`, and remember honest memory limits (`[Net.NetworkCredential]::new('', $ks).Password` creates immutable .NET strings in RAM). Verify with `apksigner`.
16. **Execute real-device QA & record evidence:** Test transitions in §3 below plus the 9 migration scenarios in [`ANDROID_SIGNING_KEY_MIGRATION.md`](./ANDROID_SIGNING_KEY_MIGRATION.md) §6 (recording exact device/OS/API). Keep untested cells marked `NOT_DEVICE_VERIFIED`.
17. **Prepare stable `v1.3.0` PR & post-release `1.3.1` bump (Owner-approved only):** Verify `package.json`, `package-lock.json` (root + `packages[""]`), `project.pbxproj`, `release_notes_v1.3.0.md`, and stale-citation fix in `docs/release/universal-apk-migration-v1.3.0.md`. After Owner approves `RELEASE_BLOCKED` clearance, tags `v1.3.0`, inspects Draft Release (`draft: true`), and publishes, immediately open a PR on `dev` bumping to **`1.3.1`** (`10301`, iOS dev `10300.<run>.<attempt>`).

---

## 3. Cross-Channel Upgrade / Downgrade Matrix (`NOT_DEVICE_VERIFIED`)

Verified statically against `95d6f6e` + PR #15 `5a0933d` (note `739e170` had `0` impact on versioning/updater), `altstoreio/AltStore` (`3b51457` / `13a9dbb`), and `SideStore/SideStore` (`ccb7133` / `36bce0b`).

| From → To | Android `PackageInstaller` (`pm install -r`) | Android In-App (`update-notifier.js` + `AppUpdater.java`) | iOS AltStore (`matches()` / `!matches`) | iOS SideStore (`hasUpdate` SemVer) |
| :--- | :--- | :--- | :--- | :--- |
| **Dev `1.3.0`/`10300` (`10299.x.y`) → Stable `v1.3.0`/`10300` (`10300`)** | Allowed (equal `vc`, same signer `37ea7fbe...`) | Not offered / blocked (`next <= cur` `:375`) | Detected (`"10299.x.y" != "10300"`) | Not auto-badged (`1.3.0 == 1.3.0`); manual install works |
| **Dev `1.3.0`/`10300` → Stable `v1.3.1`/`10301` (`10301`)** | Allowed (`10301 > 10300`, same signer) | Offered & allowed | Detected | Auto-badged (`1.3.1 > 1.3.0`) |
| **Stable `v1.3.0`/`10300` (`10300`) → Dev `1.3.0`/`10300` (`10299.x.y`)** | Allowed (equal `vc`, same signer) | Not offered (Option A `releases/latest` only) | Detected (`10299.x.y != 10300`, numerically lower!) | Not auto-badged (`1.3.0 == 1.3.0`) |
| **Stable `v1.3.0`/`10300` → Future Dev `1.3.1`/`10301` (`10300.x.y`)** | Allowed (`10301 > 10300`, same signer) | Not offered (manual only) | Detected (`10300 < 10300.x.y < 10301`) | Auto-badged if subscribed to `dev-sidestore.json` |
| **Dev #1 `1.3.0` (`10299.1.1`) → Dev #2 `1.3.0` (`10299.2.1` or `10299.1.2`)** | Allowed (equal `vc`, same signer) | Not offered / blocked (`next <= cur`) | Detected (`"10299.1.1" != "10299.2.1"`) | Not auto-badged (`1.3.0 == 1.3.0`); manual refresh |
| **Stable `v1.2.0`/`10200` (`52780b5b...`) → Dev/Stable `1.3.0`/`10300` (`37ea7fbe...`)** | **Blocked** (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) | **Blocked** (`sameSigner()` false `:376`) | `NOT_APPLICABLE` (user re-signs on iOS) | `NOT_APPLICABLE` (user re-signs on iOS) |

### Residual Non-Blocking Workflow / Validation Notes (After PR #15)
- `dev-latest.json` and `latest.json` schemas intentionally diverge; unify before ever adding an automated dev updater.
- `sidestore-source.js:167-172` emits `10300` if called with `tag: 'dev-build'` and neither run number nor attempt (unreachable from `dev-build.yml`).
- `ios-preview.yml` sets `10300` (not `10299.x.y`); PR #15 widget check asserts version/build parity only (not `CFBundleIdentifier` or `MinimumOSVersion` on `EclipseWidgets.appex`).
- `dev-build.yml` & `release.yml` remain `NOT_DEVICE_VERIFIED` for live signed Android CI build and live macOS `xcodebuild` packaging.

---

## 4. Nine Error Troubleshooting Playbooks

| # | Symptom / Error | Likely Root Cause | Safe Resolution (Zero Secret Exposure) |
| :---: | :--- | :--- | :--- |
| **1** | `Eclipse Mobile Dev Build` missing from Actions UI or job skipped | Draft PR #14 not yet merged to `main`, or dispatched on ref other than `refs/heads/dev` | Wait for Owner Merge Commit of PR #14 → `main`. Always select branch `dev` when dispatching. |
| **2** | `GradleException` / `exit 1`: missing signing input in `build-apk` | `mobile-signing` secret `MISSING`/empty (`0/4` today) | Ask Owner for **metadata only** (`PRESENT`/`MISSING`) in `mobile-signing`. Never add repo-level fallbacks. |
| **3** | `apksigner` digest mismatch / banned `52780b5b...` / `CN=Android Debug` | Wrong keystore provisioned, debug variant, or stale secret | **Stop immediately (`BLOCKED`).** Do not relax cert pin. Escalate to Owner (`SIGNING_KEY_DISASTER_RECOVERY.md`). |
| **4** | `INSTALL_FAILED_UPDATE_INCOMPATIBLE` or `AppUpdater` rejects APK (`next <= cur` / signer) | Upgrading from `v1.2.0` (`52780b5b...`), legacy `com.spotify.music`, or equal `versionCode` in-app | Expected for `v1.2.0` → `v1.3.0`: clean-break **Backup (every profile) → Uninstall → Install → Restore**. For dev→dev/dev→`v1.3.0`, sideload manually. |
| **5** | `release.yml` `preflight` fails (tag, ancestry, notes, `versionCode`, or `INT32_MAX`) | Non-SemVer tag, commit not on `origin/main`, missing `release_notes_<tag>.md`, version mismatch, or overflow | Fix via PR through `dev` → `main` before creating a new Owner-approved SemVer tag. Never bypass `validate-release-tag.js`. |
| **6** | `build-ipa` fails on `macos-15-intel` | Bash 3.2 incompatibility, `MinimumOSVersion` != `16.2`, `CFBundleVersion` > 18 chars, widget `Info.plist` mismatch, or unexpected signature | Check Bash 3.2 syntax, `IPHONEOS_DEPLOYMENT_TARGET`, `deriveDevIosBuildVersion`, widget macro expansion, and zero signing identities on macOS. |
| **7** | SideStore shows no update badge, or `dev-build` still serves old `vivo` / `latest.json` | Expected SideStore SemVer-only `hasUpdate` when both are `1.3.0`, OR Step 14 cleanup not run | Refresh/reinstall manually in SideStore (auto-badge resumes on `1.3.1`). Run Step 14 after verifying all 6 new assets. |
| **8** | `ecc-tools[bot]` flags `[high] Environment variable with secret exposed` on `release.yml` | Known heuristic false positive (`8100227753` on PR #13, `8110759244` on PR #15) on step-scoped `env:` | Confirm zero workflow/job-level `secrets.*`, zero `${{ }}` in `run:`, `umask 077`, and `rm -f` before upload. Escalate only if a *new* finding hits non-signing jobs or `run:` interpolation. |
| **9** | Windows `npm test` fails `test/no-mixed-language.test.js:13`, or CI warns on Node 20 / Gradle cache 400 | **CRLF (`\r`) line endings on Windows checkout** leave `//` comments unstripped; benign Node 20 / cache 400 warnings on Linux LF CI (`52049431326`, `52050187410`) | Confirm sole failure is `no-mixed-language.test.js:13` vs Linux LF CI green. Fix CRLF stripping / Node 24 upgrades in a separate non-signing PR. |

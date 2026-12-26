# Eclipse Mobile — Maintainer Runbook (Dũng Trần)

> **Audience:** Dũng Trần (`trandaidung44-droid`, `write` collaborator)
> **Repository:** `valzevox/eclipse-mobile` | **Canonical Android `applicationId`:** `com.valzevox.eclipsemobile`
> **Effective Date:** `2026-12-27` | **Current Target Version / `versionCode`:** `1.3.0` / `10300`
> **Handover Status:** `IN_PROGRESS` (`FULL_HANDOVER_COMPLETE: FALSE`) | **Migration Status:** `RELEASE_BLOCKED`
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## 1. Quick Boundaries & Safe Working Context

- **What you own:** PRs, local/CI verification, `dev` integration, manual `dev-build` dispatch on `dev` (once promoted to `main` and `mobile-signing` holds `4/4` secrets), artifact verification, post-first-build obsolete asset cleanup, device QA, and draft release prep.
- **What stays Owner-only (`valzevox`, `admin`):** Repo settings, rulesets (`28351223`, `28351225`), removing stale repo-level `RELEASE_KEYSTORE_BASE64`, populating `mobile-signing` secrets, deleting unused `production-signing` env, offline backup/packaging/provisioning scripts, `main` promotion merge approval, and **approving/publishing stable `vX.Y.Z` tags and releases**.
- **AI / Claude context:** Share **only** `handoff-to-dung-claude-context.md` and public cert metadata (`eclipse-mobile-production-v1-cert.pem`). Never attach `.jks`, `.7z`, `.p12`, passwords, literal key alias, Base64 blobs, PATs, or owner-only records/scripts.

### Key Operational Limits
- **Stable SemVer tags (`vX.Y.Z`):** Do **not** push `vX.Y.Z` tags without explicit owner approval (even though ruleset `28351225` currently lacks a `creation` rule — `origin/main` ancestry still blocks non-`main` commits).
- **Single signing identity:** Every `dev-build` and stable Android APK must verify solely as `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358` (reject `52780b5b...` and `CN=Android Debug`). Never weaken pinning to bypass a failed build.
- **Unsigned iOS IPA caveat:** `build-ipa` produces an **unsigned** IPA on `macos-15-intel` (`codesign --verify --strict` is expected to fail). Users/testers re-sign with their own certificate via SideStore/AltStore.
- **Manual dev channel caveat (Option A):** In-app `update-notifier.js` checks **only** stable `releases/latest` (`:354`, `:375`). There is no in-app dev/beta/prerelease auto-updater.

---

## 2. Fifteen-Step Maintainer Workflow Guide

1. **Check Git state before starting:** Confirm current branch, `git status`, `origin/main`, and `origin/dev`; never force-push `main`/`dev` or commit `.jks`/`.7z`/`.pem`/`.env` (note `*.7z` is **not** currently in `.gitignore`!).
2. **Keep PR #13 / promotion prerequisites clear:** Confirm PR #13 (`63a0d05`) merges into `dev` (`18db2b4`), then promotion PR `dev` → `main` (`268c3c4`) merges — GitHub exposes `workflow_dispatch` workflows **only** when the file exists on default branch `main`.
3. **Run focused local tests (no secrets needed):**
   ```bash
   node --test test/sidestore-source.test.js test/dev-build-workflow.test.js test/release-hardening.test.js test/ios-preview-workflow.test.js test/updater-integrity.test.js test/android-updater.test.js
   ```
   *(On Windows, full `npm test` fails solely on pre-existing `test/no-mixed-language.test.js:13` due to **CRLF (`\r`) line endings on Windows checkout**: `.split('\n')` + `.replace(/\/\/.*$/, '')` leaves `//` comments containing Vietnamese song-title examples unstripped because `.` does not match `\r` and `$` matches end-of-string only; Linux LF CI `51995459369` passed `1024/1025`, `0` fail, `1` skipped.)*
4. **Keep `dev` CI clean:** Open PRs against `dev`; never push unreviewed workflow modifications to unprotected `dev` (`protected: false` — any workflow edit on `dev` can run with `mobile-signing` secrets!).
5. **Wait for owner secret provisioning:** Confirm with owner (presence metadata only: `PRESENT`, **never** secret values) that stale repo-level `RELEASE_KEYSTORE_BASE64` is removed and `mobile-signing` holds `4/4` secrets.
6. **Verify local `.jks` upon encrypted handover (one-time):** Follow Step 7 of [`DUNG_SIGNING_CREDENTIAL_CUSTODY.md`](./DUNG_SIGNING_CREDENTIAL_CUSTODY.md) — confirm `.jks` SHA-256 (`7C5D59CE...`), `.pem` SHA-256 (`8DFAE989...`), and `keytool -list -v` cert pin (`37ea7fbe...`) locally without printing passwords or literal alias.
7. **Dispatch `dev-build` on branch `dev`:** Open **GitHub → `valzevox/eclipse-mobile` → Actions → `Eclipse Mobile Dev Build` → Run workflow → select branch `dev` → Run workflow** (0 inputs; any ref other than `refs/heads/dev` fails closed).
8. **Monitor all 4 `dev-build` jobs:** Verify `preflight` → `build-apk` (`mobile-signing`, `7d` artifact) + `build-ipa` (unsigned, `macos-15-intel`, `7d` artifact) → `publish-dev-release` (`prerelease: true`, `make_latest: 'false'`, updates mutable `refs/tags/dev-build`).
9. **Verify produced Android APK & iOS IPA:**
   - Android (`Eclipse-dev-build.apk` == `Eclipse.apk`): `apksigner verify --verbose --print-certs` equals `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`; `aapt2 dump badging` confirms `com.valzevox.eclipsemobile`, `versionCode=10300`, `versionName='1.3.0'`.
   - iOS (`Eclipse-dev-build.ipa` == `Eclipse.ipa`): verify `Payload/App.app/Info.plist` **and manually inspect `Payload/App.app/PlugIns/EclipseWidgets.appex/Info.plist`** (CI currently checks only `App.app/Info.plist`!) for `CFBundleVersion = 10299.<runNumber>.<runAttempt>` and `MinimumOSVersion = 16.2`; confirm unsigned (`codesign --verify --strict` fails as expected).
10. **Verify separate dev manifests:** Confirm `dev-latest.json` and `dev-sidestore.json` exist on `dev-build` (never touching stable `v1.2.0` `latest.json` or `sidestore.json`).
11. **Delete the 4 obsolete legacy `dev-build` assets (strictly AFTER Step 9–10 pass):**
    ```bash
    gh release delete-asset dev-build Eclipse-dev-build-vivo.apk -R valzevox/eclipse-mobile -y
    gh release delete-asset dev-build Eclipse-vivo.apk -R valzevox/eclipse-mobile -y
    gh release delete-asset dev-build latest.json -R valzevox/eclipse-mobile -y
    gh release delete-asset dev-build sidestore.json -R valzevox/eclipse-mobile -y
    ```
12. **Run local production-compatible signed build (only when needed):** Use interactive `Read-Host` prompts outside Git (no `-storepass`/`-keypass` flags); clear env vars in `finally`. *Honest memory limit:* `[Net.NetworkCredential]::new('', $ks).Password` creates immutable .NET plaintext strings in RAM and process env vars (see [`DUNG_SIGNING_CREDENTIAL_CUSTODY.md`](./DUNG_SIGNING_CREDENTIAL_CUSTODY.md) §7). Always verify built APK with `apksigner`.
13. **Execute device QA (Android + iOS):** Test install/update transitions against Section 3 below and mark every untested matrix cell honestly as `NOT DEVICE VERIFIED` until executed on real hardware.
14. **Prepare stable release PR (only when owner approves):** Ensure `package.json`, `package-lock.json` (root + `packages[""]`), `ios/App/App.xcodeproj/project.pbxproj`, and `release_notes_vX.Y.Z.md` match, and verify `ANDROID_SIGNING_KEY_MIGRATION.md` unblock gates for `v1.3.0`. After owner approves `dev` → `main` merge and tags `vX.Y.Z`, inspect the resulting **Draft Release** (`draft: true`).
15. **Post-`v1.3.0` version bump on `dev`:** Immediately after `v1.3.0` publishes, open a PR bumping `package.json`, `package-lock.json`, and `project.pbxproj` on `dev` to **`1.3.1`** (`versionCode = 10301`, iOS dev `10300.<run>.<attempt>`) so subsequent dev builds sort cleanly above stable `v1.3.0` (`10300`).

---

## 3. Cross-Channel Upgrade / Downgrade Matrix (`NOT DEVICE VERIFIED`)

Verified statically against `63a0d05`, `altstoreio/AltStore` (`3b51457` / `13a9dbb`), and `SideStore/SideStore` (`ccb7133` / `36bce0b`). **All physical-device install/upgrade outcomes remain `NOT DEVICE VERIFIED`.**

| From → To | Android `PackageInstaller` (`pm install -r`) | Android In-App (`update-notifier.js` + `AppUpdater.java`) | iOS AltStore (`matches()` / `!matches`) | iOS SideStore (`hasUpdate` SemVer) |
| :--- | :--- | :--- | :--- | :--- |
| **Dev `1.3.0`/`10300` (`10299.x.y`) → Stable `v1.3.0`/`10300` (`10300`)** | **ALLOWED** (equal `vc`, same signer `37ea7fbe...`) | **NOT OFFERED / BLOCKED** (`isNewerVer` false `:286-295`; `AppUpdater:375` `next <= cur`) | **DETECTED** (`"10299.x.y" != "10300"`) | **NOT AUTO-BADGED** (`1.3.0 == 1.3.0`); manual install works (`10299.x.y < 10300`) |
| **Dev `1.3.0`/`10300` → Stable `v1.3.1`/`10301` (`10301`)** | **ALLOWED** (`10301 > 10300`, same signer) | **OFFERED & ALLOWED** (`1.3.1 > 1.3.0`, `10301 > 10300`) | **DETECTED** | **AUTO-BADGED** (`1.3.1 > 1.3.0`) |
| **Stable `v1.3.0`/`10300` (`10300`) → Dev `1.3.0`/`10300` (`10299.x.y`)** | **ALLOWED** (equal `vc`, same signer) | **NOT OFFERED** (Option A targets `releases/latest` only) | **DETECTED** (`10299.x.y != 10300`, numerically lower!) | **NOT AUTO-BADGED** (`1.3.0 == 1.3.0`); manual install untested |
| **Stable `v1.3.0`/`10300` → Future Dev `1.3.1`/`10301` (`10300.x.y`)** | **ALLOWED** (`10301 > 10300`, same signer) | **NOT OFFERED** (manual download only) | **DETECTED** (`10300 < 10300.x.y < 10301`) | **AUTO-BADGED** if subscribed to `dev-sidestore.json` |
| **Dev #1 `1.3.0`/`10300` (`10299.1.1`) → Dev #2 `1.3.0`/`10300` (`10299.2.1` or `10299.1.2`)** | **ALLOWED** (equal `vc`, same signer) | **NOT OFFERED / BLOCKED** (`AppUpdater:375` `next <= cur`; no "Just Updated" modal `:860`) | **DETECTED** (`"10299.1.1" != "10299.2.1"`) | **NOT AUTO-BADGED** (`1.3.0 == 1.3.0`); manual refresh/reinstall |
| **Stable `v1.2.0`/`10200` (`52780b5b...`) → Dev/Stable `1.3.0`/`10300` (`37ea7fbe...`)** | **BLOCKED** (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) | **BLOCKED** (`sameSigner()` false at `AppUpdater:376`) | N/A (user re-signs on iOS) | N/A (user re-signs on iOS) |

### Verified Workflow & Manifest Edge Cases (Non-Blocking, Track for Follow-Up)
- `dev-build.yml:116-121` and `:381-386` contain 10 dead `outputs:` lines referencing `steps.meta.outputs.*` (owned by `preflight`).
- `dev-build.yml:507-517` and `release.yml:521-549` do not inspect `Payload/App.app/PlugIns/EclipseWidgets.appex/Info.plist`.
- `dev-build.yml:89` Bash regex omits `<= 18` char re-check (already enforced downstream in `sidestore-source.js:37` & `publish-dev-release:618`).
- `dev-latest.json` (`dev-build.yml:661-683`) and `latest.json` (`release.yml:726-747`) schemas intentionally diverge (`url`/`fallbackUrl`, `sha256`/`signerSha256` vs `minSupportedVersion`/`page`/`notes`/`blocked`); unify before ever considering an automated dev updater.
- `sidestore-source.js:167-172` silently emits `10300` if called with `tag: 'dev-build'` and neither `devRunNumber` nor `devRunAttempt` (unreachable from `dev-build.yml`).
- `parseSemver` / `build.gradle` lack an `INT32_MAX` cap on `major` (theoretical only).
- `ios-preview.yml:111` sets `10300` (not `10299.x.y`).
- `release.yml:147` runs `assembleRelease` vs `dev-build.yml:203` `:app:assembleRelease`; `release.yml:380,568` retains artifacts 90d (default) vs 7d; `release.yml:497,720-724` does not re-hash IPAs in `publish-release`.

---

## 4. Nine Error Troubleshooting Playbooks

| # | Symptom / Error | Likely Root Cause | Safe Resolution (Zero Secret Exposure) |
| :---: | :--- | :--- | :--- |
| **1** | `Eclipse Mobile Dev Build` missing from Actions UI or job skipped | `dev-build.yml` not yet on default branch `main`, or dispatched on a ref other than `refs/heads/dev` | Merge PR #13 → `dev` and promote `dev` → `main`. Always select branch `dev` when clicking **Run workflow**. |
| **2** | `GradleException` / `exit 1`: missing signing input in `build-apk` | One or more `mobile-signing` secrets are `MISSING`/empty, or job lacks `environment: mobile-signing` | Ask owner to inspect **metadata only** (`PRESENT`/`MISSING`) in `mobile-signing` (`4/4` required). Never add repo-level fallback secrets or print values. |
| **3** | `apksigner` digest mismatch / banned `52780b5b...` / `CN=Android Debug` | Wrong keystore provisioned, debug variant picked, or stale secret reused | **Stop immediately — treat as release blocker.** Do not relax cert pin. Escalate to owner to verify `mobile-signing` contents and run [`SIGNING_KEY_DISASTER_RECOVERY.md`](./SIGNING_KEY_DISASTER_RECOVERY.md) if compromised key was used. |
| **4** | `INSTALL_FAILED_UPDATE_INCOMPATIBLE` or `AppUpdater` rejects APK (`next <= cur` / signer mismatch) | Upgrading from `v1.2.0` (`52780b5b...`), legacy `com.spotify.music`, or attempting equal/older `versionCode` in-app | Expected for `v1.2.0` → `v1.3.0`: follow clean-break **Backup (every profile) → Uninstall → Install → Restore**. For dev → dev / dev → `v1.3.0`, install manually (`pm install -r` or APK sideload). |
| **5** | `release.yml` `preflight` fails (tag format, ancestry, notes, or `versionCode`) | Non-SemVer tag, tag not reachable from `origin/main`, missing/empty `release_notes_<tag>.md`, or `package.json`/`build.gradle`/`project.pbxproj` mismatch | Fix the version/notes on a PR through `dev` → `main` before creating a new owner-approved SemVer tag. Never bypass `validate-release-tag.js`. |
| **6** | `build-ipa` fails on `macos-15-intel` | Bash 3.2 syntax incompatibility (`mapfile`/`readarray`), `MinimumOSVersion` != `16.2`, invalid `CFBundleVersion` (`> 18` chars or non-numeric), or unexpected `_CodeSignature` / provisioning file | Check Bash `3.2` compatibility, `IPHONEOS_DEPLOYMENT_TARGET`, `deriveDevIosBuildVersion` output, and confirm zero signing identities entered the macOS runner. |
| **7** | SideStore shows no update badge, or `dev-build` still serves old `vivo` / `latest.json` | Expected SideStore `hasUpdate` SemVer-only behavior when both versions are `1.3.0`, OR post-first-build Step 11 cleanup not yet run | On SideStore, refresh/reinstall manually (auto-badge resumes on `1.3.1`). If old `vivo`/`latest.json`/`sidestore.json` remain after verifying the 6 new assets, run Step 11 cleanup. |
| **8** | `ecc-tools[bot]` flags `[high] Environment variable with secret exposed` on `release.yml` | Known static heuristic false positive (comment `8100227753` on `63a0d05`) triggered by step-scoped `secrets.*` → `env:` bindings | Verify no workflow/job-level `secrets.*`, no `${{ }}` inside `run:`, `umask 077`, and `rm -f` before upload. If a *new* finding cites non-signing jobs, `run:` interpolation, or echoes, **halt and escalate**. |
| **9** | Local Windows `npm test` fails `test/no-mixed-language.test.js:13`, or CI warns on Node 20 / Gradle cache 400 | **CRLF (`\r`) line endings on Windows checkout** cause `.split('\n')` + `.replace(/\/\/.*$/, '')` in `test/no-mixed-language.test.js:13` to leave `//` comments containing Vietnamese song-title examples unstripped; benign deprecation/cache-restore warnings in Linux LF CI `51995459369` | Confirm failure is solely `no-mixed-language.test.js:13` (compare against Linux LF CI `51995459369`: `1024/1025`, `0` fail). Track Node/action upgrades and CRLF-safe comment stripping in a separate non-signing PR. |

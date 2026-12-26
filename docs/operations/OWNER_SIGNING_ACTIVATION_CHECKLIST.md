# Eclipse Mobile — Owner Signing Activation Checklist

> **Current Overall Handover Status:** **`IN_PROGRESS` — `FULL_HANDOVER_COMPLETE: FALSE`**
> **Current Android `v1.3.0` Migration Status:** **`RELEASE_BLOCKED`** (separate gate in Group D)
> **Effective Date:** `2026-12-27` | **Baseline:** `main` `268c3c4` | `dev` `18db2b4` | PR #13 `63a0d05` (OPEN)
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## Status Summary Dashboard

| Group | Scope | Status | Blocking `FULL_HANDOVER_COMPLETE`? | Blocking `v1.3.0` Stable Release? |
| :--- | :--- | :---: | :---: | :---: |
| **A** | GitHub Repository, Promotion & `mobile-signing` Provisioning | `PENDING` | **YES** | **YES** |
| **B** | Offline Key Backup & Encrypted Handover to Dũng | `PENDING` | **YES** | No (CI can sign once Group A completes) |
| **C** | First Hardened `dev-build` Run & Obsolete Asset Cleanup | `PENDING` | **YES** | **Recommended** (validates real CI signing + IPA build) |
| **D** | First Stable `v1.3.0` Release Gate (`RELEASE_BLOCKED` Unblock) | `BLOCKED` | No (separate gate) | **YES** |

---

## Group A — GitHub Repository, Promotion & `mobile-signing`

### Mandatory Gates
- `[ ]` **A1.** Review and merge **PR #13** (`fix/env-signing-isolation-v1.3.0` @ `63a0d05`) into `dev` (`18db2b4`) via Merge Commit. *(Linux CI `51995459369` passed `1024/1025`, `0` fail, `1` skipped; `ecc-tools[bot]` comment `8100227753` triaged as `FALSE POSITIVE`.)*
- `[ ]` **A2.** Open, approve (under `main` ruleset `28351223`), and merge promotion PR **`dev` → `main`** (`268c3c4`) so hardened `release.yml` and `dev-build.yml` are active on the default branch (`workflow_dispatch` only appears once on `main`).
- `[ ]` **A3.** Delete stale **repository-level** secret `RELEASE_KEYSTORE_BASE64` (`updated_at: 2026-11-29T19:26:08Z`), and confirm **zero** of the 4 signing secret names exist at repo level. *(Owner-only provisioning script refuses `-Apply` while any of the 4 exist at repo level.)*
- `[ ]` **A4.** Verify GitHub Environment **`mobile-signing`** (`id: 32230763340`) still has `custom_branch_policies: true`, `protected_branches: false`, no required reviewer, and exact 2 allowed policies: `branch: dev` (`72758274`) and `tag: v*` (`72758278`).
- `[ ]` **A5.** Confirm collaborator audit (`valzevox` `admin`, `trandaidung44-droid` `write`, `0` pending invitations).
- `[ ]` **A6.** Execute owner-only secret-provisioning script with `-Apply` interactively (zero CLI passwords, zero immutable Base64 string, zero `RELEASE_KEYSTORE_BASE64` saved to disk) after `dev` and `main` both pass `StrictYaml12Loader` checks.
- `[ ]` **A7.** Verify post-apply metadata only: `mobile-signing` reports **`4 / 4` `PRESENT`** with fresh `updatedAt` timestamps; repo-level reports **`0 / 4`**; `production-signing` reports **`0 / 4`**.

### Optional Owner Governance Follow-Ups (Not Blocking Activation)
- `[ ]` **A8.** Decide whether to add a `creation` rule to tag ruleset `28351225` (`refs/tags/v*`).
- `[ ]` **A9.** Decide whether to add branch protection / required reviews on `dev` (weighing friction on `dev-build` workflow iterations).
- `[ ]` **A10.** Delete unused leftover GitHub Environment `production-signing` (`id: 32229952493`, `0` secrets).
- `[ ]` **A11.** Follow-up hardening PR: add `*.7z` to `.gitignore`, add `persist-credentials: false` to `ci.yml`/`integration.yml`, remove 10 dead `outputs:` lines (`dev-build.yml:116-121,381-386`), add `EclipseWidgets.appex/Info.plist` CI check, add IPA parity re-hash in `release.yml`, unify `retention-days` and `:app:assembleRelease`, add `length <= 18` to `dev-build.yml:89`, add `INT32_MAX` guard, pin third-party Actions by full commit SHA, and evaluate `allowed_actions: selected` / Dependabot / GitHub Org backup admin.

---

## Group B — Offline Key Custody & Encrypted Handover

- `[ ]` **B1.** Create an independent encrypted **offline backup** of `eclipse-mobile-production-v1.jks` (separate from primary `D:` drive) and verify SHA-256 equals `7C5D59CE66B0B5956A6A9104B29DE60CE7B987CB4226B4C00D0997748D8BC707`. *(Clears `OWNER_BACKUP_REQUIRED`.)*
- `[ ]` **B2.** Inspect/resolve stray drive-root Git metadata warning at `D:\.git` on the owner host (confirm it does not accidentally wrap staging paths).
- `[ ]` **B3.** Execute owner-only packaging script interactively with **`-CreateArchive`** (BitLocker `FullyEncrypted`/`On` verified, `OFFLINE_BACKUP_CONFIRMED`, `-mhe=on -mx=9 -p --`, **verify 7-Zip password prompt visibility** when `7z l -slt` stdout is captured, confirm `7z t` passes, empty-password header-encryption probe fails cleanly with zero leaked names, and passworded `7z l -slt` confirms exact 2 entries: `.jks` + public `.pem`).
- `[ ]` **B4.** Deliver **only** the `.7z` archive + its expected SHA-256 digest via Channel A (approved encrypted file channel).
- `[ ]` **B5.** Deliver `.7z` passphrase, `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` via Channel B (**separate** E2EE credential channel). Confirm **`RELEASE_KEYSTORE_BASE64` was NOT sent** and zero secrets entered chat/Git/Claude.
- `[ ]` **B6.** Dũng extracts `.jks` strictly to encrypted local storage outside Git repos, verifies `.jks` SHA-256 (`7C5D59CE...`), `.pem` SHA-256 (`8DFAE989...`), and `keytool -list -v` cert pin (`37ea7fbe...`, not `52780b5b...`) without printing passwords or literal alias.
- `[ ]` **B7.** Dũng acknowledges encrypted custody, offboarding/rotation obligations, and honest memory-handling limits (`.NET GC`, OS paging, `gh.exe` Go heap, `NetworkCredential` immutable strings cannot guarantee full physical RAM erasure).
- `[ ]` **B8.** Owner records acknowledgment metadata in the **owner-local custody transfer record** (never committed or shared with AI agents), and both sides delete temporary transfer copies of the `.7z`.

---

## Group C — First Hardened `dev-build` Run & Obsolete Asset Cleanup

- `[ ]` **C1.** Confirm `Eclipse Mobile Dev Build` (`dev-build.yml`) appears in GitHub Actions UI on default branch `main`.
- `[ ]` **C2.** Dispatch `Eclipse Mobile Dev Build` on branch **`dev`** (0 inputs) and confirm `preflight` → `build-apk` + `build-ipa` → `publish-dev-release` all succeed (green exit `0`).
- `[ ]` **C3.** Verify Android Universal APK (`Eclipse-dev-build.apk` == `Eclipse.apk`): `apksigner verify --verbose --print-certs` equals **`37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`** (single signer, rejects `52780b5b...` & `CN=Android Debug`), `applicationId` = `com.valzevox.eclipsemobile`, `versionCode` = `10300`, `versionName` = `1.3.0`.
- `[ ]` **C4.** Verify unsigned iOS preview IPA (`Eclipse-dev-build.ipa` == `Eclipse.ipa`): `Payload/App.app/Info.plist` **AND** `Payload/App.app/PlugIns/EclipseWidgets.appex/Info.plist` show `CFBundleShortVersionString = 1.3.0`, `CFBundleVersion = 10299.<runNumber>.<runAttempt>`, `MinimumOSVersion = 16.2`, and `codesign --verify --strict` fails as expected.
- `[ ]` **C5.** Verify `dev-latest.json` and `dev-sidestore.json` are present, accurate, and completely separate from stable `v1.2.0` (`490925650`, untouched — `latest.json` `914895132`).
- `[ ]` **C6.** **Only after C3–C5 pass**, delete the 4 obsolete legacy assets from `dev-build` (`462608724`): `Eclipse-dev-build-vivo.apk`, `Eclipse-vivo.apk`, old `latest.json`, old `sidestore.json`.
- `[ ]` **C7.** Verify basic physical-device install of `dev-build` APK (Android) and SideStore/AltStore import (iOS) — documenting honestly any item still `NOT DEVICE VERIFIED`.

---

## Group D — First Stable `v1.3.0` Release Gate (Clears `RELEASE_BLOCKED`)

- `[ ]` **D1.** Fix stale citations in `docs/release/universal-apk-migration-v1.3.0.md` (`:3` commit SHA, `:5` `MIGRATION_GUIDE_URL` line `:21`) and decide whether to upgrade `update-notifier.js` migration modal (clickable URL / Backup CTA) and `READ_MEDIA_AUDIO` / SAF handling before `v1.3.0`.
- `[ ]` **D2.** Owner approves the clean-break migration guide and user communication plan addressing the **`v1.2.0` Standard & Vivo bootstrap traps** (documented in [`ANDROID_SIGNING_KEY_MIGRATION.md`](./ANDROID_SIGNING_KEY_MIGRATION.md) §4).
- `[ ]` **D3.** Complete **physical-device migration QA** for all required scenarios (`v1.2.0` Standard `52780b5b...` → `v1.3.0` `37ea7fbe...`, `v1.2.0` Vivo fallback UX, Android 11+/13+ `Music/Eclipse/*.mka` Scoped Storage behavior, OriginOS Island, API 29 & 30+ fresh install, multi-profile Backup/Restore/Reconnect, live OTA E2E). Record real device/OS/build evidence.
- `[ ]` **D4.** Confirm `release_notes_v1.3.0.md` is present, non-empty, accurate, and merged to `main` (zero competitor brand names, clear Backup → Uninstall → Install → Restore guidance).
- `[ ]` **D5.** Owner approves and creates lightweight/annotated tag **`v1.3.0`** on the approved `origin/main` commit.
- `[ ]` **D6.** Verify `release.yml` succeeds end-to-end and creates a **Draft Release** (`draft: true`, `prerelease: false`, `make_latest: 'false'`).
- `[ ]` **D7.** Verify Draft Release assets: `Eclipse.apk` == `Eclipse-v1.3.0.apk` (`apksigner` `37ea7fbe...`, `10300`, `1.3.0`), `Eclipse.ipa` == `Eclipse-v1.3.0.ipa` (unsigned, `10300`, widget `Info.plist` checked manually), `latest.json` (no `packages.vivo`, valid SHA-512 & size), and `sidestore.json` (`10300`, `minOSVersion: 16.2`).
- `[ ]` **D8.** Owner manually promotes Draft `v1.3.0` → Published Latest Release.
- `[ ]` **D9.** Immediately open PR on `dev` bumping `package.json`, `package-lock.json`, and `project.pbxproj` to **`1.3.1`** (`10301`, iOS dev `10300.<run>.<attempt>`).

---

## Exact Prerequisite for `FULL_HANDOVER_COMPLETE: TRUE`

`FULL_HANDOVER_COMPLETE` transitions from **`FALSE`** to **`TRUE`** **if and only if**:

1. **Every mandatory gate in Group A (`A1`–`A7`) is `[x]` verified.**
2. **Every gate in Group B (`B1`–`B8`) is `[x]` verified** (including Dũng's custody acknowledgment recorded in the owner-local custody transfer record).
3. **Every gate in Group C (`C1`–`C7`) is `[x]` verified** (first real hardened `dev-build` executed, signed APK & unsigned IPA verified, 4 obsolete assets cleaned up).

*(Group D is the **independent `v1.3.0` stable release gate** controlling `ANDROID_SIGNING_KEY_MIGRATION.md` `RELEASE_BLOCKED` clearance. `FULL_HANDOVER_COMPLETE` may reach `TRUE` once A+B+C pass while `v1.3.0` remains `RELEASE_BLOCKED` pending physical-device migration QA.)*

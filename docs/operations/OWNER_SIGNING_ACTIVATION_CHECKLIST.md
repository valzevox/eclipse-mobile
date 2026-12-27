# Eclipse Mobile — Owner & Dũng Signing Activation Checklist

> **Effective Date:** `2026-12-27` | **Live Refs:** `main` `268c3c4` | `dev` `95d6f6e` (PR #13 **MERGED**) | PR #14 (**DRAFT** `dev` → `main`) | PR #15 (`5a0933d`, **OPEN** into `dev`)
> **Global Gates:** **`FULL_HANDOVER_COMPLETE: FALSE`** | **`ANDROID_SIGNING_KEY_MIGRATION: RELEASE_BLOCKED`** | **`STABLE_RELEASE_READY: BLOCKED`**
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## 1-Screen Action Sheet (Owner vs Dũng)

| # | Who | Action | Status | Blocks Handover? | Blocks `v1.3.0`? |
| :---: | :---: | :--- | :---: | :---: | :---: |
| **1** | Owner | Merge Wave 2 **PR #15** (`5a0933d`, SHA-pinned workflows, CI `52050187410` green) into `dev` | `OWNER_ACTION_REQUIRED` | Recommended | Recommended |
| **2** | Owner | Approve (`28351223`) & merge **DRAFT PR #14** (`dev` → `main`, CI `52049968551` green) via **Merge Commit** | `OWNER_ACTION_REQUIRED` | **YES** | **YES** |
| **3** | Owner | Add tag **`creation`** restriction on `refs/tags/v*` (`28351225` split-ruleset Option B recommended) & verify `gh api` | `OWNER_ACTION_REQUIRED` | **YES** | **YES** |
| **4** | Owner | Delete stale repo-level **`RELEASE_KEYSTORE_BASE64`** (`2026-11-29T19:26:08Z`); optionally delete unused `production-signing` (`32229952493`) | `OWNER_ACTION_REQUIRED` | **YES** | **YES** |
| **5** | Owner | Run provisioning dry-run (verify `dev` + `main` = `PASS`), then **`-Apply`** → confirm `mobile-signing` = **`4/4 PRESENT`**, repo = `0/4` | `OWNER_ACTION_REQUIRED` | **YES** | **YES** |
| **6** | Owner | Back up `.jks` to independent encrypted offline drive (`7C5D59CE...`), resolve stray **`D:\.git`** (`99.3 MB` rename `.bak`), run **`-CreateArchive`** | `OWNER_ACTION_REQUIRED` | **YES** | No |
| **7** | Owner | Send `.7z` via Channel A, passphrase + 3 creds via separate E2EE Channel B (**no** `RELEASE_KEYSTORE_BASE64`) | `OWNER_ACTION_REQUIRED` | **YES** | No |
| **8** | Dũng | Verify `.7z`/`.jks`/`.pem`/`keytool` (`37ea7fbe...`, no `-storepass`, no alias printed), send ack, delete temp `.7z` | `DUNG_ACTION_REQUIRED` | **YES** | No |
| **9** | Dũng | Dispatch **`Eclipse Mobile Dev Build`** on branch **`dev`**, verify APK (`37ea7fbe...`/`10300`) + IPA (`10299.x.y` + widget plist), delete 4 legacy `dev-build` assets | `DUNG_ACTION_REQUIRED` | **YES** | Recommended |
| **10** | Joint | Fix `docs/release/universal-apk-migration-v1.3.0.md` stale citations, approve clean-break comms + `READ_MEDIA_AUDIO`/modal decision, pass all **9 physical-device QA** scenarios | `BLOCKED` / `NOT_DEVICE_VERIFIED` | No | **YES** |

---

## Status Vocabulary Dashboard

| Group | Scope | Status | Blocking `FULL_HANDOVER_COMPLETE`? | Blocking `v1.3.0` Stable? |
| :--- | :--- | :---: | :---: | :---: |
| **A** | GitHub Repo, Promotion & `mobile-signing` Provisioning (`A1`–`A9`) | `OWNER_ACTION_REQUIRED` | **YES** | **YES** |
| **B** | Offline Key Backup, `D:\.git` & Encrypted Handover (`B1`–`B8`) | `OWNER_ACTION_REQUIRED` / `DUNG_ACTION_REQUIRED` | **YES** | No |
| **C** | First Hardened `dev-build` Run & Obsolete Asset Cleanup (`C1`–`C7`) | `DUNG_ACTION_REQUIRED` / `NOT_DEVICE_VERIFIED` | **YES** | Recommended |
| **D** | First Stable `v1.3.0` Release Gate (`D1`–`D9`) | `BLOCKED` | No | **YES** |

*(Strict status terms only: `PASS_VERIFIED`, `FAIL`, `BLOCKED`, `OWNER_ACTION_REQUIRED`, `DUNG_ACTION_REQUIRED`, `NOT_DEVICE_VERIFIED`, `NOT_APPLICABLE`, `UNRESOLVED`.)*

---

## Group A — GitHub Repository, Promotion & `mobile-signing`

- `[x]` **A1 — `PASS_VERIFIED`:** **PR #13** (`63a0d05`) **MERGED** into `dev` at **`95d6f6e`** (`2026-12-27T03:16:13Z`); CI [`52049431326`](https://github.com/valzevox/eclipse-mobile/actions/runs/52049431326) green (`1027/1028`, `0` fail, `1` skipped `ffmpeg`; bridge `5/5`). `fix/env-signing-isolation-v1.3.0` retained (`delete_branch_on_merge: false`).
- `[ ]` **A2 — `OWNER_ACTION_REQUIRED`:** Review & merge Wave 2 **PR #15** (`5a0933d`, SHA-pinned actions + Wave 2C cleanups; CI [`52050187410`](https://github.com/valzevox/eclipse-mobile/actions/runs/52050187410) `1029/1030` green; `StrictYaml12Loader` `safe: true`) into `dev` before promoting (recommended so `main` gets SHA-pinned workflows in one step).
- `[ ]` **A3 — `OWNER_ACTION_REQUIRED`:** Approve (under `main` ruleset `28351223`) and merge **DRAFT PR #14** (`dev` → `main`, CI [`52049968551`](https://github.com/valzevox/eclipse-mobile/actions/runs/52049968551) `success`) via **Merge Commit** so `dev-build.yml` and hardened `release.yml` are live on `main`.
- `[ ]` **A4 — `OWNER_ACTION_REQUIRED` (Wave 4):** Add **`creation`** restriction on `refs/tags/v*` via `https://github.com/valzevox/eclipse-mobile/settings/rules/28351225` (split-ruleset Option B in [`PRODUCTION_SIGNING_GOVERNANCE.md`](./PRODUCTION_SIGNING_GOVERNANCE.md) §6 recommended) with **only `Repository admin`** bypass; verify via `gh api` (never push a throwaway `v*` tag).
- `[ ]` **A5 — `OWNER_ACTION_REQUIRED` (Wave 5A):** Delete stale repo-level **`RELEASE_KEYSTORE_BASE64`** (`2026-11-29T19:26:08Z`), confirming `0/4` repo-level signing secrets.
- `[x]` **A6 — `PASS_VERIFIED`:** `mobile-signing` (`32230763340`) policies (`branch: dev` `72758274`, `tag: v*` `72758278`, no `required_reviewers`), collaborators (`valzevox` `admin`, `trandaidung44-droid` `write`, `0` invites), and `delete_branch_on_merge: false` (Wave 5C) re-verified live on `2026-12-27`. *(Re-check once right before `-Apply`.)*
- `[ ]` **A7 — `OWNER_ACTION_REQUIRED`:** Run owner-only provisioning script dry-run (`dev` + `main` both `PASS`), then **`-Apply`** interactively; verify metadata only: `mobile-signing` = **`4/4 PRESENT`**, repo-level = **`0/4`**, `production-signing` = **`0/4`**.
- `[ ]` **A8 — `OWNER_ACTION_REQUIRED` (optional, Wave 5B):** Delete unused environment `production-signing` (`id: 32229952493`, `0` secrets).
- `[ ]` **A9 — `UNRESOLVED` (hygiene follow-up):** Clarify unsigned `dung369` author/committer vs `trandaidung44-droid` `activity` push actor on `739e170` (no accusation; align commit identity/signing going forward) and decide whether to add low-friction `deletion`/`non_fast_forward` ruleset on `dev`.

---

## Group B — Offline Key Custody, `D:\.git` & Encrypted Handover

- `[ ]` **B1 — `OWNER_ACTION_REQUIRED`:** Create independent encrypted **offline backup** of `eclipse-mobile-production-v1.jks` (not `D:`; live `Get-Volume` shows zero removable drives attached) and confirm SHA-256 `7C5D59CE66B0B5956A6A9104B29DE60CE7B987CB4226B4C00D0997748D8BC707`.
- `[ ]` **B2 — `OWNER_ACTION_REQUIRED`:** Inspect stray hidden drive-root **`D:\.git`** (`62` files, `99,331,055` B, `99.8%` `objects/pack/tmp_pack_zMt4y1`, `origin.url` points to unrelated external repo) via `git -C D:\ log --stat -n 5`; reversibly rename `D:\.git` → `D:\.git.bak-20261227` once confirmed unneeded, and confirm dry-run warning clears.
- `[ ]` **B3 — `OWNER_ACTION_REQUIRED`:** Run owner-only packaging script interactively with **`-CreateArchive`** (`BitLocker FullyEncrypted/On` `PASS_VERIFIED`, `-mhe=on -mx=9 -p --`, verify prompt visibility, `7z t` pass, empty-password header probe fail cleanly, exact 2 entries).
- `[ ]` **B4 — `OWNER_ACTION_REQUIRED`:** Deliver **only** `.7z` archive + SHA-256 via Channel A (approved encrypted file channel).
- `[ ]` **B5 — `OWNER_ACTION_REQUIRED`:** Deliver `.7z` passphrase, `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` via Channel B (separate E2EE channel). Confirm **no** `RELEASE_KEYSTORE_BASE64` sent.
- `[ ]` **B6 — `DUNG_ACTION_REQUIRED`:** Extract strictly outside Git on encrypted disk, verify `.jks` (`7C5D59CE...`), `.pem` (`8DFAE989...`), and `keytool -list -v` (`37ea7fbe...`, not `52780b5b...`) with zero `-storepass` or printed alias.
- `[ ]` **B7 — `DUNG_ACTION_REQUIRED`:** Acknowledge encrypted custody, rotation/offboarding rules, and honest memory-handling limits (zero secrets/alias in ack).
- `[ ]` **B8 — `OWNER_ACTION_REQUIRED`:** Record ack metadata in owner-local custody transfer record (never committed/shared); both sides delete temporary `.7z` transfer copies.

---

## Group C — First Hardened `dev-build` Run & Obsolete Asset Cleanup

- `[ ]` **C1 — `BLOCKED` (until A3):** Confirm `Eclipse Mobile Dev Build` (`dev-build.yml`) appears in GitHub Actions UI on `main`.
- `[ ]` **C2 — `DUNG_ACTION_REQUIRED`:** Dispatch `Eclipse Mobile Dev Build` on branch **`dev`** (0 inputs); confirm `preflight` → `build-apk` + `build-ipa` → `publish-dev-release` green (`exit 0`).
- `[ ]` **C3 — `NOT_DEVICE_VERIFIED`:** Verify Android APK (`Eclipse-dev-build.apk` == `Eclipse.apk`): `apksigner verify --verbose --print-certs` = **`37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`**, `com.valzevox.eclipsemobile`, `10300`, `1.3.0`.
- `[ ]` **C4 — `NOT_DEVICE_VERIFIED`:** Verify unsigned iOS IPA (`Eclipse-dev-build.ipa` == `Eclipse.ipa`): `App.app/Info.plist` **AND** `PlugIns/EclipseWidgets.appex/Info.plist` show `1.3.0`, `10299.<run>.<attempt>`, `MinimumOSVersion = 16.2`, unsigned.
- `[ ]` **C5 — `NOT_DEVICE_VERIFIED`:** Confirm `dev-latest.json` and `dev-sidestore.json` present and separate from untouched `v1.2.0` (`490925650`, `latest.json` `914895132`, `310` downloads).
- `[ ]` **C6 — `DUNG_ACTION_REQUIRED` (after C3–C5):** Delete 4 obsolete assets from `dev-build` (`462608724`): `Eclipse-dev-build-vivo.apk` (`938146690`), `Eclipse-vivo.apk` (`938146691`), `latest.json` (`938146687`), `sidestore.json` (`938146684`).
- `[ ]` **C7 — `NOT_DEVICE_VERIFIED`:** Basic physical-device install of `dev-build` APK (Android) and AltStore/SideStore import (iOS).

---

## Group D — First Stable `v1.3.0` Release Gate (`ANDROID_SIGNING_KEY_MIGRATION: RELEASE_BLOCKED`)

- `[ ]` **D1 — `FAIL` / `OWNER_ACTION_REQUIRED`:** Fix stale citations in `docs/release/universal-apk-migration-v1.3.0.md` (`:3`, `:5`, Java path `io/github/cloverscripts/muriel/`) and decide pre- vs post-`v1.3.0` fixes for `update-notifier.js` modal and `READ_MEDIA_AUDIO` / SAF (`AndroidManifest.xml:123-124`).
- `[ ]` **D2 — `OWNER_ACTION_REQUIRED`:** Approve clean-break migration guide and user comms addressing the `v1.2.0` Standard & Vivo bootstrap traps.
- `[ ]` **D3 — `NOT_DEVICE_VERIFIED`:** Pass all **9 physical-device migration QA scenarios** in [`ANDROID_SIGNING_KEY_MIGRATION.md`](./ANDROID_SIGNING_KEY_MIGRATION.md) §6 with device/OS/API evidence.
- `[ ]` **D4 — `BLOCKED`:** Merge accurate non-empty `release_notes_v1.3.0.md` to `main` (Backup → Uninstall → Install → Restore guidance).
- `[ ]` **D5 — `OWNER_ACTION_REQUIRED`:** Owner approves and pushes tag **`v1.3.0`** on `origin/main`.
- `[ ]` **D6–D8 — `BLOCKED`:** Verify `release.yml` Draft Release (`draft: true`), confirm assets (`37ea7fbe...`, `10300`, unsigned IPA + widget plist, `latest.json` without `packages.vivo`, `sidestore.json`), then Owner publishes Draft → Latest.
- `[ ]` **D9 — `DUNG_ACTION_REQUIRED`:** Immediately bump `dev` to **`1.3.1`** (`10301`, iOS dev `10300.<run>.<attempt>`).

---

## Exact Prerequisite for `FULL_HANDOVER_COMPLETE: TRUE`

Transitions from **`FALSE`** to **`TRUE`** **if and only if** `A1`–`A7`, `B1`–`B8`, and `C1`–`C7` are all **`PASS_VERIFIED`**. Group D is the independent `v1.3.0` stable release gate (`RELEASE_BLOCKED` / `STABLE_RELEASE_READY: BLOCKED`).

# Eclipse Mobile — Signing Key Disaster Recovery Plan

> **Effective Date:** `2026-12-27` | **Repository:** `valzevox/eclipse-mobile` (`owner_type: User`, personal account)
> **Current Production Cert SHA-256:** `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`
> **Banned Historical Cert SHA-256:** `52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8`
> **Live DR Baseline:** `main` `268c3c4` | `dev` `95d6f6e` (PR #13 merged) | PR #14 DRAFT (`dev` → `main`) | PR #15 (`5a0933d`, SHA-pinned actions) | Offline backup: **`OWNER_ACTION_REQUIRED`** | `FULL_HANDOVER_COMPLETE: FALSE`
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## 1. Core Recovery Rules

1. **Key compromise ≠ GitHub access compromise:** Revoking GitHub `write` collaborator access or rotating a PAT **does NOT revoke offline `.jks` custody**. If a former maintainer or stolen laptop had access to the `.jks` and passwords, **mandatory key rotation** is the only remediation.
2. **GitHub log masking is best-effort:** Assume any secret printed to stdout/stderr, written to an artifact, exposed to an untrusted workflow/action, or committed to Git history (even briefly before force-push) is **permanently compromised**.
3. **Never reuse the banned historical key (`52780b5b...`):** Never fall back to it or to `CN=Android Debug` during recovery.
4. **No org co-admin fallback exists:** `valzevox/eclipse-mobile` is a personal-account repo (`owner_type: User`). Account lockout recovery depends on Owner 2FA recovery codes and offline backups.

---

## 2. Ten Incident Scenarios

| # | Scenario | Detection | Impact | Containment | Rotation Needed? | User Impact | Owner Approval |
| :---: | :--- | :--- | :--- | :--- | :---: | :--- | :---: |
| **1** | **Production `.jks` leaked/stolen with passwords (or `.7z` + passphrase exposed together)** | Push protection/secret alert, unauthorized APK with `37ea7fbe...`, device/cloud breach, or accidental upload | **Critical:** Adversary can sign official-identity APKs (`37ea7fbe...`) offline permanently | Freeze `release.yml` / remove `mobile-signing` secrets; revoke sessions/tokens; preserve logs; publish security advisory | **YES — MANDATORY** (new RSA-2048 JKS; ban `37ea7fbe...`) | **High:** Clean-break Backup → Uninstall → Install → Restore for all Android users | **Required** |
| **2** | **`.7z` archive leaked alone (passphrase separate) OR single password leaked alone (no `.jks`)** | Messaging/storage audit showing single-factor exposure | **High:** AES-256 `.7z` (`-mhe=on`) resists offline cracking only if passphrase is strong and unexposed | Delete exposed copy/message; verify second factor never touched same endpoint. Rotate keystore/key passwords locally **and** in `mobile-signing` if `.jks` stayed isolated; if **any doubt**, treat as Scenario #1 | **CONDITIONAL** (YES if both factors touched same endpoint) | None if password-only rotation succeeds; clean-break if escalated to #1 | **Required** |
| **3** | **Production `.jks` permanently lost / corrupted (all copies gone)** | SHA-256 mismatch (`!= 7C5D59CE...`), failed `keytool -list`, disk failure with zero offline backup | **Critical:** Cannot sign update-compatible `37ea7fbe...` APKs ever again | Verify every copy read-only first (owner primary, offline encrypted backup, Dũng's copy) — note offline backup is currently **`OWNER_ACTION_REQUIRED`** | **YES — MANDATORY** (new identity, permanent ban of unreachable `37ea7fbe...`) | **High:** Clean-break reinstall for all Android users | **Required** |
| **4** | **Maintainer (`trandaidung44-droid`) offboarding, role change, or device theft/compromise** | Planned departure, lost/stolen laptop, malware report, or suspected credential misuse | **Critical if compromised / High on offboarding:** Former holder retains offline `.jks` signing power even after GitHub removal | Remove `trandaidung44-droid`, verify `/invitations` = `0`, revoke deploy/session tokens, inspect `dev` commits & `dev-build` runs | **YES** (for theft/compromise/untrusted exit; strongly recommended on planned offboarding) | Clean-break reinstall if rotated | **Required** (record locally) |
| **5** | **GitHub collaborator account / PAT compromised (`.jks` local isolation checked)** | Unexpected commits on `dev`, unexpected `workflow_dispatch` runs, unfamiliar PRs/tags, GitHub alert | **High–Critical:** `write` access can push malicious `dev-build.yml` to unprotected `dev` (`protected: false`) and read `mobile-signing` secrets | Remove collaborator / revoke sessions & PATs; audit `activity` API actors, commits, runs, releases, and `v*` tags; clear `mobile-signing` secrets until `dev` is clean | **YES if** any workflow ran with `mobile-signing` access; **NO** only if audit proves zero secret execution and local `.jks` stayed isolated | Clean-break if rotated; zero if contained prior | **Required** |
| **6** | **Malicious/accidental `dev-build.yml` edit exfiltrating `mobile-signing` secrets** | Git diff review, unexpected job step/URL, CI anomaly, deployment log spike | **Critical:** Unprotected `dev` + no required reviewer lets any `write` push dump all 4 secrets | Cancel active runs; clear `mobile-signing` secrets; revert `dev` commit; audit logs/assets; consider temporary `dev` branch protection | **YES — MANDATORY** (assume all 4 secrets exposed) | Clean-break reinstall for all Android users | **Required** |
| **7** | **Compromised third-party Action or npm/Gradle dependency on `build-apk` runner** | Upstream advisory, unexpected outbound traffic, modified APK hash, unexpected step output | **Critical:** Co-tenant `npm ci` / `build.mjs` / `cap sync` / Gradle plugins share runner memory with `mobile-signing` signing step (PR #15 pins Actions by SHA, not npm/Gradle!) | Clear `mobile-signing` secrets; quarantine affected release/draft assets; verify SHA pins (`5a0933d`); audit lockfiles & APK hashes; warn users | **YES — MANDATORY** if untrusted code ran inside `build-apk` after `environment: mobile-signing` started | Clean-break reinstall + uninstall warning for tainted builds | **Required** |
| **8** | **Stale repo-level `RELEASE_KEYSTORE_BASE64` (`52780b5b...`, `2026-11-29T19:26:08Z`) reused or exposed** | Provisioning dry-run warning, pre-hardening `main` workflow run, or `52780b5b...` APK published | **High:** Pre-hardening `main` workflows lack `mobile-signing` gate; hardened `dev` workflows still reject `52780b5b...` | Delete stale repo-level `RELEASE_KEYSTORE_BASE64` (Wave 5A `OWNER_ACTION_REQUIRED`); confirm `0/4` repo-level secrets; quarantine any `52780b5b...` build | Already rotated (`52780b5b...` permanently banned); rotate again only if `37ea7fbe...` exposed | Users on `52780b5b...` already require clean-break migration | **Required** |
| **9** | **Unauthorized/premature `v*` tag push (missing `creation` rule in `28351225`) or premature Draft publish** | Unexpected `release.yml` run, unexpected `refs/tags/v*` tag, unexpected release notice | **Medium–High:** `write` can tag an `origin/main`-reachable commit and trigger `release.yml` (`draft: true`, `make_latest: 'false'`) | Cancel run; delete draft if unverified; note `28351225` blocks tag deletion/update unless adjusted; unpublish/prerelease if published prematurely; apply **Wave 4 split-ruleset `creation` restriction** | **NO** (unless signing workflow tampered or secrets exposed) | Premature `v1.3.0` triggers `v1.2.0` bootstrap trap — post notice immediately | **Required** |
| **10** | **Owner personal-account lockout (`valzevox`, `owner_type: User`)** | Lost 2FA device, lockout, suspension, or prolonged unavailability | **High (availability):** No one can manage `mobile-signing`, rulesets, repo settings, or `main` merges | Recover via offline 2FA recovery codes / GitHub Support; Dũng prepares non-admin PRs only. Long-term: evaluate GitHub Org with backup admin | **NO** if offline `.jks` secure; **YES** if account takeover occurred | Release/CI delays; installed apps keep working | **Owner / Recovery Codes** |

---

## 3. Clean-Break Emergency Key Rotation Procedure

Execute strictly when a scenario above marks **Rotation Needed = YES**:

1. **Freeze & Contain:** Remove all `4` secrets from `mobile-signing`; pause `dev-build.yml` / `release.yml` dispatches; revoke compromised collaborator/session tokens.
2. **Generate New Keystore Offline:** On a trusted BitLocker-encrypted host outside all Git repos, generate a new RSA-2048 `.jks` with distinct strong keystore & key passwords and a new alias (password manager only). Export public `.pem` and verify `0` `PRIVATE KEY` blocks.
3. **Create Two Independent Copies Immediately:** Store primary copy + independent encrypted offline backup with verified SHA-256 hashes before touching GitHub.
4. **Update Pin & Deny-List via PR:** Add the compromised cert SHA-256 to the banned list alongside `52780b5b...` and pin the new cert SHA-256 in `.github/workflows/release.yml`, `.github/workflows/dev-build.yml`, `docs/release-rules.md`, and operational docs. Update `ANDROID_SIGNING_KEY_MIGRATION.md` and keep `RELEASE_BLOCKED` until physical-device QA passes.
5. **Re-provision `mobile-signing`:** After the rotation PR merges through `dev` → `main` and passes `StrictYaml12Loader`, Owner populates `mobile-signing` (`4/4` secrets) using the owner-only script (`-Apply`).
6. **Re-Execute Handover (If Delegating):** Follow all 9 steps of [`DUNG_SIGNING_CREDENTIAL_CUSTODY.md`](./DUNG_SIGNING_CREDENTIAL_CUSTODY.md) with a fresh `.7z`, fresh passphrase, and fresh owner-local custody record entry.
7. **Verify, Advise Users & Release:** Run `dev-build`, confirm `apksigner` matches the **new** pin (rejects banned certs), publish an honest security advisory (**Backup → Uninstall → Install → Restore**), and complete real-device QA before approving the next stable release.

---

## 4. Readiness & Tabletop Review Cadence

- **Quarterly:** Confirm Owner offline backup is readable and SHA-256 matches `7C5D59CE...`; audit `gh api repos/valzevox/eclipse-mobile/collaborators?affiliation=all`, `/invitations`, and `activity` push actors; verify `mobile-signing` secret presence metadata (`4/4`, `0/4` repo-level).
- **On every maintainer change, identity mismatch (`UNRESOLVED`), or OS reinstall:** Re-evaluate Scenario #4 immediately and record custody status locally.

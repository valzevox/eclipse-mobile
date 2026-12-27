# Eclipse Mobile — Production Signing Governance (ADR)

> **Policy Status:** `PASS_VERIFIED` (decisions D1–D9 locked; enforcement split across live `origin/dev`, open Wave 2 PR #15, Draft promotion PR #14, and pending Owner actions)
> **Effective Date:** `2026-12-27` (live GitHub/local evidence window through `2026-12-27T03:30Z` UTC)
> **Repository:** `valzevox/eclipse-mobile` (personal-account public GitHub repository, `owner_type: User`)
> **Live Refs & PRs:** `main` @ `268c3c4bec55841e9777ded89d2542a86c2b6b13` | `dev` @ `95d6f6efc8bcdd62d349db53bd0cee87e651ddf2` (PR #13 **MERGED**) | PR #14 (**DRAFT** `dev` → `main`) | PR #15 (`5a0933d4742e6bd13ab6db03b3dbabcbce4a3c24`, **OPEN** into `dev`) | `docs/production-signing-governance` merged `origin/dev` (`95d6f6e`) at `109cb0d`
> **Handover Gate:** `FULL_HANDOVER_COMPLETE: FALSE` (`OWNER_ACTION_REQUIRED` / `DUNG_ACTION_REQUIRED`)
> **Android `v1.3.0` Migration Gate:** `ANDROID_SIGNING_KEY_MIGRATION: RELEASE_BLOCKED` | `STABLE_RELEASE_READY: BLOCKED` (see [`ANDROID_SIGNING_KEY_MIGRATION.md`](./ANDROID_SIGNING_KEY_MIGRATION.md))
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## 1. Context & Problem Statement

Through `v1.2.0` (`release id: 490925650`, tag `b87fe681ebe12a9b87128c2aad01df2a0e4b2078`), Eclipse Mobile shipped dual Android flavors signed with a historical keystore whose certificate SHA-256 is `52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8` and whose blob entered Git history. Moving a leaked keystore into GitHub Secrets does not revoke historical Git blobs. Live state as of `2026-12-27`:

- **PR #13 (`fix/env-signing-isolation-v1.3.0` @ `63a0d0557d6d6fc711965b8c39611b68157945d7`) is MERGED into `dev`** at **`95d6f6efc8bcdd62d349db53bd0cee87e651ddf2`** (`2026-12-27T03:16:13Z`, `merged_by: valzevox`; Linux CI [`52049431326`](https://github.com/valzevox/eclipse-mobile/actions/runs/52049431326) `PASS_VERIFIED`). Branch `fix/env-signing-isolation-v1.3.0` is retained (`delete_branch_on_merge: false`).
- **`origin/main` (`268c3c4`) still carries pre-hardening `.github/workflows/release.yml`** (missing `preflight`, missing `environment: mobile-signing`, missing `persist-credentials: false`, `rm -f` after upload, and `.github/workflows/dev-build.yml` absent). Promotion is open as **DRAFT PR #14** (`dev` → `main`).
- **Wave 2 supply-chain hardening & workflow cleanup is OPEN as PR #15** (`chore/workflow-supply-chain-and-cleanup-v1.3.0` @ `5a0933d4742e6bd13ab6db03b3dbabcbce4a3c24` into `dev`, CI [`52050187410`](https://github.com/valzevox/eclipse-mobile/actions/runs/52050187410) `PASS_VERIFIED`).
- **A stale repository-level secret** (`RELEASE_KEYSTORE_BASE64`, `updated_at: 2026-11-29T19:26:08Z`) remains `PRESENT`; `mobile-signing` holds `0 / 4` secrets.
- The repository has exact two human write-access collaborators: owner `valzevox` (`admin`, id `236244420`) and trusted primary maintainer Dũng Trần (`trandaidung44-droid`, `write`, id `362767065`), with `0` pending invitations.

This Architecture Decision Record (ADR) codifies the nine owner-approved governance decisions, live GitHub trust boundary, credential taxonomy, Wave 2 SHA-pinning & co-tenancy threat model, `739e170` identity-mismatch audit, Wave 4/5 governance decisions, and residual risks.

---

## 2. Nine Owner-Approved Decisions

| ID | Decision | Operational Rule & Status |
| :--- | :--- | :--- |
| **D1** | **Single production signing identity** | One RSA-2048 production cert (`CN=Eclipse Mobile Release`, `SHA256withRSA`, valid `2026-12-27` to `2054-05-14`, SHA-256 `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`) signs both `dev-build` Pre-release APKs and stable `vX.Y.Z` Android APKs so both share update compatibility on `com.valzevox.eclipsemobile`. (`PASS_VERIFIED` policy) |
| **D2** | **Historical key & debug key banned** | Compromised historical cert (`52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8`) and `CN=Android Debug` are permanently rejected in both `dev-build.yml` and `release.yml`. Exact single-signer digest pinning is mandatory. (`PASS_VERIFIED` on `dev`; `BLOCKED` on `main` until PR #14 merges) |
| **D3** | **Clean-break Android migration (no v3 lineage)** | Moving from `v1.2.0` (`52780b5b...`) or legacy `com.spotify.music` to Universal `v1.3.0` (`37ea7fbe...`, `com.valzevox.eclipsemobile`) uses **Backup → Uninstall → Install → Restore → Reconnect**. APK Sig Scheme v3 proof-of-rotation is `NOT_APPLICABLE` (see [`ANDROID_SIGNING_KEY_MIGRATION.md`](./ANDROID_SIGNING_KEY_MIGRATION.md)). |
| **D4** | **GitHub Environment isolation (`mobile-signing`)** | All four signing inputs reside strictly in GitHub Environment `mobile-signing` (`id: 32230763340`, `custom_branch_policies: true`, allowed refs: `branch: dev` [`72758274`] and `tag: v*` [`72758278`], no `required_reviewers`). Zero repo-level fallback secrets permitted. Leftover `production-signing` (`id: 32229952493`, `0` secrets) is superseded. (`PASS_VERIFIED` policy; `OWNER_ACTION_REQUIRED` secret provisioning) |
| **D5** | **Trusted primary maintainer delegation** | Owner `valzevox` (`admin`) retains sole repo admin, secret provisioning, ruleset control, `main` merge approval, and stable release approval. Dũng Trần (`trandaidung44-droid`, `write`) is authorized to dispatch `dev-build` and receive the encrypted `.jks` plus separate-channel credentials for local verification/signing — **without** receiving `RELEASE_KEYSTORE_BASE64`, owner PATs, or owner-only scripts. (`PASS_VERIFIED` policy; `OWNER_ACTION_REQUIRED` handover) |
| **D6** | **Strict workflow split (`dev-build.yml` vs `release.yml`)** | `.github/workflows/dev-build.yml` is `workflow_dispatch`-only on `refs/heads/dev` (0 inputs, `prerelease: true`, `make_latest: 'false'`, mutable `dev-build` tag, separate `dev-latest.json` / `dev-sidestore.json`). `.github/workflows/release.yml` is `push.tags: ['v*']`-only (no `workflow_dispatch`), requires `origin/main` ancestry + `release_notes_<tag>.md`, and uploads with `draft: true`, `prerelease: false`, `make_latest: 'false'`. (`PASS_VERIFIED` on `dev`; `BLOCKED` on `main` until PR #14 merges) |
| **D7** | **Option A manual development update channel** | In-app `src/renderer/ui/update-notifier.js` queries stable `releases/latest` only (`:354`, `:375`). GitHub never serves `prerelease: true` from `releases/latest`. No in-app dev/beta/prerelease auto-updater exists. (`PASS_VERIFIED` static) |
| **D8** | **Cross-channel versioning rule** | Android `dev-build` keeps SemVer `versionCode` (`10300` for `1.3.0`; no `github.run_number` bump) so future stable `v1.3.0` (`10300`) and `v1.3.1` (`10301`) are never blocked as downgrades. iOS `dev-build` uses `CFBundleVersion = (versionCode - 1).<runNumber>.<runAttempt>` (e.g., `10299.1.1`) via `deriveDevIosBuildVersion` in `.github/sidestore-source.js`. (`PASS_VERIFIED` static; `NOT_DEVICE_VERIFIED` runtime) |
| **D9** | **Zero-secret repository & agent boundary** | Private keys, `.jks`, `.7z`, passwords, literal key alias, Base64 keystore data, owner-only scripts, and the owner-local custody transfer record never enter Git, PRs, Issues, logs, docs, chat, or AI agent contexts. `FULL_HANDOVER_COMPLETE` stays `FALSE` until every mandatory gate in [`OWNER_SIGNING_ACTIVATION_CHECKLIST.md`](./OWNER_SIGNING_ACTIVATION_CHECKLIST.md) passes. (`PASS_VERIFIED`) |

---

## 3. Owner vs Maintainer Scope Matrix

Live collaborator audit (`gh api repos/valzevox/eclipse-mobile/collaborators?affiliation=all` and `/invitations`): **exact 2 write-access accounts, `0` pending invitations** (`PASS_VERIFIED`).

| Responsibility | Owner (`valzevox`, `admin`, id `236244420`) | Dũng (`trandaidung44-droid`, `write`, id `362767065`) |
| :--- | :--- | :--- |
| Repo admin, rulesets (`28351223`, `28351225`), optional `dev` protection | **Exclusive** | None |
| Remove stale repo-level `RELEASE_KEYSTORE_BASE64` (Wave 5A) & provision `mobile-signing` (`4/4`) | **Exclusive** | None |
| Delete unused `production-signing` environment (`id: 32229952493`, Wave 5B) | **Exclusive** | None |
| Offline encrypted `.jks` backup, `D:\.git` cleanup & owner-only scripts | **Exclusive** | None |
| Approve & merge promotion PR #14 (`dev` → `main`) via **Merge Commit** (`28351223`) | **Required final approval** | Open/update PRs, review code/tests/docs |
| Push branches, merge PRs into `dev`, dispatch `dev-build.yml` on `dev` (post-promotion) | Allowed | **Allowed** |
| Verify `.jks` SHA-256 & cert pin locally after encrypted separate-channel handover | Allowed | **Required on receipt** |
| Local production-compatible signed Android builds (post-handover) | Allowed | **Allowed (encrypted local storage)** |
| Post-first-build cleanup of 4 obsolete `dev-build` assets | Allowed | **Allowed after verification** |
| Cut stable `vX.Y.Z` tag & publish Draft Release (`draft: true` → Published) | **Explicit approval required** | Preparation & QA only; do not tag/publish unilaterally |

---

## 4. Key Custody Warning (Delegation Beyond GitHub Permissions)

> **Critical Governance Fact:** Transferring `eclipse-mobile-production-v1.jks` plus its passwords grants **true cryptographic custody delegation** beyond GitHub `write` collaborator permissions. Any holder of the `.jks` file and passwords can sign **official-identity Eclipse Mobile APKs** (`37ea7fbe...`) **offline**, completely outside GitHub Actions, branch protection, PR reviews, or Environment policies.

- **Revoking GitHub `write` access does NOT revoke offline `.jks` custody.** If the trusted maintainer is offboarded or a local device holding the `.jks` is lost or compromised, **full key rotation** is mandatory (see [`SIGNING_KEY_DISASTER_RECOVERY.md`](./SIGNING_KEY_DISASTER_RECOVERY.md)).
- Always distinguish **GitHub collaborator/token compromise** (revoke access, audit pushes/runs, check whether local `.jks` stayed isolated) from **signing key compromise** (forced rotation + clean-break user migration).

---

## 5. Four-Item Credential Taxonomy & `mobile-signing` Secret Rules

| Secret Name (in `mobile-signing`) | Classification | Live Presence (`2026-12-27`) | Distribution & Handling Rule |
| :--- | :--- | :---: | :--- |
| `ECLIPSE_KEYSTORE_PASSWORD` | **Secret credential** | `mobile-signing`: `MISSING` (`0/4`) \| Repo: `MISSING` | Owner password manager + `mobile-signing`. Never logged, committed, or sent with `.7z`. |
| `ECLIPSE_KEY_PASSWORD` | **Secret credential** | `mobile-signing`: `MISSING` (`0/4`) \| Repo: `MISSING` | Distinct secret credential. Same strict handling as `ECLIPSE_KEYSTORE_PASSWORD`. |
| `ECLIPSE_KEY_ALIAS` | **Key entry identifier** | `mobile-signing`: `MISSING` (`0/4`) \| Repo: `MISSING` | Stored in Environment for workflow uniformity; **never** committed to public repo, PRs, docs, logs, or AI prompts. |
| `RELEASE_KEYSTORE_BASE64` | **Private keystore representation** | `mobile-signing`: `MISSING` (`0/4`) \| Repo: **`PRESENT`** (`2026-11-29T19:26:08Z`) | Base64 raw `.jks` bytes — **NEVER** repo-level, **NEVER** sent to Dũng. Generated strictly during owner `-Apply`. Stale repo entry = `OWNER_ACTION_REQUIRED` (delete). |

### Mandatory `mobile-signing` Contract (Live on `dev` @ `95d6f6e` & PR #15 @ `5a0933d`)
1. **Only `build-apk`** in `.github/workflows/dev-build.yml` (`:113` at `95d6f6e`) and `.github/workflows/release.yml` (`:57` at `95d6f6e`) declares `environment: mobile-signing`.
2. `preflight`, `build-ipa`, `publish-release`, `publish-dev-release`, `ci.yml`, `integration.yml`, and `ios-preview.yml` carry **zero** `secrets.*` references and **zero** `environment:` bindings.
3. All four `secrets.*` bindings are **step-scoped `env:` only** (`release.yml:108,124-126` at both `95d6f6e` and `5a0933d`; `dev-build.yml:171,188-190` at `95d6f6e`) — zero workflow/job-level `secrets.*`, zero `secrets[` / `toJSON(secrets)`, zero `$GITHUB_ENV`, zero `${{ }}` shell interpolation inside `run:`.
4. Decode strictly with `umask 077` and `printf '%s' ... | base64 -d > android/eclipse-release.jks`, and delete with `if: always()` `rm -f android/eclipse-release.jks` **before** `upload-artifact` (`release.yml:372-374`; `dev-build.yml:362-364` at `95d6f6e`).
5. **Owner provisioning validator compatibility:** `StrictYaml12Loader` (from the owner-only provisioning script, source never committed) returned `safe: true, issues: []` against both live `origin/dev` (`95d6f6e`, `PASS_VERIFIED`) **and** Wave 2 PR #15 SHA-pinned workflows (`5a0933d`, `PASS_VERIFIED`). Live `origin/main` (`268c3c4`) returns `FAIL` until PR #14 merges.

---

## 6. Live GitHub Trust Boundary & Fixed Wave 4 / Wave 5 Decisions

Snapshot verified live via `gh api` on `2026-12-27`:

| Control / Setting | Live State | Status | Trust-Boundary Implication & Decision |
| :--- | :--- | :---: | :--- |
| Repo visibility, security & `delete_branch_on_merge` | `public`, `private: false`, `allow_forking: true`, `delete_branch_on_merge: false`, `secret_scanning: enabled`, `secret_scanning_push_protection: enabled`, `dependabot_security_updates: disabled`, `secret_scanning_non_provider_patterns: disabled` | `PASS_VERIFIED` | **Wave 5C fixed decision:** keep `delete_branch_on_merge: false` (retains `fix/env-signing-isolation-v1.3.0`). Push protection does not catch custom passwords/Base64. |
| `main` branch (`268c3c4`) | `protected: true`; Ruleset `28351223` (`active`, `bypass_actors: []`, PR review=1, `dismiss_stale_reviews_on_push: true`, `require_extra_approval_for_unattributed_changes: true`, `allowed_merge_methods: [merge, squash, rebase]`); classic `/protection` `enforce_admins: false`, `required_signatures: false` | `PASS_VERIFIED` | Ruleset `28351223` is authoritative no-bypass layer. Promote PR #14 using **Merge Commit** (`allow_merge_commit: true`). |
| `dev` branch (`95d6f6e`) | **`protected: false`** (`/protection` HTTP 404, effective rules `[]`) | `PASS_VERIFIED` | **Explicit trade-off (do NOT silently break Dũng's workflow):** Dũng merges PRs and dispatches `dev-build.yml` on `dev`; adding PR+review rules turns `valzevox` into a bottleneck for every `dev` edit. Residual risk: any `write` collaborator/token can push a modified `dev-build.yml` accessing `mobile-signing` secrets. Optional future hardening: low-friction `deletion` + `non_fast_forward` ruleset only. |
| `refs/tags/v*` ruleset `28351225` | `active`, `bypass_actors: []`; rules: **`[deletion, update]`** (**`creation` rule STILL MISSING**) | `OWNER_ACTION_REQUIRED` | **Wave 4:** Apply UI steps below (single-ruleset or split-ruleset option) to restrict `v*` tag creation to `Repository admin` only without breaking `dev-build`. |
| `refs/tags/dev-build` (`049f48f`) | Mutable lightweight tag outside `refs/tags/v*` (release `462608724`, `prerelease: true`, 8 legacy assets) | `PASS_VERIFIED` | Deliberately mutable so `dev-build.yml` advances it; untouched since `2026-12-25T02:54Z`. |
| GitHub Actions policy & SHA pinning | `enabled: true`, `allowed_actions: all`, `sha_pinning_required: false`, `default_workflow_permissions: read`, `can_approve_pull_request_reviews: false` | `PASS_VERIFIED` (PR #15 open) | Live `dev` (`95d6f6e`) still uses mutable `@v4`/`@v3`/`@v2`. **PR #15 (`5a0933d`)** pins all 7 third-party actions across all 5 workflows by exact dereferenced commit SHA (see §7). |
| `mobile-signing` (`32230763340`) | `can_admins_bypass: true`, `branch_policy` only (`branch: dev` `72758274`, `tag: v*` `72758278`), no `required_reviewers`, `0/4` secrets | `OWNER_ACTION_REQUIRED` | Policy `PASS_VERIFIED`; secrets `0/4` until Wave 5 activation sequence completes. |
| Stale repo secret `RELEASE_KEYSTORE_BASE64` | `PRESENT` (`created_at`/`updated_at: 2026-11-29T19:26:08Z`) | `OWNER_ACTION_REQUIRED` | **Wave 5A fixed decision:** **DELETE** before `-Apply` (provisioning script refuses `-Apply` if any of the 4 names exist at repo level). |
| Unused env `production-signing` (`32229952493`) | `required_reviewers: [valzevox]`, `prevent_self_review: true`, `tag: v*` (`72757025`), `0/4` secrets | `OWNER_ACTION_REQUIRED` | **Wave 5B fixed decision:** superseded by `mobile-signing` (`0` secrets); optional non-blocking Owner cleanup. |
| `origin/main` (`268c3c4`) workflows | 4 workflow files (`dev-build.yml` absent; `release.yml` pre-hardening) | `BLOCKED` | Resolved when Owner approves and merges **DRAFT PR #14** (`dev` → `main`) after optional PR #15 merge into `dev`. |
| Commit `739e170` identity mismatch | Author/committer unsigned `dung369` (`id: 214440292`, not in collaborators) vs GitHub `activity` API `push` actor `trandaidung44-droid` (`id: 362767065`, `2026-12-27T00:59:24Z`) | `UNRESOLVED` | GitHub `activity` API (`id: 56871869711`) proves push actor is `trandaidung44-droid`; `events` API has no `PushEvent` for `739e170`. Commit is unsigned, so author-vs-pusher operator linkage remains **`UNRESOLVED`** (no accusation or inference). Same unsigned `dung369` pattern appears on `c90f031`, `4a7c7f1`, `4b6a406`, `18db2b4`. Zero workflow/signing files touched (`15` UI/lyrics/i18n/test files; `0` overlap with PR #13). |
| Host `D:\.git` stray metadata | Hidden directory (`62` files, `99,331,055` B / ~94.7 MiB; 99.8% is `objects/pack/tmp_pack_zMt4y1`), `HEAD: refs/heads/master`, `origin.url` points to an unrelated external repository | `OWNER_ACTION_REQUIRED` | Owner inspects locally (`git -C D:\ log --stat -n 5` and `D:\.git\config`), then **reversibly renames** `D:\.git` → `D:\.git.bak-20261227` (do not delete blindly) and re-runs dry-run to clear the warning. |

### Wave 4 — Exact Owner GitHub UI Steps for Tag `creation` Restriction (`28351225`)

1. Open `https://github.com/valzevox/eclipse-mobile/settings/rules/28351225` (**Settings → Rules → Rulesets → `Protect release tags`**).
2. Confirm **Enforcement status** = `Active` and **Target tags** = include `refs/tags/v*` (exclude empty; does **not** match `refs/tags/dev-build`).
3. **Option A (single ruleset `28351225`):** Check **Restrict creations** alongside existing `Restrict updates` and `Restrict deletions`; under **Bypass list → + Add bypass**, add **only `Repository admin`** (`RepositoryRole`, `actor_id: 5`, mode `Always`). *Caveat: this also lets admin bypass `update`/`deletion` on existing `v*` tags.*
4. **Option B (recommended split-ruleset alternative for strict immutability):** Leave `28351225` as `deletion` + `update` with `bypass_actors: []` (non-bypassable even by admin), and create a **second** tag ruleset **`Restrict release tag creation`** targeting `refs/tags/v*` with **only `Restrict creations`** and bypass list **only `Repository admin` (`Always`)**.
5. **Verify via `gh api`:** Inspect `28351225` (or the new split ruleset ID) and confirm `rules` contains `{"type":"creation"}`, `bypass_actors` contains **only** `{"actor_id":5,"actor_type":"RepositoryRole","bypass_mode":"always"}`, and Owner sees `"current_user_can_bypass":"always"`.
6. **Confirm Dũng denied without pushing a real `v*` tag:** Never push a throwaway `v*` tag on `valzevox/eclipse-mobile` (triggers `release.yml`), and note `git push --dry-run` does **not** reliably evaluate server-side rulesets. Rely on the API contract (Dũng is `write`, not `admin`) or test on a separate throwaway repo mirroring the same ruleset. `dev-build` remains outside `refs/tags/v*` (`NOT_DEVICE_VERIFIED` until first post-promotion dispatch).

### Exact 6-Step Owner Secret Activation Sequence

1. **Promote hardened workflows to `main`:** Merge Wave 2 PR #15 into `dev` (recommended before promotion), then Owner approves (`28351223`) and merges **PR #14** (`dev` → `main`) via **Merge Commit**.
2. **Enforce Wave 4 tag `creation` rule** using Option A or Option B above and verify via `gh api`.
3. **Delete stale repo-level secret `RELEASE_KEYSTORE_BASE64`** (Wave 5A; confirm `0/4` repo-level); optionally delete unused `production-signing` (`32229952493`, Wave 5B).
4. **Re-verify `mobile-signing` + read-only dry-run:** Confirm `mobile-signing` policies (`dev`, `v*`), collaborators (`valzevox` `admin`, `trandaidung44-droid` `write`, `0` invites), then run the owner-only provisioning script **without `-Apply`** and confirm BOTH `dev` and `main` workflow checks = `PASS`, repo-level = `0/4`, local `.jks`/`.pem`/`37ea7fbe...` match.
5. **Provision 4 secrets interactively (`-Apply`)** on the BitLocker-encrypted Owner host (zero CLI passwords, zero Base64 written to disk/chat/AI/Dũng).
6. **Verify post-apply metadata only:** Confirm `mobile-signing` = **`4/4 PRESENT`** with fresh `updatedAt`, repo-level = **`0/4`**, `production-signing` (if kept) = **`0/4`** — then proceed to first hardened `dev-build` dispatch on `dev`.

---

## 7. Wave 2 Supply-Chain Hardening (PR #15 @ `5a0933d`), CI Evidence & Threat Model

### Open PR Inventory
- **PR #13 (`63a0d05` → `dev`):** **MERGED** as **`95d6f6e`** (`2026-12-27T03:16:13Z`). CI [`52049431326`](https://github.com/valzevox/eclipse-mobile/actions/runs/52049431326) `PASS_VERIFIED` (bridge `5/5`, unit `1027/1028` pass, `0` fail, `1` skipped `ffmpeg`, Debug APK `com.valzevox.eclipsemobile` / `10300` / `1.3.0`, fail-closed signing `exit 1`). `ecc-tools[bot]` comment `8100227753` triaged as step-scoped heuristic false positive (`release.yml:108,124-126`).
- **PR #14 (`dev` `95d6f6e` → `main` `268c3c4`):** **OPEN / DRAFT** ([`#14`](https://github.com/valzevox/eclipse-mobile/pull/14), `44` files `+3443/-543`, `9` commits, `0` merge conflicts, `mergeStateStatus: BLOCKED` pending review under `28351223`). PR CI [`52049968551`](https://github.com/valzevox/eclipse-mobile/actions/runs/52049968551) **`completed`/`success`** (`PASS_VERIFIED`).
- **PR #15 (`5a0933d` → `dev` `95d6f6e`):** **OPEN / CLEAN** ([`#15`](https://github.com/valzevox/eclipse-mobile/pull/15), `12` files `+280/-71`, NOT merged). CI [`52050187410`](https://github.com/valzevox/eclipse-mobile/actions/runs/52050187410) `PASS_VERIFIED` (bridge `5/5`, unit `1029/1030` pass, `0` fail, `1` skipped `ffmpeg`, focused 6 suites `65/65` local, `StrictYaml12Loader` `safe: true, issues: []`). `ecc-tools[bot]` comment `8110759244` (`PR Config Audit`) triaged as identical pre-existing step-scoped false positive (`0` diff lines on `secrets.*` vs `95d6f6e`).

### Verified Immutable Action SHAs in PR #15 (`5a0933d`, All 5 Workflows)

| Action | Major | Exact Tag | Dereferenced Commit SHA | Commit Date (UTC) |
| :--- | :---: | :---: | :--- | :--- |
| `actions/checkout` | `v4` | `v4.4.0` | `11d5960a326750d5838078e36cf38b85af677262` | `2026-07-16T19:43:47Z` |
| `actions/setup-node` | `v4` | `v4.4.0` | `49933ea5288caeca8642d1e84afbd3f7d6820020` | `2025-04-02T19:20:51Z` |
| `actions/setup-java` | `v4` | `v4.9.1` | `cf277c60eb25467037889841efdb72551f06f6c3` | `2026-08-04T15:48:38Z` |
| `gradle/actions/setup-gradle` | `v3` | `v3.5.0` | `d9c87d481d55275bb5441eef3fe0e46805f9ef70` | `2024-07-15T19:00:43Z` |
| `actions/upload-artifact` | `v4` | `v4.6.2` | `ea165f8d65b6e75b540449e92b4886f43607fa02` | `2025-03-19T17:34:59Z` |
| `actions/download-artifact` | `v4` | `v4.3.0` | `d3f86a106a0bac45b974a628896c90dbdf5c8093` | `2025-04-24T16:25:03Z` |
| `softprops/action-gh-release` | `v2` | `v2.6.2` | `3bb12739c298aeb8a4eeaf626c5b8d85266b0e65` | `2026-04-12T03:31:51Z` |

### Wave 2C Cleanups Closed by PR #15 (`5a0933d`, Pending Merge)
- Added `*.7z` to `.gitignore` and `persist-credentials: false` to `ci.yml`/`integration.yml` (now all 5 workflows).
- Removed 10 dead `outputs:` lines referencing `steps.meta.outputs.*` from `dev-build.yml` (`build-apk`, `build-ipa`).
- Added `CFBundleVersion` length `<= 18` Bash 3.2 guard in `dev-build.yml` `preflight`, and `INT32_MAX` (`2147483647`) overflow guards in `.github/validate-release-tag.js` and `android/app/build.gradle`.
- Added `Payload/App.app/PlugIns/EclipseWidgets.appex/Info.plist` presence + version/build parity checks in `dev-build.yml` and `release.yml` (`NOT_DEVICE_VERIFIED` on live macOS runner; widget `CFBundleIdentifier` and `MinimumOSVersion` not separately asserted).
- Unified `./gradlew :app:assembleRelease --no-daemon`, aligned `retention-days: 7` on APK/IPA artifacts, and added IPA pair allowlist + SHA-512 equality checks in `release.yml` `publish-release`.

### Co-Tenancy Threat Model Note (`build-apk`)
On `build-apk` (`environment: mobile-signing`), third-party code (`npm ci`, `node mobile/build.mjs`, `npx cap sync android`, Gradle plugins/dependencies) executes inside the same runner lifecycle as Android signing secrets. SHA-pinning removes mutable-tag substitution on GitHub Actions steps; step-scoped `env:`, `umask 077`, `always()` keystore cleanup, `persist-credentials: false`, and pinned signer SHA-256 verification limit blast radius, but do **not** isolate against a compromised npm/Gradle dependency executing inside the same job.

### Baseline Doc Drift & Memory-Handling Notes
- **`v1.2.0` `latest.json` (`914895132`, `987` B):** live `download_count` is **`310`** (earlier docs listed `300`/`301`).
- **`docs/release/universal-apk-migration-v1.3.0.md` (untouched in this docs PR):** stale citations remain at `:3` (`429d6947...` + `PR #4`) and `:5` (`update-notifier.js:11` vs actual `:21`); follow-up PR should update it and note the actual Java path `android/app/src/main/java/io/github/cloverscripts/muriel/{AppUpdater,MediaControlsPlugin}.java`.
- **Owner-only local scripts (`2026-12-27`):** AST `0` errors (`2287` / `4919` tokens), forbidden-pattern scans `0` hits (actual `ZeroFreeBSTR` paired with explicit physical-RAM disclaimer, `0` overclaims), read-only dry-runs `exit 0` (`dev` workflow check `PASS`, `main` `FAIL` expected until PR #14 merges). `-CreateArchive` and `-Apply` remain **not executed**.
- **Memory-handling honesty:** Neither PowerShell scripts nor local Gradle commands can guarantee full physical RAM erasure (unpinned .NET GC relocation, paging/hibernation/crash dumps, console buffers, `7z.exe`, `gh.exe` Go heap, JVM child processes).

---

## 8. Remaining Post-Activation Hardening Backlog

1. Merge PR #15 (`5a0933d`) into `dev` and promote PR #14 (`dev` → `main`) via Merge Commit.
2. Add tag `creation` restriction on `refs/tags/v*` (Wave 4, Option B split-ruleset recommended).
3. Update stale citations in `docs/release/universal-apk-migration-v1.3.0.md` and consider asserting widget `CFBundleIdentifier` / `MinimumOSVersion` in CI.
4. Evaluate two-job compile-vs-sign separation for `build-apk` if runner co-tenancy risk needs reduction, plus `allowed_actions: selected`, `sha_pinning_required: true`, Node 24 action upgrades, Dependabot, and GitHub Org backup admin.
5. Delete unused `production-signing` (`id: 32229952493`, Wave 5B) if confirmed unneeded; optionally add `deletion` + `non_fast_forward`-only ruleset on `dev`.

# Eclipse Mobile — Production Signing Governance (ADR)

> **Status:** `ACCEPTED (POLICY) — ENFORCEMENT PENDING PR #13 PROMOTION & SECRET PROVISIONING`
> **Effective Date:** `2026-12-27` (live evidence window through `2026-12-26T19:37Z` UTC)
> **Repository:** `valzevox/eclipse-mobile` (personal-account public GitHub repository, `owner_type: User`)
> **Baseline Commits:** `main` @ `268c3c4bec55841e9777ded89d2542a86c2b6b13` | `dev` @ `18db2b4f1b575a165e4e1ffdee106995df9f07ac` | PR #13 head (`fix/env-signing-isolation-v1.3.0`) @ `63a0d0557d6d6fc711965b8c39611b68157945d7`
> **Handover Status:** `IN_PROGRESS` (`FULL_HANDOVER_COMPLETE: FALSE`)
> **Android `v1.3.0` Migration Status:** `RELEASE_BLOCKED` (see [`ANDROID_SIGNING_KEY_MIGRATION.md`](./ANDROID_SIGNING_KEY_MIGRATION.md))
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys:** **NONE**

---

## 1. Context & Problem Statement

Through `v1.2.0` (`release id: 490925650`, tag `b87fe681ebe12a9b87128c2aad01df2a0e4b2078`), Eclipse Mobile shipped dual Android flavors signed with a historical keystore whose certificate SHA-256 is `52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8` and whose blob entered Git history. Moving a leaked keystore into GitHub Secrets does not revoke historical Git blobs. At the same time:

- `origin/main` and `origin/dev` still carry **pre-hardening** `.github/workflows/release.yml` (no `environment:` gate, missing `persist-credentials: false`, `rm -f` keystore cleanup after `upload-artifact`, and `workflow_dispatch` on `dev` in `origin/dev`).
- A **stale repository-level secret** (`RELEASE_KEYSTORE_BASE64`, `updated_at: 2026-11-29T19:26:08Z`) remains present on `valzevox/eclipse-mobile`.
- The repository has two human write-access collaborators: owner `valzevox` (`admin`) and trusted primary maintainer Dũng Trần (`trandaidung44-droid`, `write`).

This Architecture Decision Record (ADR) codifies the nine owner-approved governance decisions, the live GitHub trust boundary, credential taxonomy, custody delegation risk, and residual gaps that must stay explicit until remediation or promotion completes.

---

## 2. Nine Owner-Approved Decisions

| ID | Decision | Operational Rule & Rationale |
| :--- | :--- | :--- |
| **D1** | **Single production signing identity** | One RSA-2048 production certificate (`CN=Eclipse Mobile Release`, `SHA256withRSA`, valid `2026-12-27` to `2054-05-14`, SHA-256 `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358`) signs both `dev-build` Pre-release APKs and stable `vX.Y.Z` Android APKs so both share update compatibility on `com.valzevox.eclipsemobile`. |
| **D2** | **Historical key & debug key banned** | The compromised historical certificate (`52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8`) and `CN=Android Debug` are permanently rejected in both `dev-build.yml` and `release.yml`. Exact single-signer digest pinning is mandatory. |
| **D3** | **Clean-break Android migration (no v3 lineage)** | Moving from `v1.2.0` (`52780b5b...`) or legacy `com.spotify.music` to Universal `v1.3.0` (`37ea7fbe...`, `com.valzevox.eclipsemobile`) uses **Backup → Uninstall → Install → Restore → Reconnect**. APK Signature Scheme v3 proof-of-rotation is rejected (see [`ANDROID_SIGNING_KEY_MIGRATION.md`](./ANDROID_SIGNING_KEY_MIGRATION.md)). |
| **D4** | **GitHub Environment isolation (`mobile-signing`)** | All four signing inputs reside strictly in GitHub Environment `mobile-signing` (`id: 32230763340`, `custom_branch_policies: true`, allowed refs: `branch: dev` [`72758274`] and `tag: v*` [`72758278`], no required reviewer gate). Zero repository-level fallback secrets are permitted. Leftover environment `production-signing` (`id: 32229952493`, `0` secrets) is unused and superseded. |
| **D5** | **Trusted primary maintainer delegation** | Owner `valzevox` (`admin`) retains sole repository administration, secret provisioning, ruleset control, `main` merge approval, and stable release approval. Dũng Trần (`trandaidung44-droid`, `write`) is authorized to dispatch `dev-build` and receive the encrypted `.jks` plus separate-channel credentials for local verification/signing — **without** receiving `RELEASE_KEYSTORE_BASE64`, owner PATs, or owner-only scripts. |
| **D6** | **Strict workflow split (`dev-build.yml` vs `release.yml`)** | `.github/workflows/dev-build.yml` is `workflow_dispatch`-only on `refs/heads/dev` (0 inputs, `prerelease: true`, `make_latest: 'false'`, mutable `dev-build` tag, separate `dev-latest.json` / `dev-sidestore.json`). `.github/workflows/release.yml` is `push.tags: ['v*']`-only (no `workflow_dispatch`), requires `origin/main` ancestry + `release_notes_<tag>.md`, and uploads strictly with `draft: true`, `prerelease: false`, `make_latest: 'false'`. |
| **D7** | **Option A manual development update channel** | In-app `src/renderer/ui/update-notifier.js` queries stable `releases/latest` only (`:354`, `:375`). GitHub never serves `prerelease: true` from `releases/latest`. No in-app dev, beta, or prerelease auto-updater exists. |
| **D8** | **Cross-channel versioning rule** | Android `dev-build` keeps SemVer `versionCode` (`10300` for `1.3.0`; no `github.run_number` bump) so future stable `v1.3.0` (`10300`) and `v1.3.1` (`10301`) are never blocked as downgrades. iOS `dev-build` uses `CFBundleVersion = (versionCode - 1).<runNumber>.<runAttempt>` (e.g., `10299.1.1`) via `deriveDevIosBuildVersion` in `.github/sidestore-source.js`. |
| **D9** | **Zero-secret repository & agent boundary** | Private keys, `.jks`, `.7z`, passwords, literal key alias, Base64 keystore data, owner-only scripts, and the owner-local custody transfer record never enter Git, PRs, Issues, logs, docs, chat, or AI agent contexts. `FULL_HANDOVER_COMPLETE` stays `FALSE` until every mandatory gate in [`OWNER_SIGNING_ACTIVATION_CHECKLIST.md`](./OWNER_SIGNING_ACTIVATION_CHECKLIST.md) passes. |

---

## 3. Owner vs Maintainer Scope Matrix

Live collaborator audit (`gh api repos/valzevox/eclipse-mobile/collaborators --paginate` and `/invitations`): **exact 2 write-access accounts, `0` pending invitations**.

| Responsibility | Owner (`valzevox`, `admin`) | Dũng (`trandaidung44-droid`, `write`) |
| :--- | :--- | :--- |
| Repository administration, rulesets (`28351223`, `28351225`), optional `dev` protection | **Exclusive** | None |
| Remove stale repo-level `RELEASE_KEYSTORE_BASE64` & provision `mobile-signing` secrets (`4/4`) | **Exclusive** | None |
| Delete unused `production-signing` environment (`id: 32229952493`) | **Exclusive** | None |
| Maintain offline encrypted `.jks` backup & owner-only packaging/provisioning scripts | **Exclusive** | None |
| Approve & merge promotion PR (`dev` → `main`) under ruleset `28351223` | **Required final approval** | Open/update PRs, review code/tests/docs |
| Push branches, merge PRs into `dev`, dispatch `dev-build.yml` on `dev` (post-promotion) | Allowed | **Allowed** |
| Verify `.jks` SHA-256 & cert pin locally after encrypted separate-channel handover | Allowed | **Required on receipt** |
| Run local production-compatible signed Android builds (post-handover) | Allowed | **Allowed (encrypted local storage)** |
| Post-first-build cleanup of 4 obsolete `dev-build` assets | Allowed | **Allowed after verification** |
| Cut stable `vX.Y.Z` tag & publish Draft Release (`draft: true` → Published) | **Explicit approval required** | Preparation & QA only; do not tag/publish unilaterally |

---

## 4. Key Custody Warning (Delegation Beyond GitHub Permissions)

> **Critical Governance Fact:** Transferring `eclipse-mobile-production-v1.jks` plus its passwords grants **true cryptographic custody delegation** beyond GitHub `write` collaborator permissions. Any holder of the `.jks` file and passwords can sign **official-identity Eclipse Mobile APKs** (`37ea7fbe...`) **offline**, completely outside GitHub Actions, branch protection, PR reviews, or Environment policies.

- **Revoking GitHub `write` access does NOT revoke offline `.jks` custody.** If the trusted maintainer is offboarded or a local device holding the `.jks` is lost or compromised, **full key rotation** is mandatory (see [`SIGNING_KEY_DISASTER_RECOVERY.md`](./SIGNING_KEY_DISASTER_RECOVERY.md)).
- Always distinguish **GitHub collaborator/token compromise** (revoke access, audit pushes/runs, assess whether local `.jks` remained isolated) from **signing key compromise** (forced rotation + clean-break user migration).

---

## 5. Four-Item Credential Taxonomy & `mobile-signing` Secret Rules

Do not conflate these four items in docs, scripts, or reviews:

| Secret Name (in `mobile-signing`) | Classification | Distribution & Handling Rule |
| :--- | :--- | :--- |
| `ECLIPSE_KEYSTORE_PASSWORD` | **Secret credential** | Stored in owner password manager and `mobile-signing`. Never logged, committed, or sent in the same channel as `.7z`. |
| `ECLIPSE_KEY_PASSWORD` | **Secret credential** | Distinct secret credential. Same strict handling as `ECLIPSE_KEYSTORE_PASSWORD`. |
| `ECLIPSE_KEY_ALIAS` | **Key entry identifier** | Not a cryptographic secret, **yet** stored in `mobile-signing` for workflow uniformity and **never** committed to the public repo, PRs, docs, logs, or AI prompts. |
| `RELEASE_KEYSTORE_BASE64` | **Private keystore representation** | Base64-encoded raw `.jks` private key bytes — **NEVER** public data, **NEVER** stored at repo level, and **NEVER** sent to Dũng. Generated strictly during owner-run GitHub Environment provisioning. |

### Mandatory `mobile-signing` Rules (PR #13 @ `63a0d05`)
1. **Only `build-apk`** in `.github/workflows/dev-build.yml` (`:113`) and `.github/workflows/release.yml` (`:57`) may declare `environment: mobile-signing`.
2. `preflight`, `build-ipa`, `publish-release`, `publish-dev-release`, `ci.yml`, `integration.yml`, and `ios-preview.yml` must have **zero** `secrets.*` references and **zero** `environment:` binding.
3. All four `secrets.*` bindings must remain **step-scoped `env:` only** (`dev-build.yml:171,188-190`; `release.yml:108,124-126`) — zero workflow/job-level `secrets.*`, zero `secrets[` / `toJSON(secrets)`, zero `$GITHUB_ENV`, zero `${{ }}` shell interpolation inside `run:`.
4. Decode strictly with `umask 077` and `printf '%s' ... | base64 -d > android/eclipse-release.jks` (`dev-build.yml:178-179`; `release.yml:114-115`), and delete with `if: always()` `rm -f android/eclipse-release.jks` **before** `upload-artifact` (`dev-build.yml:362-364`; `release.yml:372-374`).
5. **Current live secret state:** `mobile-signing` has **`0 / 4`** secrets; `production-signing` has **`0 / 4`** secrets; **repo-level** has stale `RELEASE_KEYSTORE_BASE64` (`PRESENT`, `2026-11-29T19:26:08Z`) which must be removed before `-Apply`.

---

## 6. Live GitHub Trust Boundary & Security Posture

Snapshot verified via `gh api` on `2026-12-26`/`2026-12-27`:

| Control / Setting | Live State | Trust-Boundary Implication & Residual Risk |
| :--- | :--- | :--- |
| Repository visibility & `delete_branch_on_merge` | `public`, `private: false`, `allow_forking: true`, `delete_branch_on_merge: false` | Source, workflow files, and release assets are public; merged branches remain until deleted manually. |
| `main` branch (`268c3c4`) | `protected: true`; Ruleset `28351223` (`active`, `bypass_actors: []`, PR review=1, `dismiss_stale_reviews_on_push: true`, `require_extra_approval_for_unattributed_changes: true`, `allowed_merge_methods: [merge, squash, rebase]`); classic `/protection` has `enforce_admins: false`, `required_signatures: false` | Ruleset `28351223` is the authoritative no-bypass layer for `main`. Classic `enforce_admins: false` is weaker on paper but constrained by the active ruleset. |
| `dev` branch (`18db2b4`) | **`protected: false`** (HTTP 404) | **Accepted residual risk:** `dev` is unprotected and `mobile-signing` has no `required_reviewers` (`can_admins_bypass: true`). Any `write` collaborator can push changes to `dev-build.yml` on `dev` and run arbitrary code with all four `mobile-signing` secrets. |
| `refs/tags/v*` ruleset `28351225` | `active`, `bypass_actors: []`; rules: `deletion`, `update` (**`creation` rule missing**) | Any `write` user can create a `v*` tag on an `origin/main`-reachable commit and trigger `release.yml` (non-`main` commits are still blocked by `origin/main` ancestry in `validate-release-tag.js`). Owner approval is required by policy; adding a `creation` rule is an optional hardening follow-up. |
| `refs/tags/dev-build` (`049f48f`) | Mutable lightweight tag (outside `v*` ruleset) | Deliberately mutable so `dev-build.yml` can advance it to the latest `dev` commit. Currently still points to the `2026-11-23` commit until first post-promotion `dev-build` run. |
| GitHub Actions policy | `enabled: true`, `allowed_actions: all`, `sha_pinning_required: false`, `default_workflow_permissions: read`, `can_approve_pull_request_reviews: false` | Third-party actions use mutable major tags (`@v4`, `@v3`, `@v2`: 14 uses in `dev-build.yml`, 13 in `release.yml`). Supply-chain compromise of an unpinned action or npm/Gradle dependency could execute on the co-tenant `build-apk` runner alongside signing. |
| Security analysis flags | `secret_scanning: enabled`, `secret_scanning_push_protection: enabled`, `dependabot_security_updates: disabled`, `secret_scanning_non_provider_patterns: disabled`, `secret_scanning_validity_checks: disabled` | Push protection covers provider-formatted tokens only; custom keystore passwords and arbitrary Base64 blobs are **not** caught by default secret-scanning patterns. |
| `origin/main` & `origin/dev` workflows | Pre-hardening (`dev-build.yml` absent; `release.yml` lacks `environment:` and `persist-credentials: false`, deletes keystore after upload) | **Hardening is NOT live yet** until PR #13 (`63a0d05`) merges into `dev` and promotes via `dev` → `main`. |
| Unused environment `production-signing` | `id: 32229952493`, `required_reviewers: [valzevox]`, `tag: v*`, `0` secrets | Leftover from commit `06f461c`. Superseded by `mobile-signing`; delete only upon owner decision. |
| Repo `.gitignore` (`63a0d05`) | Ignores `.env`, `*.jks`, `*.keystore`, `*.p12`, `*.pfx`, `*.key`, `*.pem` — **missing `*.7z`** | Encrypted handover archives could be accidentally staged if placed inside a repo checkout. Never place `.7z` files inside Git; add `*.7z` to `.gitignore` in a follow-up PR. |
| `ci.yml` & `integration.yml` | `0` secrets; missing `persist-credentials: false` on checkouts | Low-severity hardening gap (`ios-preview.yml`, `dev-build.yml`, and `release.yml` already set `persist-credentials: false`). |

---

## 7. Known Workflow, Audit & Evidence Notes (As of `63a0d05`)

- **CI Run [`51995459369`](https://github.com/valzevox/eclipse-mobile/actions/runs/51995459369)** (`pull_request`, `headSha: 63a0d05`, `completed`/`success`): `1025` tests | `1024` pass | `0` fail | `0` cancelled | `1` skipped (`35634.48ms`); debug APK built (`BUILD SUCCESSFUL in 2m 11s`); fail-closed signing verified (`exit 1`).
- **`ecc-tools[bot]` comment `8100227753`** (`2026-12-26T19:15:22Z`): `3 passed / 2 neutral / 1 failed` (`[high] Environment variable with secret exposed (.github/workflows/release.yml)`). Triaged as **`FALSE POSITIVE`** — matches step-scoped `secrets.*` → `env:` at `release.yml:108,124-126`, while identical bindings in `dev-build.yml:171,188-190` were not flagged. Check publication was denied due to missing `Checks: read and write`.
- **Workflow defects & drift (non-blocking for PR #13, recommended follow-up):**
  1. `dev-build.yml:116-121` (`build-apk`) and `:381-386` (`build-ipa`) declare 10 dead `outputs:` lines referencing `steps.meta.outputs.*` (which only exists in `preflight`).
  2. `release.yml:380,568` omits `retention-days` (defaults to `90d`) whereas `dev-build.yml:370,524` sets `7d`.
  3. `release.yml:147` runs `./gradlew assembleRelease --no-daemon` vs `dev-build.yml:203` `./gradlew :app:assembleRelease --no-daemon`.
  4. `dev-build.yml:507-517` and `release.yml:521-549` inspect `Payload/App.app/Info.plist` only — `PlugIns/EclipseWidgets.appex/Info.plist` is not yet inspected in CI.
  5. `release.yml:497,720-724` does not re-hash IPAs inside `publish-release` (unlike `dev-build.yml:646-651`).
- **Baseline doc drift notes:**
  - `docs/release-rules.md` was unchanged in commit `63a0d05` alone, **but** PR #13 overall (`origin/dev..63a0d05`) modifies it (`+11/-9` across `06f461c` & `3eceaa5`).
  - Live `v1.2.0` `latest.json` (`914895132`, `987` B) download count is **`301`** (earlier external docs listed `300`).
- **Owner-only local scripts hardening:** Both owner-only local PowerShell scripts (packaging & GitHub Environment provisioning — source never committed or reproduced here) passed Windows PowerShell `5.1` AST parsing (`0` errors), forbidden-pattern scans (`0` hits), mocked contract tests (`3/3` header-encryption probe, `10/10` `StrictYaml12Loader` adversarial tests), and read-only dry-runs (`exit 0`) after fixing case-insensitive `SECRETS` regex, `preflight.outputs` / `ios_build_version` validation, extra write-scope / `write-all` / `run:`-expression checks, blocking `-Apply` if **any** of the 4 secret names exist at repo level, pending `/invitations` warning, pre-upload empty-`SecureString` validation, and an explicit empty-password `7z l -slt -p --` header-encryption probe. Live `-CreateArchive` and `-Apply` remain **not yet executed**.
- **Memory-handling honesty:** Neither PowerShell scripts nor local Gradle commands can guarantee full physical RAM erasure. Unpinned .NET GC relocation, Windows paging/hibernation/crash dumps, console host keystroke buffers, `7z.exe`, `gh.exe` (Go heap), and JVM child processes are outside script-level zeroing control.

---

## 8. Recommended Future Hardening Backlog (Post-Activation)

1. Pin all third-party GitHub Actions by full commit SHA and consider `allowed_actions: selected`.
2. Add a `creation` rule to tag ruleset `28351225` (`refs/tags/v*`) or restrict `dev` pushes via branch ruleset with required PR reviews (note: balancing friction for `dev-build`).
3. Add `*.7z` to `.gitignore` and `persist-credentials: false` to `ci.yml` and `integration.yml`.
4. Clean up `dev-build.yml` dead `outputs:` lines (`L116-121,381-386`), unify `retention-days`, unify `:app:assembleRelease`, add `EclipseWidgets.appex/Info.plist` CI check, and add IPA parity re-hash in `release.yml`.
5. Delete unused GitHub Environment `production-signing` (`id: 32229952493`) once owner confirms it is no longer needed.
6. Consider separating `build-apk` compilation (`npm ci`, `build.mjs`, `cap sync`) from signing in a two-job design if runner co-tenancy risk needs reduction.

# Eclipse Mobile v1.3.0 — Release Final Report (Pre-Promotion Gate Status)

> **Status:** **NO-GO FOR PRODUCTION RELEASE** — Automated CI and remediation PRs #5–#8 are merged and green on `origin/dev` @ `429d6947eb0da025be3be0a36cdaa77dcca57245`, **but** production release remains blocked on **P0-1/P0-2** signing rotation & secrets, open **P1-1/P1-3/P1-4** items, **ECC Tools** (`2 failed action_required`), **PR #4** owner review/merge to `main`, signed Draft Release execution, and **all 9 real-device QA scenarios** (`UNVERIFIED`).
> **Do NOT treat `v1.3.0` as ready to publish or already released.**

---

## 1. Authoritative Snapshot (2026-12-26)

- **Repository:** `valzevox/eclipse-mobile`
- **`origin/main`:** `049f48f36efe330daf7e3197a57a8edd834659e2` (`v1.1.0`)
- **`origin/dev`:** `429d6947eb0da025be3be0a36cdaa77dcca57245` (`v1.3.0`, `versionCode 10300`, `514` tracked files)
- **Published `v1.2.0` (`origin`):** `b87fe681ebe12a9b87128c2aad01df2a0e4b2078` (local lightweight tag `v1.2.0`: `92a1a8d5b1b382df4bc684f214973993feb2b231`)
- **PR #4 (`dev` -> `main`):** `OPEN` | `MERGEABLE` | `mergeStateStatus: BLOCKED` | `reviewDecision: REVIEW_REQUIRED` (0/1 approving review)
- **Tags / Releases:** Zero `v1.3*` tags, zero Draft Releases, latest published release = `v1.2.0` (`2026-12-21T08:52:16Z`).
- **Commit ranges:**
  - `b87fe68..429d694` (`v1.2.0..dev`): **62 total / 53 non-merge** (`181 files changed, +48419/-29519`)
  - `049f48f..429d694` (`main..dev`, PR #4): **222 commits** (`415 files changed, +74135/-35419`)
  - `049f48f..b87fe68` (`main..v1.2.0`): **160 commits** (already shipped in `v1.2.0`)
  - `2656d50..429d694` (PRs #5–#8): **13 files changed, +2193/-340**

---

## 2. Merged Pull Requests (`dev`)

| PR | Branch (`headSha`) | Merge Commit | Merged At (UTC) | Key Deliverable |
| :-: | :--- | :--- | :--- | :--- |
| #1 | `fix/mobile-release-readiness-v1.3.0` (`30ec052`) | `4667ce6e63df6f29f4aefd90cda9c73f21e251d2` | `2026-12-25T20:01:54Z` | Fail-closed signing, updater integrity, SideStore alignment, `v1.3.0` bump |
| #2 | `fix/backup-credential-safety-v1.3.0` (`76cffc9`) | `a28888e0dd18d6525cdf11efc002c0155d87d50e` | `2026-12-25T20:03:44Z` | Exclude ListenBrainz token & device-bound keys from backup/restore |
| #3 | `release/v1.3.0-prep` (`5f81608`) | `2656d502cbee9eab15c8dba6454b1c7ceba9e4bb` | `2026-12-25T20:40:18Z` | Single Universal APK migration, main-only guard, exact-boundary `aapt2` CI gate |
| #5 | `fix/mobile-release-workflow-safety-v1.3.0` (`7833378`) | `ea6703a2436b8e8510a50babb277795c75c979fe` | `2026-12-25T21:13:06Z` | Tag-push-only `release.yml`, pre-build gates, `Inspect Release APK Metadata` (`P1-5` closed) |
| #6 | `fix/mobile-tls-verification-v1.3.0` (`ad75f39`) | `062ceaffc8f925d44a651db50e4d0ceb9e10f494` | `2026-12-25T21:13:13Z` | Strict TLS + redirect refusal in ZingMP3 requests (`P1-2` closed) |
| #7 | `fix/mobile-security-evidence-v1.3.0` (`8321fbb`) | `b3e2cd3fa6e764d355d0fad291f9014cd8a1a959` | `2026-12-25T21:13:19Z` | Hardened `mobile/shims/crypto.js`, 9 tests, refreshed security audit (`P1-3`/`P1-4` added) |
| #8 | `fix/mobile-lastfm-credential-ownership-v1.3.0` (`c13c80b`) | `429d6947eb0da025be3be0a36cdaa77dcca57245` | `2026-12-25T21:13:25Z` | Last.fm env override/disable hooks, fail-closed guards, backup/test cleanup (`P1-1` OPEN) |

---

## 3. Live Verification Summary (`429d694`)

- **Live `dev` push CI `51848843787`:** `success` (`3m15s`), **980 tests | 979 pass | 0 fail | 1 skipped | `34979.47ms`**, exact-1 Universal Debug APK (`com.valzevox.eclipsemobile` / `10300` / `1.3.0`, `9.8M`, APK SHA-256 `96492d44365350bf7bee84fcc23f3043807fcd5d6564dde7f7f9f7d745b9dd28`, zip SHA-256 `2b42e54e676e0e2b17aaa95ddc7b51b5d74f3d6999092e4240f00ccfdcb93022`), fail-closed `:app:validateSigningRelease` (`6s`).
- **Live PR #4 `pull_request` CI `51848849802`:** `success` (`2m41s`), **980 tests | 979 pass | 0 fail | 1 skipped | `33747.49ms`**, exact-1 Universal Debug APK (`com.valzevox.eclipsemobile` / `10300` / `1.3.0`, `9.8M`, APK SHA-256 `3b4848f9b9270b1722db6cbb91d09187b147ca241f3b8e29cb30452477ec2c28`, zip SHA-256 `71270c84cff2437dc449194372a84570b98af73f17ca53c0ffa8da8f5148df55`), fail-closed `:app:validateSigningRelease` (`6s`).
- **ECC Tools on PR #4 (comment `8076004272`, `2026-12-25T21:15:21Z`):** **NOT green** — `2 passed | 2 neutral | 2 failed (action_required)` (`PR Config Audit`, `Security Evidence`).

---

## 4. Gate Status (A–D)

| Gate | Status | Summary |
| :--- | :--- | :--- |
| **A — Code, Remediation & CI (`dev` @ `429d694`)** | **PASS (Debug CI only)** | PRs #1–#3, #5–#8 merged; `51848843787` and `51848849802` green |
| **B — PR #4 Promotion & ECC Tools** | **BLOCKED** | PR #4 requires 1 approving review; ECC Tools has 2 `action_required` failures and denied `Checks: read and write` |
| **C — Security & Signing Ownership** | **BLOCKED** | `P0-1`/`P0-2` signing rotation & secrets, `P1-1` Last.fm ownership, `P1-3` Genius token, `P1-4` mobile `ytm-auth.js` + iOS `Directory.Documents` |
| **D — Signed Production Build & Real-Device QA** | **UNVERIFIED** | Signed `assembleRelease`, tag-push Draft Release, macOS unsigned IPA, and all 9 real-device QA scenarios unexecuted |

---

## 5. Exact Owner Decisions & Next Actions

See full 18-section dossier: `docs/release/eclipse-mobile-v1.3.0-final-security-and-pr-readiness.md`.
1. **P0-1 / P0-2:** Generate a new Android release keystore offline, approve clean-break cutover, replace `RELEASE_KEYSTORE_BASE64`, and populate `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS`.
2. **P1-1:** Select Last.fm Option 1 (strict Model A BYO, remove `src/server/server.js:7943-7944`) or Option 2 (Model B backend proxy).
3. **P1-3:** Confirm ownership of `GENIUS_CLIENT_TOKEN` (`src/server/server.js:3824`, `scripts/probe-genius.js:9`) and rotate/replace.
4. **P1-4:** Prioritize native Keystore/Keychain `__eclipseHardwareVault` wiring, remove silent `enc: true` Base64 fallback in `ytm-auth.js`, and move iOS encrypted files out of `Directory.Documents`.
5. **ECC Tools / PR #4:** Grant `Checks: read and write` (optional check publication), add CI SARIF/scanner evidence if required to clear `Security Evidence`, confirm `workflow_dispatch` removal tradeoff on `release.yml`, approve and merge PR #4 (plus this docs refresh PR) before tagging `v1.3.0` on `main`.
6. **Gate D:** Push `v1.3.0` tag on `main` only after Gates B–C clear; verify signed Draft Release assets, `latest.json`, unsigned IPA, and execute all 9 real-device QA scenarios before promoting from Draft.

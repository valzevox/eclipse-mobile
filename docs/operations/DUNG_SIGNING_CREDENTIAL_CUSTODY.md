# Eclipse Mobile — Signing Credential Custody & Encrypted Handover Procedure

> **Status:** `IN_PROGRESS — ARCHIVE NOT CREATED, CREDENTIALS NOT DELIVERED` (`FULL_HANDOVER_COMPLETE: FALSE`)
> **Effective Date:** `2026-12-27`
> **Repository:** `valzevox/eclipse-mobile`
> **Owner:** `valzevox` (`admin`) | **Authorized Recipient:** Dũng Trần (`trandaidung44-droid`, `write`)
> **Secrets / Passwords / Literal Key Alias / Base64 / Private Keys / Custody Record Contents:** **NONE**

---

## 1. Purpose & Scope

This document defines the exact custody split, encrypted handover procedure, local storage standards, and honest runtime memory limits for delegating Eclipse Mobile's production Android signing keystore to the trusted primary maintainer (`trandaidung44-droid`).

**Warning:** Holding `eclipse-mobile-production-v1.jks` and its passwords allows signing official-identity APKs (`37ea7fbe...`) **outside GitHub**. Revoking GitHub `write` access does **not** revoke offline keystore custody; offboarding or suspected device compromise requires full key rotation (see [`SIGNING_KEY_DISASTER_RECOVERY.md`](./SIGNING_KEY_DISASTER_RECOVERY.md)).

---

## 2. Public Identity Metadata (Safe to Share)

| Artifact | Value |
| :--- | :--- |
| Keystore filename | `eclipse-mobile-production-v1.jks` (`2,119` B) |
| Keystore file SHA-256 | `7C5D59CE66B0B5956A6A9104B29DE60CE7B987CB4226B4C00D0997748D8BC707` |
| Public certificate filename | `eclipse-mobile-production-v1-cert.pem` (`1,084` B, `0` `PRIVATE KEY` blocks) |
| Public `.pem` file SHA-256 | `8DFAE98950015B325AA43401B2270857B62324DA2B7D85BCE376AC5C674F9759` |
| Pinned certificate SHA-256 (**ACCEPT**) | `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358` |
| Compromised legacy cert SHA-256 (**BANNED**) | `52780b5b45e7d663a74ca1ee31e4cffa1e2444fe6fd9448818a49a88f9c6f2a8` |
| Subject DN / Algorithm / Validity | `CN=Eclipse Mobile Release` \| `RSA 2048` / `SHA256withRSA` \| `2026-12-27` to `2054-05-14` |

---

## 3. Owner Keeps vs Dũng Receives

| Item | Classification | Owner Keeps | Dũng Receives | Rule |
| :--- | :--- | :---: | :---: | :--- |
| `eclipse-mobile-production-v1.jks` | Private keystore | **Yes** (primary + offline encrypted backup) | **Yes** (inside encrypted `.7z` only) | Never commit, upload to cloud sync, or share with AI agents. |
| `eclipse-mobile-production-v1-cert.pem` | Public certificate | **Yes** | **Yes** (inside `.7z` and safe share package) | Public metadata only; zero `PRIVATE KEY` blocks. |
| `ECLIPSE_KEYSTORE_PASSWORD` | Secret credential | **Yes** (password manager + `mobile-signing`) | **Yes** (separate E2EE channel) | Never sent with `.7z`; never echoed or pasted into chat/logs. |
| `ECLIPSE_KEY_PASSWORD` | Secret credential | **Yes** (password manager + `mobile-signing`) | **Yes** (separate E2EE channel) | Distinct password; same rule as keystore password. |
| `ECLIPSE_KEY_ALIAS` | Key entry identifier | **Yes** (password manager + `mobile-signing`) | **Yes** (separate E2EE channel) | Stored in Environment for workflow uniformity; **never** committed to public repo, PRs, docs, or AI prompts. |
| `RELEASE_KEYSTORE_BASE64` | **Private keystore representation** | **Owner-only** (generated in-memory during provisioning into `mobile-signing` only) | **NO — NEVER SENT** | Equivalent to raw `.jks` private key bytes. Never emailed, messaged, saved as plaintext file, or sent to Dũng. |
| `.7z` archive passphrase | Transfer secret | **Yes** (temporary / password manager) | **Yes** (separate E2EE channel from `.7z`) | Never sent in the same message, link, or channel as the `.7z` file. |
| Owner GitHub password / PAT / session tokens | Owner account credential | **Owner-only** | **NO — NEVER SENT** | Never shared with collaborators or agents. |
| Owner-only packaging & provisioning scripts | Owner-only local tooling | **Owner-only** | **NO — NEVER SENT** | Contents remain strictly outside Git and AI share packages. |
| Owner-local custody transfer record | Owner-local audit record | **Owner-only** | **NO** (Dũng sends acknowledgment separately; file stays owner-local) | Never committed to Git or shared with Claude/agents. |

---

## 4. Nine-Step Encrypted Handover Procedure

Do **not** skip steps or combine the `.7z` file and its passphrase into the same channel.

1. **Create Independent Offline Encrypted Backup (Owner):** Before transferring anything, copy `eclipse-mobile-production-v1.jks` to an independent encrypted offline medium (not the primary `D:` drive) and confirm its SHA-256 equals `7C5D59CE66B0B5956A6A9104B29DE60CE7B987CB4226B4C00D0997748D8BC707`. Current status: **`OWNER_BACKUP_REQUIRED`**.
2. **Confirm Host Disk Encryption & Clean Path (Owner):** Verify the staging volume (`D:`) has BitLocker `VolumeStatus=FullyEncrypted` and `ProtectionStatus=On`, and confirm the staging path sits strictly outside any Git working tree (note: owner host audit detected stray drive-root metadata at `D:\.git` — keep verified and avoid placing archives in any repo path).
3. **Create AES-256 Encrypted Archive Interactively (Owner):** Run the owner-only local packaging script interactively in archive-creation mode (`-CreateArchive`) with **no passphrase arguments on the command line** (uses 7-Zip `-mhe=on -mx=9 -p --` so filenames and headers are encrypted). Confirm `OFFLINE_BACKUP_CONFIRMED` only after Step 1 passes.
4. **Verify Archive Integrity, Header Encryption & Exact Contents (Owner):** Confirm the packaging run completes all three post-creation checks:
   - `7z t -p --` integrity test succeeds (`exit 0`).
   - Empty-password header-encryption probe (`7z l -slt -p --`) **fails** (non-zero exit, zero entry separators, zero leaked filenames — distinguishing `-mhe=on` from `-mhe=off`, since passworded `7z l -slt` shows `Encrypted = +` for both!).
   - Passworded `7z l -slt -p --` confirms **exact 2 entries** only: `eclipse-mobile-production-v1.jks` and `eclipse-mobile-production-v1-cert.pem`.
   - Record the archive byte size and SHA-256 digest out-of-band.
   - *Open interactive verification note:* Live `-CreateArchive` execution has **not** run yet; confirm during the first interactive run that 7-Zip's password prompt remains visible when listing stdout is captured.
5. **Deliver Encrypted `.7z` Archive via Channel A (Owner → Dũng):** Send **only** the `.7z` file and its expected SHA-256 hash over an owner-approved encrypted file channel. Confirm **zero** passwords, passphrases, or alias values appear in the same message or folder.
6. **Deliver Unlock Passphrase & Signing Credentials via Channel B (Owner → Dũng):** Over a **separate** end-to-end encrypted (E2EE) credential channel (different app/channel from Step 5), send: (a) the `.7z` passphrase, (b) `ECLIPSE_KEYSTORE_PASSWORD`, (c) `ECLIPSE_KEY_PASSWORD`, and (d) `ECLIPSE_KEY_ALIAS`. Confirm **no** `RELEASE_KEYSTORE_BASE64` is sent.
7. **Extract & Verify Locally (Dũng):**
   - Check the received `.7z` SHA-256 against Step 5 before extracting.
   - Extract strictly to an encrypted local directory **outside all Git repositories**.
   - Verify `.jks` file SHA-256 equals `7C5D59CE66B0B5956A6A9104B29DE60CE7B987CB4226B4C00D0997748D8BC707`.
   - Verify `.pem` file SHA-256 equals `8DFAE98950015B325AA43401B2270857B62324DA2B7D85BCE376AC5C674F9759`.
   - Run `keytool -list -v -keystore <path-to-jks>` interactively (no `-storepass` flag on CLI!) and verify SHA-256 matches `37ea7fbe348fc87a44c3e00b604cbd5927457880abe28b76a6a3ccb91d076358` (and does **not** match `52780b5b...`). **Do not paste command output containing the literal alias into chat or issues.**
8. **Record Custody Acknowledgment (Dũng → Owner, Owner Records Locally):** Dũng confirms receipt, matching SHA-256 hashes, encrypted disk storage, and understanding of rotation/offboarding rules (without quoting any password, passphrase, or alias). Owner records date, recipient identity, verification status, and delivery channel metadata in the **owner-local custody transfer record** (never committed or shared with AI agents).
9. **Remove Staging `.7z` Copies (Both Sides):** After Dũng verifies the extracted `.jks` inside encrypted local storage and completes Step 8, delete temporary transfer copies of the `.7z` archive from messaging/download folders and staging directories (noting standard SSD/OS wear-leveling prevents guaranteeing physical block erasure without full-disk encryption). Keep only the owner's offline backup, primary owner copy, and Dũng's encrypted working copy.

---

## 5. Strict Prohibitions (Never Send to Claude, AI Agents, Chat, or Git)

**NEVER** paste, attach, upload, log, commit, or echo:

- `.jks`, `.keystore`, `.p12`, `.pfx`, `.7z` archives, or any raw/Base64 private key bytes
- `RELEASE_KEYSTORE_BASE64`, `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, `.7z` passphrase, or literal `ECLIPSE_KEY_ALIAS`
- Owner GitHub account passwords, Personal Access Tokens, or session cookies
- CLI commands embedding plaintext secrets (`-storepass`, `-keypass`, `-p<pass>`, `--body <secret>`)
- Contents of owner-only local provisioning/packaging scripts or the owner-local custody transfer record
- Ordinary chat attachments, public file hosts, GitHub Issues/PRs, Actions artifacts, Release assets, or cloud-synced folders

If a build or workflow fails on signing credentials, share **only** step names, exit codes, secret **presence** metadata (`PRESENT`/`MISSING`), and public certificate fingerprints (`37ea7fbe...`).

---

## 6. Safe Local Storage Rules for Dũng

1. **Outside all Git repositories:** Store the `.jks` in a dedicated directory outside every Git working tree (e.g., an encrypted local folder under user profile, never inside `eclipse-mobile`). Note: **`*.7z` is NOT currently listed in `.gitignore`** at `63a0d05` — never place `.7z` files inside a repo checkout.
2. **Full-disk encryption enabled:** Confirm OS encryption is active (Windows BitLocker `FullyEncrypted`/`On`, macOS FileVault, or Linux LUKS) before extracting the keystore.
3. **Restrictive permissions:** Limit directory and file ACLs strictly to Dũng's single OS user account (Windows NTFS ACLs with inheritance disabled, or POSIX `chmod 700` dir / `chmod 600` file).
4. **No cloud sync or removable plaintext copies:** Exclude the keystore directory from OneDrive, Google Drive, Dropbox, iCloud Drive, automated plaintext backups, and shared drives.
5. **Password manager only:** Store `ECLIPSE_KEYSTORE_PASSWORD`, `ECLIPSE_KEY_PASSWORD`, and `ECLIPSE_KEY_ALIAS` in a dedicated password manager — never in `.env`, `gradle.properties`, `local.properties`, sticky notes, browser drafts, or shell profiles.
6. **Zero plaintext CLI flags / history:** Use interactive prompts only. Never pass `-storepass` / `-keypass` / `-p<secret>` inline. Clear shell variables in a `try { ... } finally { Remove-Item Env:... }` block immediately after Gradle finishes.

---

## 7. Honest Memory-Handling Limits

Operational scripts and local commands apply **best-effort** secret minimization — they **cannot guarantee complete physical RAM erasure**:

- **Local Gradle snippet (`handoff-to-dung-dev-signing.md:61-62`):** Converting `SecureString` via `[Net.NetworkCredential]::new('', $ks).Password` creates an **immutable .NET plaintext `String`** in managed memory and assigns it to process environment variables (`$env:ECLIPSE_KEYSTORE_PASSWORD`, `$env:ECLIPSE_KEY_PASSWORD`) read by the Gradle/JVM child process. `finally { Remove-Item Env:... }` clears future shell lookups, **not** existing RAM copies.
- **Owner-only provisioning script (best-effort clearing):** Uses `SecureStringToBSTR` → `Int16[]` → `char[]` → UTF-8 `byte[]` → `ZeroFreeBSTR` and `ToBase64CharArray` (zero `PtrToStringBSTR` / immutable plaintext Base64 string in PowerShell). Even so, **unpinned .NET GC relocation** can leave stale copies, **Windows paging/hibernation/crash dumps** can persist pages, the **console host** buffers keystrokes, and **`gh.exe` (Go heap)** / **`7z.exe`** / **JVM** hold process memory outside PowerShell's control.
- Therefore, treat **endpoint hygiene** (BitLocker/full-disk encryption, trusted single-user OS, no screen sharing or untrusted software while handling credentials, disabling crash dumps if appropriate) as the real boundary — never claim RAM is physically zeroed.

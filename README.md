# SecurePass — Password Security Workspace

SecurePass is a privacy-first web application and Manifest V3 browser extension
for evaluating password strength, testing security policies, generating unique
credentials, checking known breach exposure, optionally keeping credentials in
an encrypted local vault, and saving sanitized history under verified online
accounts. Authentication uses Supabase; credentials and history remain local.

> SecurePass provides educational estimates, not a guarantee that a password
> is safe. Prefer unique credentials, a reputable password manager, and
> multifactor authentication.

## Features

- Local password and passphrase strength analysis with transparent factors.
- Basic, corporate, administrator, passphrase, and custom policy presets.
- Default ADU helpdesk policy with first-name and last-name exclusion,
  including leet-style substitutions for every letter and separated spelling. It
  requires at least 10 characters, uppercase, lowercase, a number, and a
  special character.
- Local comparison against the first 100,000 unique normalized RockYou passwords.
- Local batch auditing for modern Excel (`.xlsx`), Word (`.docx`), CSV, and TXT files.
- Optional HIBP Pwned Passwords range checks using k-anonymity.
- Cryptographically secure password and passphrase generators.
- ADU-aware generation that rejects the student's first or last name.
- Optional memorable-word transformation such as `magic` → `M4g!c`, followed
  by at least eight random padding characters.
- Verified email signup and online login.
- An opt-in, account-scoped local password vault using AES-256-GCM encryption.
- Vault lock/unlock controls, five-minute inactivity locking, search, secure
  generation, and local entry management.
- Five-minute encrypted credential handoff through QR code or a free WhatsApp
  message containing the encrypted link and 4-digit PIN.
- Phone receiver view with 4-digit PIN entry, local
  decryption, copy, share, and automatic clearing.
- Sanitized, account-scoped local history that never stores credentials or hashes.
- Sanitized JSON and PDF exports.
- Responsive cherry-red light, dark, and system themes.
- Chrome and Microsoft Edge Manifest V3 extension packaging.
- Compact toolbar popup for quick password analysis and generation, with one-click access to the full workspace.
- Unit tests, desktop/mobile browser tests, linting, and GitHub Pages workflows.

## Account model

Supabase Auth handles email confirmation and login sessions. SecurePass sends
the account email, display name, and authentication
requests to the configured Supabase project. Password analysis, generated
credentials, sanitized history, and encrypted vault records remain in the
current browser.

The vault is off by default. Activating it requires a separate password with no
recovery path. PBKDF2-SHA-256 derives a non-exportable AES-256-GCM key, and only
authenticated ciphertext, its salt, and initialization vector are persisted.
The key and decrypted entries exist only in memory while unlocked. The vault
locks on sign-out, browser reload, or after five minutes without vault activity.

The account can be recovered by email, but local history and vault ciphertext
do not sync. Clearing browser storage removes that local data.

## Privacy model

Password analysis, strength scoring, word transformation, generation,
common-password matching, and vault encryption happen locally. The optional
breach check computes a SHA-1 digest in the browser because the HIBP range
protocol requires it. Only the first five hexadecimal characters are sent;
returned suffixes are compared locally.

ADU helpdesk first and last names are used only for the active analysis or
generation request. They are not added to local history, vault entries,
reports, or handoff payloads.

Credential handoff uses PBKDF2-SHA-256 and AES-256-GCM to encrypt the generated
password locally. The QR code contains an HTTPS link with ciphertext in its URL
fragment, not the plaintext password or handoff code. The receiving browser
decrypts locally after the student enters the 4-digit PIN. The WhatsApp action
puts the encrypted link and PIN in one message, but never the plaintext password.

After decryption, the recipient can optionally choose **Save in SecurePass**.
The credential remains only in page memory while the recipient creates or
opens an account. SecurePass then guides them to activate or
unlock the separate encrypted vault and saves the received entry
automatically. The existing vault **Edit** action can replace the password
later. Vault entries remain limited to that browser and device.

Outside an explicitly activated vault, SecurePass never stores or exports
analyzed passwords, passphrases, generated credentials, complete hashes, hash
fragments, or clipboard data. History stores only the date, mode, length, score,
strength, policy result, and breach-result status. See
[`docs/privacy.md`](docs/privacy.md) for the detailed model.

Batch scans are local-only and never call HIBP. Candidate values are kept only
long enough to calculate sanitized metadata, then discarded; the results show
file location, length, score, strength, common-list status, and local policy
status. Up to 20 files, 10 MB per file, and 10,000 candidates can be processed
in one batch. Legacy `.xls` and `.doc` files must be saved as `.xlsx` or
`.docx` first.

## Requirements

- Node.js 22 or newer
- pnpm 11

## Local development

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Copy `.env.example` to `.env`, add the Supabase project URL and public key,
then open the local URL printed by Vite. See
[`docs/ONLINE_ACCOUNTS.md`](docs/ONLINE_ACCOUNTS.md).

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the development server |
| `pnpm build` | Create the production website build |
| `pnpm preview` | Preview the production build |
| `pnpm lint` | Run ESLint |
| `pnpm test` | Run unit tests |
| `pnpm test:e2e` | Run desktop and mobile Chromium tests |
| `pnpm build:extension` | Build and validate the Manifest V3 extension |
| `pnpm update:wordlist "C:\path\to\rockyou.txt.gz"` | Rebuild the RockYou top-100k subset |

Before the first browser-test run:

```bash
pnpm exec playwright install chromium
```

## Browser extension

Run `pnpm build:extension`, open `chrome://extensions` or
`edge://extensions`, enable **Developer mode**, choose **Load unpacked**, and
select the generated `dist` directory. Build it with the Supabase environment
values configured. Detailed steps are in
[`INSTALL_EXTENSION.md`](INSTALL_EXTENSION.md).

Clicking the toolbar icon opens the compact SecurePass assistant. It provides
quick Analyze and Generate tools without opening a full tab. Select **Open full
SecurePass** for online accounts, the optional encrypted vault, detailed
policies, batch file scanning, reports, and history.

The extension requests no access to browsing history, tabs, or page content.
Host access is limited to HIBP breach checks and Supabase authentication.

## GitHub Pages

The included `.github/workflows/deploy.yml` workflow builds and deploys the
site after pushes to `main`. In repository settings, configure **Pages → Build
and deployment → Source** to **GitHub Actions**. Add the
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` repository secrets described
in [`docs/ONLINE_ACCOUNTS.md`](docs/ONLINE_ACCOUNTS.md).

The separate test workflow runs linting, unit tests, a production build, and
desktop/mobile Chromium tests on pushes and pull requests.

## Project structure

```text
.github/workflows/       GitHub Actions checks and Pages deployment
docs/                    Architecture and privacy documentation
e2e/                     Playwright workflow tests
public/                  Manifest V3 service worker, manifest, and icons
scripts/                 Wordlist, icon, and extension validation scripts
src/data/                Bundled RockYou subset and passphrase data
src/modules/             Analysis, file scanning, generation, accounts, history, exports
tests/                   Vitest unit tests
index.html               Application shell
```

## Security limitations

- Online authentication does not synchronize local history or vault entries.
- Production verification emails require a reliable SMTP provider.
- The local vault protects persisted data, but cannot protect secrets while
  unlocked from malware or someone controlling the device or browser profile.
- A forgotten vault password cannot be recovered or reset.
- Secure handoff requires a published HTTPS copy of SecurePass that the
  student's phone can open.
- Loopback HTTP addresses are accepted only for same-computer development
  previews and cannot be scanned from another device.
- Handoff expiry is enforced by the receiving application, but screenshots,
  copied links, recipient sharing, or a compromised device remain outside
  SecurePass's control.
- A 4-digit handoff PIN has only 10,000 possibilities and is intended for a
  short, in-person five-minute transfer. The WhatsApp action sends the PIN and
  encrypted link together for convenience, so anyone who can read that message
  can open the handoff before it expires.
- SecurePass cannot silently save a password for another website. The student
  must copy it into the correct service and approve saving it in their phone's
  password manager.
- Strength, entropy, and guessing-time values are estimates.
- Familiar words remain more predictable even after character substitutions.
- HIBP and the bundled list cannot cover every leaked or weak credential.
- Batch results do not include online breach exposure; they use only local rules and the bundled list.
- Only modern unencrypted XLSX and DOCX documents are supported; password-protected files cannot be opened.
- SHA-1 is used only for HIBP protocol compatibility, never password storage.
- Malware, other extensions, clipboard tools, and device telemetry are outside the application's control.

Use SecurePass only with credentials you own or are authorized to assess.

## License

SecurePass is available under the MIT License. Third-party data and dependency
attribution is documented in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

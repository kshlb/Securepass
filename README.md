<div align="center">
  <img src="public/icons/icon-128.png" width="112" alt="SecurePass shield logo">

  <h1>SecurePass</h1>

  <p><strong>A privacy-first password-security web application and browser extension.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/version-1.9.4-dc2626?style=for-the-badge" alt="Version 1.9.4">
    <img src="https://img.shields.io/badge/platform-Web%20App-0ea5e9?style=for-the-badge" alt="Web application">
    <img src="https://img.shields.io/badge/tests-43%20passing-16a34a?style=for-the-badge" alt="43 tests passing">
    <img src="https://img.shields.io/badge/platform-Browser%20Extension-2563eb?style=for-the-badge" alt="Browser extension">
    <img src="https://img.shields.io/badge/license-MIT-7c3aed?style=for-the-badge" alt="MIT License">
  </p>

  <p>
    <a href="https://kshlb.github.io/Securepass/"><strong>🚀 Launch Web App</strong></a> •
    <a href="https://github.com/kshlb/Securepass"><strong>💻 View Repository</strong></a>
  </p>

  <p>
    <a href="#-key-features">Features</a> •
    <a href="#-quick-start">Quick Start</a> •
    <a href="#-browser-extension">Extension</a> •
    <a href="#-privacy-and-security">Security</a> •
    <a href="#-project-structure">Structure</a>
  </p>
</div>

---

## What is SecurePass?

SecurePass is a password-security project delivered through **two connected interfaces**:

| Interface | Purpose |
| --- | --- |
| **Full web application** | Provides the complete security workspace: detailed analysis, password policies, generators, file auditing, breach checks, account features, encrypted vault, credential handoff, history, and reports |
| **Chrome and Edge extension** | Provides a compact Manifest V3 popup for fast password analysis and generation, with one-click access to the full web application |

Together, the web app and extension bring practical password-security tools into one consistent experience. SecurePass can analyze password strength, validate security policies, generate passwords and passphrases, check known breach exposure, audit supported files, store credentials in an optional encrypted local vault, and create short-lived encrypted handoffs.

The project is designed around a simple principle: **credentials should stay on the user's device whenever possible**. Password analysis, generation, common-password matching, vault encryption, and file scanning all run locally in the browser.

> [!IMPORTANT]
> SecurePass provides educational security estimates—not a guarantee that a password is safe. Use unique credentials, multifactor authentication, and a reputable password manager.

## ✨ Key features

| Area | Capabilities |
| --- | --- |
| **Password analysis** | Strength scoring, entropy estimates, pattern detection, transparent feedback, and policy validation |
| **Security policies** | Basic, corporate, administrator, passphrase, custom, and ADU helpdesk policies |
| **Secure generation** | Cryptographically secure passwords, memorable transformations, and passphrases |
| **Breach awareness** | Optional HIBP Pwned Passwords checks using the k-anonymity range protocol |
| **Local file auditing** | Batch analysis of `.xlsx`, `.docx`, `.csv`, and `.txt` files without uploading their contents |
| **Encrypted vault** | Opt-in, account-scoped local vault protected with PBKDF2-SHA-256 and AES-256-GCM |
| **Credential handoff** | Five-minute encrypted transfer using a QR code or shareable link with a 4-digit PIN |
| **Privacy-safe records** | Sanitized local history plus JSON and PDF exports that exclude credentials and hashes |
| **Browser extension** | Compact Manifest V3 popup for quick analysis and generation in Chrome and Edge |
| **Responsive interface** | Mobile-friendly design with light, dark, and system themes |

## 🔐 Privacy and security

```mermaid
flowchart LR
    A[Credential input] --> B[Local browser processing]
    B --> C[Strength and policy results]
    B --> D[Optional encrypted vault]
    B --> E[Optional HIBP range check]
    E --> F[5-character SHA-1 prefix only]
```

- Raw passwords, generated credentials, complete hashes, and clipboard contents are not stored in normal history or reports.
- HIBP checks send only the first five characters of a SHA-1 hash; suffix comparison happens locally.
- The vault is disabled by default and uses a separate password with no recovery path.
- Vault entries remain encrypted at rest and local to the current browser and device.
- Batch scans run locally and never contact HIBP.
- The extension does not request browsing-history, tab, or page-content access.

For the full threat model and data-handling details, read [Privacy and Security](docs/privacy.md) and [Architecture](docs/architecture.md).

## 🚀 Quick start

### Requirements

- Node.js 22 or newer
- pnpm 11

### Installation

```bash
git clone https://github.com/kshlb/Securepass.git
cd Securepass
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env
pnpm dev
```

Open the local URL shown by Vite. Most local security tools work without an online account; account and authentication features require Supabase configuration.

On Windows PowerShell, create the environment file with:

```powershell
Copy-Item .env.example .env
```

Then add your Supabase project URL and public anonymous key to `.env`. See [Online Accounts Setup](docs/ONLINE_ACCOUNTS.md) for the complete configuration guide.

> [!CAUTION]
> Never commit `.env`, service-role keys, real passwords, or screenshots containing genuine credentials.

## 🧰 Available commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the Vite development server |
| `pnpm build` | Create an optimized production build |
| `pnpm preview` | Preview the production build locally |
| `pnpm lint` | Check the codebase with ESLint |
| `pnpm test` | Run the Vitest unit-test suite |
| `pnpm test:e2e` | Run desktop and mobile Playwright tests |
| `pnpm build:extension` | Build and validate the Manifest V3 extension |
| `pnpm validate:extension` | Validate an existing extension build |

Before running browser tests for the first time:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

## 🧩 Browser extension

Build the extension:

```bash
pnpm build:extension
```

Then:

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Choose the generated `dist` directory.

The toolbar popup provides quick **Analyze** and **Generate** tools. Select **Open full SecurePass** for policies, file auditing, online accounts, history, reports, encrypted handoff, and the optional vault. Detailed instructions are available in [Extension Installation](INSTALL_EXTENSION.md).

## 📁 Project structure

```text
Securepass/
├── .github/workflows/     # GitHub Pages deployment
├── docs/                  # Architecture, privacy, and account guides
├── e2e/                   # Playwright browser tests
├── public/                # Extension manifest, worker, and icons
├── scripts/               # Build and validation utilities
├── src/
│   ├── data/              # Common-password and passphrase datasets
│   └── modules/           # Security and application modules
├── tests/                 # Vitest unit tests
├── index.html             # Full application workspace
└── popup.html             # Browser-extension popup
```

## ☁️ GitHub Pages deployment

The web application is live at **[kshlb.github.io/Securepass](https://kshlb.github.io/Securepass/)**. The included [deployment workflow](.github/workflows/deploy.yml) builds and publishes the website after a push to `main`.

1. Open **Settings → Pages** in the GitHub repository.
2. Set **Source** to **GitHub Actions**.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as repository secrets if online accounts are required.
4. Push to `main` or run the workflow manually.

For stronger continuous integration, add `pnpm lint`, `pnpm test`, and Playwright testing to a pull-request workflow before accepting contributions.

## ⚠️ Security limitations

- Online authentication does not synchronize local history or vault entries.
- A forgotten vault password cannot be recovered or reset.
- The vault cannot protect secrets while unlocked from malware or someone controlling the browser profile.
- The 4-digit handoff PIN is intended only for a short, in-person, five-minute transfer.
- Sending the handoff link and PIN together gives anyone with access to that message the ability to open it before expiry.
- Strength, entropy, and guessing-time values are estimates.
- HIBP and the bundled password list cannot cover every compromised or weak credential.
- Legacy `.xls` and `.doc` files and password-protected Office documents are not supported.
- SHA-1 is used only for HIBP protocol compatibility—not for password storage.

Use SecurePass only with credentials you own or are authorized to assess. Security issues should be reported according to [SECURITY.md](SECURITY.md).

## 🤝 Contributing

Contributions, accessibility improvements, documentation fixes, and security-minded reviews are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## 📄 License and acknowledgements

SecurePass is available under the [MIT License](LICENSE). Third-party software and dataset attribution is documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<div align="center">
  <strong>Built collaboratively with privacy, usability, and practical cybersecurity education in mind.</strong>
</div>

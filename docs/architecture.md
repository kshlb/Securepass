# SecurePass architecture

SecurePass is a static browser application. Feature modules return structured
data and do not render user-controlled HTML. `main.js` coordinates state and
renders through safe DOM methods such as `textContent`, `createElement`, and
`replaceChildren`.

The Manifest V3 toolbar action loads `popup.html`, which provides quick local
analysis and generation through the same feature modules. `popup.js` renders
sanitized results and can open `index.html` in a tab for the complete workspace.
No content script is injected into visited pages.

```mermaid
flowchart LR
  A["User input"] --> B["Local password analysis"]
  X["XLSX, DOCX, CSV, or TXT"] --> Y["Local file parser"]
  Y --> B
  B --> C["Local SHA-1 hashing"]
  C --> D["Five-character prefix sent to HIBP"]
  D --> E["Suffix list returned"]
  E --> F["Local suffix comparison"]
  F --> G["Policy validation"]
  G --> H["Sanitized account-scoped history"]
  V["Optional vault password"] --> K["PBKDF2-SHA-256 key derivation"]
  K --> L["AES-256-GCM encryption"]
  L --> M["Profile-scoped local ciphertext"]
  N["Generated helpdesk password"] --> O["Encrypted five-minute handoff"]
  O --> P["Encrypted QR code"]
  P --> Q["Phone decrypts with separate code"]
```

## Module boundaries

- `passwordAnalyzer.js`, `patternDetector.js`, and `entropyCalculator.js` perform local analysis.
- `breachChecker.js` owns Web Crypto hashing, the HIBP request, cancellation, validation, and local suffix matching.
- `policyValidator.js` evaluates presets and custom rules.
- `fileScanner.js` parses supported files, applies local analysis and policy rules, and returns sanitized metadata without credential values.
- `passwordGenerator.js` and `passphraseGenerator.js` use rejection-sampled `crypto.getRandomValues()` selections.
- `authManager.js` connects to Supabase Auth for email verification and login sessions.
- `historyManager.js` creates an allowlisted record and stores it locally under the active account user ID.
- `vaultManager.js` owns opt-in vault activation, PBKDF2 key derivation,
  AES-256-GCM encryption, profile isolation, and encrypted entry persistence.
- `vaultUI.js` renders locked and unlocked states without placing secrets in
  HTML strings, URLs, analysis history, or report exports.
- `identityPolicy.js` validates ADU helpdesk name inputs and detects direct,
  separated, case-changed, and common leet-style name variations.
- `credentialHandoff.js` creates and opens short-lived PBKDF2/AES-GCM
  credential envelopes whose ciphertext is carried in an HTTPS URL fragment.
- `handoffUI.js` renders QR codes and provides the phone receiver flow without
  adding a messaging backend.
- `exportManager.js` independently creates allowlisted JSON and PDF reports.
- `themeManager.js` persists only the selected display preference.

## State lifecycle

The analyzed credential is read only after explicit submission. Reset cancels
the active breach request, clears secret fields, and discards the current result.
A configurable timer can clear the analyzed input automatically.

File candidates have a separate lifecycle: the chosen file is read only after
the user starts a batch scan, values remain in transient JavaScript memory,
and scanner results omit the values entirely. Office documents are ZIP-based
XML packages expanded with entry and size filters. Batch scans bypass the
breach checker and do not enter history.

Supabase Auth stores the account and email-verification state. Authentication
sessions, sanitized history, and encrypted vault records use browser storage.
History and vault data are not uploaded to Supabase. The vault stores only
AES-GCM ciphertext plus the salt and initialization vector needed for
decryption. Its non-exportable key and decrypted payload stay in JavaScript
memory while unlocked and are discarded on lock, sign-out, or reload.

Browser storage can still be inspected or changed by anyone who controls that
browser profile, and an unlocked vault cannot protect secrets from malware or
another process controlling the browser.

## ADU helpdesk and credential handoff lifecycle

The ADU helpdesk policy requires a first and last name for the current
operation. Those values remain in form memory and are passed only to the policy
validator or generator exclusion check. They never enter history, reports, the
vault, or the handoff payload.

A generated password can be wrapped in a five-minute handoff. The browser
creates a 4-digit PIN, random salt, AES-GCM initialization vector, and
encrypted payload. The QR code receives only an HTTPS URL whose fragment
contains the ciphertext. URL fragments are not included in normal HTTP
requests. The WhatsApp action places that encrypted URL and its PIN in one
message; the plaintext password is never added to the message.

The phone loads the public SecurePass application, derives the key locally,
decrypts the payload, removes the fragment from its address bar, and clears the
credential when the embedded expiry is reached. There is no server-side
handoff record and therefore no server-enforced one-time-use guarantee.

The receiver may optionally route the decrypted credential into SecurePass's
account and vault flow. The pending entry stays in JavaScript memory during
signup or login. It is persisted only after the recipient
activates or unlocks the AES-256-GCM vault, at which point the vault module
encrypts and stores it under that account user ID. The standard vault edit action
supports later password replacement.

# SecurePass privacy model

SecurePass minimizes credential exposure while supporting an optional breach lookup.

## Credential processing

The analyzed password or passphrase is present in the input and briefly in
JavaScript memory after explicit submission. Local modules derive transient
length, category, entropy, score, and risk data. Results use generic pattern
categories and never quote credential fragments.

Common-password comparison uses a bundled subset containing the first 100,000
unique normalized entries from a locally supplied RockYou corpus. The running
application never sends the entered credential or corpus entries anywhere.

Batch scanning reads supported `.xlsx`, `.docx`, `.csv`, and `.txt` files in
browser memory. Candidate values are used transiently for local analysis and
are never rendered, persisted, exported, added to history, or sent to HIBP.
Only the source file name and location plus length, score, strength,
common-list status, and local policy status are returned to the interface.
Safety limits restrict a batch to 20 files, 10 MB per file, 10,000 candidates,
and 30 MB of selected expanded Office XML content.

The breach checker computes a SHA-1 digest locally because the HIBP Pwned
Passwords range protocol requires it. It sends only the first five hexadecimal
characters. The complete digest and suffix are never transmitted, stored,
logged, added to a URL, or exported.

## Network behavior

Account signup, login, email verification, and logout use
the configured Supabase Auth project. Supabase receives the account email,
display name, authentication requests, and session tokens. Analysis,
generation, vault operations, ADU name checking, credential encryption, and
history remain local. Opening the phone receiver loads the published
SecurePass site, but the encrypted URL fragment is not included in the HTTP
request. The only credential-analysis request is the optional HIBP range lookup:

```text
GET https://api.pwnedpasswords.com/range/{FIVE_CHARACTER_PREFIX}
Add-Padding: true
```

The returned suffixes are compared in browser memory. Service, response,
timeout, cancellation, and Web Crypto failures produce an **unavailable**
status, never a false unexposed result.

The single-password analyzer calls HIBP only after explicit submission. Batch
file scanning never performs HIBP lookups, preventing imported credentials
from creating large or unexpected network request sets.

## Accounts and history

Supabase provides the verified user ID, email, display name, and authentication
session. SecurePass uses that user ID only to separate local history and vault
records in the current browser.

History is keyed locally by the verified account user ID and contains only:

- random record ID and timestamp;
- password/passphrase mode and character length;
- score and strength label;
- policy name and pass/fail result;
- breach status (`found`, `not-found`, or `unavailable`).

History never stores analyzed or generated credentials, generator words,
hashes, hash fragments, detected pattern text, or clipboard data. Users can
delete one record or permanently clear the current profile's history.

Local storage is not a security boundary. Anyone controlling the browser
profile or device may inspect or alter local history and vault ciphertext.
The account can be recovered by email, but local records do not synchronize
and cannot be recovered after browser data is cleared.

## Optional encrypted vault

The password vault is disabled until a signed-in account explicitly
activates it. Activation uses a separate vault password of at least 12
characters. SecurePass derives a non-exportable 256-bit AES key using
PBKDF2-SHA-256 with a random 16-byte salt and 310,000 iterations. Vault payloads
are encrypted and authenticated with AES-256-GCM using a fresh 12-byte
initialization vector for every save.

Only the version, derivation settings, salt, initialization vector, ciphertext,
and timestamps are persisted. Service names, usernames, websites, notes, and
passwords are all inside the ciphertext. The key and decrypted payload remain
only in memory while the vault is unlocked. SecurePass locks it on sign-out,
reload, an explicit lock action, or after five minutes without vault activity.

Vault entries are isolated by account user ID and are never included in
analysis history, batch results, JSON reports, or PDF reports. The vault
password is never stored and cannot be recovered. Encryption protects the
persisted vault, but it cannot protect entries from malware, a compromised
browser, clipboard monitors, or a person controlling the device while the vault
is unlocked.

## ADU name exclusion

The ADU helpdesk policy uses the entered student's first and last name only in
memory. It performs case-insensitive direct matching and checks separated or
common leet-style variations such as `a` represented by `4` or `@`. The names
are not persisted, added to analysis history, included in reports, placed in
the vault, or sent to HIBP.

## Encrypted phone handoff

Helpdesk handoff is available only after generating a password. SecurePass
creates a 4-digit PIN with 10,000 possible values and uses
PBKDF2-SHA-256 with a random 16-byte salt and 210,000 iterations to derive a
non-exportable AES-256-GCM key. The generated password, service name, optional
username, and five-minute expiry are encrypted with a fresh 12-byte
initialization vector.

The QR image contains an HTTPS link with the encrypted envelope in the URL
fragment. It does not contain the plaintext password or handoff code.
SecurePass does not store a receiver identifier. The WhatsApp action creates a
message containing the encrypted link and PIN, but not the plaintext password.

The recipient enters the PIN on the public SecurePass receiver. Decryption
happens in that browser, the fragment is removed after a successful open, and
the decrypted view clears at expiry or on request. The recipient may explicitly
copy or share the credential. SecurePass cannot silently save a password for
another website because browser password managers associate credentials with
the website currently being visited.

The recipient may instead choose **Save in SecurePass**. The decrypted
credential stays only in JavaScript memory while the recipient creates or
opens an account. SecurePass persists it only after the separate encrypted
vault is activated or unlocked. The resulting entry is encrypted and stored
locally under that account ID; it does not sync to another browser or device.

This is a short-lived encrypted transfer, not a server-enforced one-time secret.
The four-digit PIN is easier to communicate but is materially less resistant
to offline guessing than the previous eight-character code. The WhatsApp
action sends the encrypted link and PIN together, so anyone who can read that
message can decrypt the handoff before it expires. Create a new handoff if the
message may have been exposed. Screenshots, carrier metadata, device malware,
clipboard tools, and recipient actions remain outside SecurePass's control.

## Reports and controls

JSON and PDF exports use explicit allowlists and exclude raw input, generated
credentials, hashes, prefixes, and suffixes. Reset cancels active breach
lookups and clears credential fields. Optional timers clear analyzed input.
Clipboard access occurs only after the user selects Copy.

Hosting providers, Supabase, the configured email provider, and HIBP may keep
normal operational access logs. SecurePass contains no analytics, advertising,
or trackers.

# Third-party notices

## RockYou password corpus

SecurePass bundles a locally generated subset containing the first 100,000
unique normalized entries from a user-supplied `rockyou.txt.gz` file.

- Bundled file: `src/data/common-passwords-rockyou-top-100k.txt`
- Local import command: `pnpm update:wordlist <path-to-rockyou.txt-or-rockyou.txt.gz>`
- Runtime behavior: compiled into the application; no corpus request is made

RockYou is a leaked-password research corpus. This project makes no ownership
or license claim over the underlying entries. Use and redistribute it only as
permitted by applicable rules and for defensive password-security purposes.

## jsPDF

SecurePass uses [jsPDF](https://github.com/parallax/jsPDF) to create sanitized
PDF reports. jsPDF is distributed under the MIT License.

## fflate

SecurePass uses [fflate](https://github.com/101arrowz/fflate) to read the
ZIP-based XML packages inside modern XLSX and DOCX files locally. fflate is
distributed under the MIT License.

## node-qrcode

SecurePass uses [node-qrcode](https://github.com/soldair/node-qrcode) to render
encrypted credential-handoff links as QR codes locally. node-qrcode is
distributed under the MIT License.

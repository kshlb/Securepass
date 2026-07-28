# Install SecurePass as a browser extension

SecurePass is packaged as a Manifest V3 extension for Google Chrome and
Microsoft Edge. Clicking its toolbar icon opens a compact private assistant.

## Install in Chrome or Edge

1. Run `pnpm build:extension`.
2. Open `chrome://extensions` or `edge://extensions`.
3. Turn on **Developer mode**.
4. Select **Load unpacked**.
5. Choose this project's generated `dist` directory.
6. Pin SecurePass from the Extensions menu if desired.

After code changes, rebuild and use the extension card's reload button.

## Using the popup

Click the pinned SecurePass icon to:

- run a quick password strength, RockYou, policy, and HIBP check;
- generate a cryptographically random password, optionally containing a transformed memorable word; or
- open the full SecurePass workspace for batch scans, detailed results, local profiles, and history.

Quick-popup results and generated credentials are not added to history. The
password field is cleared as soon as a quick analysis finishes.

## Permission scope

The extension requests no access to browsing history, open tabs, or website
content. Its only host permission is:

```text
https://api.pwnedpasswords.com/*
```

That permission supports the optional HIBP breach check. Passwords and complete
hashes stay in the extension page. Local profiles and history remain in the
browser's extension storage area and do not sync with the website or another
browser profile.

## Remove the extension

Select **Remove** on the extension card. Removing the extension also removes
its local profiles, session, preferences, and sanitized history from that
browser profile.

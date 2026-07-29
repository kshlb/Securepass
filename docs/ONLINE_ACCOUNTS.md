# Online account setup

SecurePass uses Supabase Auth for verified email accounts and password-reset
emails. Password analysis, generated passwords, history, and vault entries
remain in the browser.

## 1. Create the authentication project

1. Create a Supabase project.
2. Open **Authentication → Providers → Email**.
3. Keep **Confirm email** enabled.
4. For production, configure a custom SMTP provider. Supabase's default sender
   is intended only for limited testing.

## 2. Configure redirect URLs

Open **Authentication → URL Configuration** and set:

- **Site URL:** `https://kshlb.github.io/Securepass/`
- **Redirect URL:** `https://kshlb.github.io/Securepass/`

For local development, also add the exact localhost URL printed by Vite.

## 3. Configure GitHub

Open the GitHub repository and select **Settings → Secrets and variables →
Actions → New repository secret**. Add:

- `VITE_SUPABASE_URL` — the Supabase project URL.
- `VITE_SUPABASE_ANON_KEY` — the public anon or publishable key.

These values are embedded in the static frontend. Use only the public key;
never add the service-role key.

Push or upload the project again. The Pages workflow inserts these values when
it builds SecurePass.

## 4. Local development

Copy `.env.example` to `.env`, replace its placeholder values, then run:

```bash
pnpm dev
```

## Account behavior

- Signup sends an email confirmation link.
- Login is rejected until the email is confirmed.
- **Forgot password?** sends a reset link.
- The reset link returns to SecurePass and opens the **New password** form.
- Account email and authentication tokens are handled by Supabase.
- Password analysis, handoff decryption, history, and the encrypted vault are
  not uploaded to Supabase.

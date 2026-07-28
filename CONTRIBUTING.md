# Contributing

Thank you for helping improve SecurePass.

1. Create a focused branch from `main`.
2. Install dependencies with `pnpm install --frozen-lockfile`.
3. Make a small, reviewable change.
4. Run `pnpm lint`, `pnpm test`, and `pnpm build`.
5. Run `pnpm test:e2e` for interface or workflow changes.
6. Open a pull request explaining the behavior and privacy impact.

Never use real credentials in source code, tests, screenshots, logs, issues, or
pull requests. New network destinations, storage keys, permissions, exports,
and password-handling behavior require explicit documentation and tests.

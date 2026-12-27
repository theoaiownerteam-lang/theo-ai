# THEO AI — Public release package

THEO is a responsive AI workspace with a Node.js API server. This release keeps the existing interface and user-facing features while adding public-deployment safeguards.

## Included features

- Public email/password registration and sign-in.
- Password hashing with Node.js `scrypt`; random, HttpOnly, SameSite session cookies.
- SQLite-backed users, sessions, usage counters, and request-rate windows.
- One-time first administrator creation from environment variables.
- Admin dashboard to view accounts and disable/enable regular users.
- Per-user daily quota, per-user and per-IP rate limits, and two concurrent chats per account.
- Groq, OpenAI, and Anthropic provider support. Provider API keys remain server-side.
- Security headers, same-origin request checks, production Secure cookies, and API no-store headers.
- Starter privacy and terms pages at `/privacy.html` and `/terms.html` (must be customized before launch).

## Requirements

- Node.js 22.16 or newer.
- A persistent writable disk for the SQLite database.
- At least one AI provider API key and a model supported by that provider.

## Run locally

1. Copy `.env.example` to `.env`.
2. For local development, set `NODE_ENV=development`, `HOST=127.0.0.1`, and `THEO_DB_PATH=./data/theo.sqlite`.
3. Set a new `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (at least 16 characters).
4. Set `GROQ_API_KEY` (and optionally `GROQ_MODEL`), or configure a supported OpenAI or Anthropic key/model pair.
5. Run `npm install` and `npm start`.
6. Open `http://127.0.0.1:3001`. The first administrator is created automatically; visitors can register their own accounts.

## Public deployment

1. Deploy this directory or build the included Dockerfile.
2. Configure `NODE_ENV=production`, `HOST=0.0.0.0`, and `PORT` as required by your host.
3. Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of at least 16 characters as deployment secrets before the first start.
4. Set at least one provider key and its model configuration as deployment secrets. Never put real keys in frontend files or commit `.env`.
5. Mount a persistent writable volume at `/data` and set `THEO_DB_PATH=/data/theo.sqlite`.
6. Enable HTTPS at the hosting platform or trusted reverse proxy. Production cookies use the `Secure` attribute and HSTS is enabled.
7. Set `TRUST_PROXY=1` only when exactly one trusted reverse proxy sits directly in front of this app. Leave it unset otherwise.
8. Set `THEO_DAILY_REQUEST_LIMIT` to the daily request allowance per account (default 100).
9. Keep one app instance using one shared SQLite file. For horizontal scaling, migrate the database and rate limiting to managed shared services.
10. Configure automated database backups, log monitoring, provider billing limits, and an operational contact before inviting users.

### First administrator safety

The first administrator is created before the HTTP server starts accepting traffic. On later restarts, an existing administrator is left unchanged. A regular account is never automatically promoted just because its email matches `ADMIN_EMAIL`. If the configured email is already registered as a regular account and no administrator exists, startup stops with an explicit error. Use an unused administrator email or perform a deliberate, authenticated database migration; do not make a public registration endpoint capable of granting admin privileges.

## Tests

Run `npm test` to check the first-admin bootstrap and verify that subsequent startup cannot promote or overwrite an existing regular account.

## Before public launch

- Replace every bracketed placeholder in `public/privacy.html` and `public/terms.html` with accurate operator details and have the documents reviewed for your jurisdictions. These templates are not legal advice.
- Confirm actual provider data retention/training settings and hosting log retention; update the privacy notice to match.
- Generate and commit `package-lock.json` from a network-enabled build environment, then use `npm ci` for repeatable installs. A lockfile is not included in this archive because the package registry was unavailable in this build environment.

## Important operational notes

- Public registration is enabled. Accounts are ordinary users by default; only the first configured account receives administrator privileges.
- Chat history remains in each user's browser local storage; it is not synced to the server or visible in the admin dashboard. Users should avoid entering sensitive information on shared devices.
- SQLite storage and rate limiting are intended for one app instance. Do not run multiple instances against independent local disks.
- Keep provider keys private, rotate any key that may have been exposed, and set provider-side spending/rate limits.
- This package is prepared for deployment, not a guarantee of security. Verify the hosting configuration, backups, monitoring, privacy notice, and applicable legal requirements before public launch.

# THEO AI — self-hosted release package

THEO AI is a responsive AI workspace with a Node.js API, SQLite account store, administrator controls, usage limits, and support for Groq, OpenAI, and Anthropic.

## What is included

- Email/password registration and sign-in; passwords are stored as salted scrypt hashes.
- HttpOnly session cookies and server-side hashed session tokens.
- SQLite-backed users, sessions, usage counters, and rate-limit windows.
- One-time administrator bootstrap from environment secrets.
- Admin user enable/disable controls.
- Per-user daily quota, per-user/IP rate limits, and concurrent-request limits.
- Server-side AI provider credentials (never sent to the browser).
- Security headers, same-origin request checks, production Secure cookies, and API no-store headers.
- Docker Compose deployment with persistent database storage and Caddy automatic HTTPS.

## Requirements

- A Linux VPS or server you control (2 GB RAM is a reasonable starting point).
- A domain name with DNS A/AAAA records pointing to the server.
- Docker Engine and Docker Compose plugin.
- An API key from at least one supported AI provider.

A source ZIP cannot create a VPS, buy a domain, configure DNS, or issue API credentials. Those must be supplied by the operator. The app can be self-hosted without a separate managed application-hosting platform, but the VPS and AI provider may have costs.

## Deploy on your own server

1. Install Docker Engine and the Docker Compose plugin on your Linux server.
2. Upload this project directory to the server and enter it.
3. Copy `.env.example` to `.env`.
4. Edit `.env` and set:
   - `DOMAIN` to your real domain (without `https://`).
   - `ADMIN_EMAIL` to an email address you control.
   - `ADMIN_PASSWORD` to a unique random password of at least 16 characters.
   - At least one provider API key. For Groq, `GROQ_MODEL` defaults to `openai/gpt-oss-120b`; confirm the model is enabled for your provider account. For OpenAI or Anthropic, set both the key and a model ID supported by your account.
5. Create DNS A/AAAA records for the domain pointing to the server's public IP. Allow inbound TCP ports 80 and 443 (and UDP 443 for HTTP/3) in the server firewall and provider firewall.
6. Replace the legal placeholders in `public/privacy.html` and `public/terms.html` with accurate operator/contact/jurisdiction details. Review both pages against your real data practices and applicable law. Do not publish while placeholders remain.
7. Generate and commit `package-lock.json` with `npm install` on an internet-connected development machine. The lockfile is currently absent from this release.
8. Run `npm run preflight` on the server. Fix every FAIL item; review all WARN items.
9. Start the service: `docker compose up --build -d`.
10. Check `https://YOUR_DOMAIN/api/health` and then test registration, login/logout, AI replies, admin controls, and restart persistence before inviting users.

Caddy obtains and renews HTTPS certificates automatically once DNS points to the server and ports 80/443 are reachable. The application container is not exposed directly to the public internet; Caddy is the public entry point. Do not remove the persistent `theo-data` volume.

## Operations before opening registration

- Set provider-side spending limits and rotate any key that may have been exposed.
- Configure encrypted backups of the `theo-data` volume and test restoration.
- Keep the operating system and Docker images updated.
- Monitor uptime, disk usage, logs, and provider usage.
- Keep one app instance using the one SQLite volume. This setup is not configured for horizontal scaling.
- Review provider and hosting retention/training settings and update the privacy notice to match.

## Local development

Use Node.js 22.16 or newer. Copy `.env.example` to `.env`, set `NODE_ENV=development`, set `THEO_DB_PATH=./data/theo.sqlite`, and provide an administrator and provider configuration. Then run `npm install`, `npm test`, and `npm start`.

## Tests and limitations

Run `npm test` for the automated tests. Passing tests do not constitute a penetration test, legal review, provider-credit check, backup-restore test, or successful public deployment. The health endpoint reports app/provider configuration, not successful inference or available provider credits.

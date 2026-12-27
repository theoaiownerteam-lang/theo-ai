# THEO AI — operator launch checklist

The source package is configured for a single-server Docker deployment with Caddy handling HTTPS. It cannot complete account-specific or external setup without the operator.

## Must be supplied by the operator

1. A Linux VPS/server and a domain name. Configure DNS to point the domain to the server and allow inbound ports 80/443.
2. `DOMAIN` in `.env` (domain only, no URL scheme).
3. A new admin email and unique password of at least 16 characters in `.env`. Do not reuse a password shared in chat or used elsewhere.
4. At least one working AI provider key. Set the matching model ID where required. Keep secrets only in `.env` on the server; never commit it.
5. Real operator name, privacy/support contact, operating jurisdiction, and governing-law details in `public/privacy.html` and `public/terms.html`. Have the legal pages reviewed for the regions where the service will be offered. Do not publish with bracketed placeholders.
6. Encrypted backups, monitoring, provider spending limits, and an account/data deletion process.
7. Generate and commit `package-lock.json` with `npm install` on an internet-connected development machine. The current container cannot reach the npm registry, so a trustworthy lockfile could not be generated here.

## Launch commands

```sh
cp .env.example .env
# Edit .env with the real domain, admin credentials, and provider key/model.
npm run preflight
docker compose up --build -d
docker compose ps
```

Check `https://YOUR_DOMAIN/api/health`. Caddy automatically provisions and renews HTTPS certificates when DNS and firewall requirements are met. The app service is internal to the Compose network; Caddy is the only service exposing public web ports.

## Important limits

- This is a single-instance SQLite deployment. Do not horizontally scale it or run multiple app containers against separate local databases.
- The health endpoint checks application status and provider configuration only; it does not verify provider credits or successful model inference.
- Automated tests do not replace security testing, legal review, or production acceptance testing.
- A VPS, domain, and AI provider account may involve costs; no source package can make those external services free or provision them without authorization.

# THEO AI — final launch requirements

This archive contains the application source, starter legal pages, Docker configuration, and automated tests. It is **not possible to complete a real public launch from the source archive alone**. The operator must supply the following account-specific information and authorize the external actions.

## Required before public launch

1. **AI provider** — create a provider API key (Groq, OpenAI, or Anthropic), set it in the host's secret/environment settings, and set the matching model ID. Never commit `.env` or API keys.
2. **Administrator** — choose a dedicated admin email and generate a unique password of at least 16 characters. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` as host secrets. Do not reuse a personal or previously exposed password.
3. **Legal operator details** — replace every bracketed placeholder in `public/privacy.html` and `public/terms.html` with the real operator/legal name, privacy contact, operating jurisdiction, and any service-specific terms. Have the pages reviewed for the jurisdictions where the service will be offered. Do not publish with placeholders.
4. **Hosting and domain** — choose a hosting account, attach persistent storage at `/data`, configure HTTPS and a domain, and set `THEO_DB_PATH=/data/theo.sqlite`. The app cannot create these external accounts or choose a domain on the operator's behalf.
5. **Backups and operations** — configure encrypted database backups, restore testing, monitoring, provider spending limits, and a process for security updates and account/data deletion requests.
6. **Dependency lockfile** — run `npm install --package-lock-only` in a network-enabled environment, review the generated `package-lock.json`, commit it, then deploy using `npm ci`. The build environment used to prepare this archive could not reach the package registry, so a valid lockfile is intentionally not fabricated.
7. **Production acceptance test** — deploy to a staging URL first. Verify registration, login/logout, admin bootstrap, each enabled provider, daily quota, rate limiting, HTTPS cookies, restart persistence, backups, and privacy/terms links before opening registration to the public.

## Local Docker deployment

1. Copy `.env.example` to `.env` and fill in strong, unique values. Configure at least one AI provider and its model.
2. Replace the legal placeholders before exposing the service.
3. Run `docker compose up --build -d`.
4. Check `https://YOUR-DOMAIN/api/health` after configuring a reverse proxy with HTTPS. Do not expose the app publicly over plain HTTP.
5. Back up the Docker volume `theo-data` regularly and test restoration.

## Important limits

- SQLite and the in-app rate limits are designed for a single app instance with one persistent database volume. Do not horizontally scale this configuration.
- The health endpoint reports application/provider configuration, not successful inference or provider account credits.
- Automated tests passing does not constitute a penetration test, legal review, or live deployment verification.

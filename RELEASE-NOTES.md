# THEO AI — release candidate notes

## Included in this package

- Existing THEO AI interface and account/admin functionality retained.
- Self-hosted Docker Compose deployment with Caddy-managed HTTPS.
- App container runs as the non-root Node user, with a read-only root filesystem, dropped Linux capabilities, a small writable `/tmp`, and persistent SQLite storage at `/data`.
- Bounded and normalized conversation history to keep requests within safe limits and prevent malformed role sequences from breaking provider calls.
- Preflight command to catch missing domain, admin settings, provider configuration, and legal placeholders before deployment.
- Automated tests for administrator bootstrap, account collision protection, daily quotas, bounded history, and Groq message sequencing.

## Verification performed in this environment

- `node --check` passed for server, frontend JavaScript, and preflight script.
- `npm test`: 7 tests passed, 0 failed.
- Sample-value preflight correctly rejected the placeholder domain and unfinished legal pages.
- Source scan found no recognizable provider API-key patterns.

## Still required before public launch

- Generate and commit `package-lock.json` using `npm install` on an internet-connected development machine. The package registry was unreachable in this environment, so no lockfile was fabricated.
- Replace all privacy/terms placeholders with the real operator identity, contact details, jurisdiction, and legally reviewed provisions.
- Set a real domain, administrator email, a new unique password, and a valid AI provider key/model in the server-side `.env` file.
- Validate the Docker Compose configuration and build on the target server (Docker is not installed in this verification environment).
- Run live staging tests, verify provider inference and billing limits, and test encrypted backup restoration.

This is a tested release candidate, not a claim that the service has already been deployed or is legally cleared for public use.

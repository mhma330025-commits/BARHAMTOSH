# BARHAMTOSH — Deployment Readiness

This checklist complements the local setup guide. It does not claim that the
application has been deployed or that external providers are connected.

## Project commands

The repository includes `bun.lock`; use Bun so dependency installation follows
the committed lockfile:

```bash
bun install --frozen-lockfile
bun run lint
bun run test
bun run build
bun run dev
```

The GitHub Actions workflow at `.github/workflows/ci.yml` runs the type check,
API/integration tests, and production build for pushes to `main`, pushes to
`prep/**`, and pull requests targeting `main`.

## Container deployment

A production `Dockerfile` is included for hosts that build from the GitHub
repository. The service listens on the host-provided `PORT` (default 3000).
Configure durable mounted volumes for both `/app/data` and `/app/uploads`.
Back up the SQLite database, uploaded files, and encryption keys together.
Do not use ephemeral container storage for user data.

## Environment setup

Configure these values in the hosting provider's secret/environment settings;
never commit real credentials:

- `NODE_ENV=production`
- `SESSION_SECRET`: independent random secret, at least 32 characters.
- `HEALTH_ENCRYPTION_KEY`: separate random secret, at least 32 characters.
- `BARHAMTOSH_ADMIN_PASSCODE`: strong first-run admin secret, at least 32 characters.
- `PORT`: supplied by the hosting platform (defaults to 3000).
- `GEMINI_API_KEY`: optional; required only for the Gemini assistant.

Production startup now fails closed if any of the three required secrets are
missing or shorter than 32 characters. Keep the session and health keys stable
across restarts; back them up securely. Changing them invalidates sessions and
can make previously encrypted health data unreadable.

## Production blockers to resolve

- **OTP delivery is not integrated.** Production OTP requests now return HTTP
  503 and do not generate or expose preview codes. This is an intentional
  fail-closed safeguard until a real SMS provider adapter is implemented,
  configured, and tested end to end.
- **Persistent storage is mandatory.** Mount durable storage at `/app/data`
  and `/app/uploads`; test backup and restore procedures.
- **Rate limiting is in-memory.** Multi-instance production deployments need a
  shared rate-limit store and monitoring.
- **External services remain separate tasks.** Payment, SMS, tax/e-invoice,
  mapping, and AI provider integrations must each be configured and verified
  with their own credentials and test environments before being described as
  live services.
- **Operational protection needs review.** Validate HTTPS, logging, monitoring,
  access controls, upload scanning, and database restore procedures.

## Safe release sequence

1. Run GitHub Actions and resolve all failures.
2. Review authentication, admin initialization, uploads, and sensitive health data.
3. Configure secrets and durable storage in the hosting provider.
4. Deploy to a private staging environment using test data.
5. Implement and verify SMS delivery before enabling production OTP login.
6. Verify backups, restore procedures, HTTPS, logs, and monitoring.
7. Deploy publicly only after the production blockers are resolved.

## Current status

The repository now has repeatable CI checks and a production container recipe.
These are preparation steps, not a live deployment, a full production security
audit, or confirmation that third-party services are connected.

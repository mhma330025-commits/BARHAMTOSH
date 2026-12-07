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

## Environment setup

1. Copy `.env.example` to `.env` for local development.
2. Generate independent, high-entropy values for `SESSION_SECRET` and
   `HEALTH_ENCRYPTION_KEY`.
3. Keep both values stable across restarts and deployments. Back them up
   securely. The application currently creates runtime fallback values when
   they are absent; those fallback values change on process restart. This can
   invalidate sessions and make previously encrypted health data unreadable.
4. Set `BARHAMTOSH_ADMIN_PASSCODE` securely before exposing first-run admin
   setup to the public.
5. Keep `.env` and all real credentials out of Git.

`GEMINI_API_KEY` is optional for the AI assistant. Without it, the assistant
endpoint reports that the key is not configured.

## Production blockers to resolve

- **OTP delivery is not verified.** In `server/routes.ts`, the OTP response
  includes `previewOtp` whenever `SMS_PROVIDER_URL` is unset, and hides it
  when that variable is set. The reviewed code does not demonstrate an actual
  SMS-provider request. Do not treat setting that variable alone as an SMS
  integration. Implement and test a real provider adapter, then ensure preview
  codes can never be returned in production.
- **Persistent storage is required.** The application uses SQLite and a local
  uploads directory. Any hosting platform must provide durable persistent
  storage and backups for the database, uploads, and encryption keys.
- **Secrets must be validated at startup.** Production startup should fail
  closed if required secrets are absent or weak, rather than silently using
  per-process fallback keys.
- **External services remain separate tasks.** Payment, SMS, tax/e-invoice,
  mapping, and AI provider integrations must each be configured and verified
  with their own credentials and test environments before being described as
  live services.
- **Operational protection needs review.** The current rate limiter is
  in-memory; production deployments with multiple server instances need a
  shared rate-limit store and monitoring.

## Safe release sequence

1. Run the GitHub Actions checks and resolve any failures.
2. Review authentication, OTP, admin initialization, uploads, and sensitive
   health-data handling.
3. Configure secrets and durable storage in the hosting provider.
4. Test the application in a private staging environment using test data.
5. Verify backups, restore procedures, HTTPS, logs, and monitoring.
6. Deploy only after the production blockers above are resolved.

## Current status

This document and CI workflow prepare the repository for repeatable checks.
They do not constitute a production security audit, successful live deployment,
or confirmation that third-party services are connected.

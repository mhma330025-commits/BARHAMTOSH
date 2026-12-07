# Vercel Deployment Readiness — BARHAMTOSH

## Current verified architecture

- The application starts as a long-running Express process from `server.ts`.
- The database module opens `better-sqlite3` at `data/barhamtosh.db` by default (or `BARHAMTOSH_DB_PATH`).
- Uploads are written to the local `uploads/` directory.
- WebSockets are attached to the Node HTTP server in `server.ts`.
- Authentication sessions are stored in the SQL `sessions` table; the browser currently holds the bearer token in JavaScript memory only.

## Why this branch is not deployment-ready on Vercel yet

Vercel Functions are request-oriented/serverless. The current design assumes a persistent process and writable local filesystem. A local SQLite file and local uploads directory are not durable shared storage across function instances or deployments. The current WebSocket server also cannot be assumed to remain attached to a Vercel Function as a persistent realtime server.

Do not deploy this branch as a production system until these boundaries are addressed. A successful Vite build does not prove that the backend runtime, database, uploads, or realtime features work on Vercel.

## Required architecture decisions before production

1. **Database:** move production data to a managed persistent database. Prefer a managed PostgreSQL service for a general multi-module platform, or select a SQLite-compatible hosted service only after validating its driver, transaction behavior, and concurrency against the existing synchronous `better-sqlite3` code. This is a code migration, not just an environment-variable change.
2. **Uploads:** move user media and documents from local `uploads/` to durable object storage; keep only object keys/URLs in the database.
3. **Realtime:** move WebSocket delivery to a supported persistent realtime service or a separately hosted Node service. Verify typing, notifications, and live updates end-to-end.
4. **Sessions:** replace the current in-memory browser token lifecycle with a reviewed persistent browser session design (prefer HttpOnly, Secure, SameSite cookies with CSRF protections where applicable). Do not put bearer tokens in localStorage as a shortcut.
5. **Secrets:** configure independent `SESSION_SECRET` and `HEALTH_ENCRYPTION_KEY` values (at least 32 characters each) in the hosting provider's encrypted environment settings. Never commit real values.
6. **WhatsApp:** configure and verify Meta Cloud API credentials and an approved Utility template. Preview OTP is test-only and must remain disabled in production.

## Safe deployment sequence

1. Select the production database and storage/realtime providers.
2. Implement adapters and a migration/backup plan without deleting the current SQLite data.
3. Add integration tests against the selected production-like services.
4. Verify auth persistence, uploads, realtime, and all existing modules.
5. Deploy a staging environment and run smoke tests.
6. Only then promote to production.

## Current release gate

The Vercel production deployment is **blocked** until the persistent database, object storage, realtime strategy, and browser session lifecycle are implemented and tested. Keep the existing pull request unmerged until those gates are satisfied.

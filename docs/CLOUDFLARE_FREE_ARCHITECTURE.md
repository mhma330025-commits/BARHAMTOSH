# Cloudflare Free Architecture — BARHAMTOSH

## Approved direction

The deployment direction is approved as follows:

- **Vercel:** frontend hosting and preview.
- **Cloudflare Workers (Free):** target serverless API runtime, introduced through a new Worker entry point and gradual route migration.
- **PostgreSQL:** remains the approved central production database. It must be hosted by a separate PostgreSQL provider; Cloudflare Hyperdrive connects Workers to that existing database.
- **Cloudflare R2:** target durable object storage for uploads and media.
- **Cloudflare Durable Objects:** candidate realtime/WebSocket coordination layer, subject to a proof-of-concept and quota validation.

This is an architecture decision only. It does not mean Cloudflare resources have been created, PostgreSQL has been provisioned, application code has been ported, or production has been deployed.

## Verified current application constraints

The current codebase is not directly deployable as-is to Workers:

- `server.ts` starts a long-running Express server with `node:http`.
- `server/db.ts` uses native `better-sqlite3`, a local SQLite file, synchronous prepared statements, and SQLite-specific SQL.
- Uploads are written to the local `uploads/` directory through filesystem APIs.
- WebSockets are attached to the Node HTTP server using the existing `ws` implementation.
- The application schema currently declares 71 tables and its SQL call sites span many service modules.

Cloudflare supports Express in Workers with compatibility settings, but that does not make this existing Node server, native SQLite driver, local filesystem persistence, and attached WebSocket server portable without changes. Do not attempt a direct deploy of the current `server.ts` as a shortcut.

## Target request/data flow

1. Browser loads the frontend from Vercel.
2. Frontend calls a versioned BARHAMTOSH API hosted by Cloudflare Workers.
3. Worker uses Cloudflare Hyperdrive to connect to the separately hosted PostgreSQL database with a supported PostgreSQL driver (Cloudflare currently recommends `pg` / node-postgres).
4. Uploads are stored in R2; PostgreSQL stores object keys and metadata, not local filesystem paths.
5. Realtime connections are handled by Durable Objects/WebSocket APIs after a focused prototype confirms chat delivery, reconnect behavior, authorization, and persistence integration.
6. PostgreSQL remains the source of truth for durable application records. Durable Object SQLite storage must not become a replacement for the approved central PostgreSQL database.

## Free-plan limits to design against

The following published Cloudflare Free limits were checked against Cloudflare documentation on 2026-12-07. They are ceilings, not performance guarantees:

- Workers: 100,000 requests/day and 10 ms CPU time per request on the Free plan.
- Hyperdrive: 100,000 database queries/day on the Free plan.
- Durable Objects: 100,000 requests/day and 13,000 GB-seconds/day; Free supports SQLite-backed Durable Objects only, with a 5 GB account storage limit.
- R2 Standard free tier: 10 GB-month storage, 1 million Class A operations/month, 10 million Class B operations/month, and no egress charge.

When a Workers/Hyperdrive/Durable Objects Free quota is exceeded, further operations can fail until the quota resets. R2 usage beyond the included tier can be billable. Configure account spending controls and usage alerts before enabling billable services. Do not assume the separate PostgreSQL provider is free.

## Implementation sequence

### Stage A — compatibility inventory

- Complete the inventory of every SQLite query, transaction, generated ID, migration, and SQLite-specific expression.
- Map existing Express routes and middleware to Worker-compatible handlers.
- Inventory filesystem use, upload flows, cookies/sessions, and WebSocket events.
- Preserve the existing API contracts and all platform modules.

### Stage B — independent Worker proof-of-concept

- Add a separate Worker entry point and Wrangler configuration without replacing `server.ts`.
- Prove a health endpoint, authentication boundary, PostgreSQL connection through Hyperdrive, and one read/write integration test.
- Do not expose production data or secrets in preview environments.
- Keep the existing SQLite application operational and unchanged.

### Stage C — PostgreSQL and storage foundations

- Select and approve a PostgreSQL provider separately; compare region, backups/PITR, TLS, connection limits, free/paid quotas, and exportability.
- Build versioned PostgreSQL migrations and a tested import/reconciliation process.
- Add R2 upload/download adapters with authorization, content-type/size validation, and object-key storage.
- Keep local SQLite data and backups intact until parity and rollback are proven.

### Stage D — route-by-route migration

- Move API modules in small, reviewable groups.
- Replace synchronous SQLite calls with asynchronous PostgreSQL operations and explicit transaction handling.
- Test authentication, account age/gender requirements, permissions, messaging, groups, posts, marketplace, delivery, health, invoices, innovation, and administration.
- Do not use unreviewed dual-writes. Use controlled export/import and reconciliation.

### Stage E — realtime and session security

- Prototype Durable Objects for WebSocket coordination, while PostgreSQL remains the durable record store.
- Verify authorization for every socket and event, reconnect behavior, message ordering, and delivery recovery.
- Implement secure HttpOnly/Secure/SameSite session cookies and CSRF protections where applicable.
- Keep secrets in encrypted platform settings; never commit them.

### Stage F — staging and release gate

- Run automated tests and end-to-end smoke tests against staging services.
- Verify all migrated row counts, foreign keys, unique constraints, representative records, uploads, and realtime flows.
- Confirm rollback to the preserved SQLite snapshot.
- Promote only after explicit review. No automatic production cutover or merge is authorized by this architecture approval.

## Open decisions and blockers

- Managed PostgreSQL provider: **not selected**.
- Cloudflare account/workspace and actual Free-plan eligibility: **not verified in this repository**.
- Worker compatibility proof-of-concept: **not implemented**.
- R2 bucket and upload adapter: **not created**.
- Durable Objects realtime prototype: **not implemented**.
- Full SQLite-to-PostgreSQL migration and data rehearsal: **not implemented**.
- Vercel frontend/API routing and production secrets: **not configured**.

## Release status

**Not production-ready.** This document records the approved target architecture and the constraints to satisfy. It is not evidence of provisioned infrastructure, migrated data, successful Worker deployment, or a working production platform.

# Cloudflare Free Architecture — BARHAMTOSH

## Approved direction

The current approved direction is to keep the platform on Cloudflare's Free services as far as practical, without selecting an external database provider or enabling paid services:

- **Vercel:** existing frontend hosting and preview, pending deployment verification.
- **Cloudflare Workers (Free):** target API runtime, introduced through a separate Worker entry point and gradual route migration.
- **Cloudflare D1 (Free):** target central relational database, subject to capacity and workload validation.
- **Cloudflare R2:** target object storage for uploads and media, subject to the current account quota and spending controls.
- **Cloudflare Durable Objects:** candidate for realtime/WebSocket coordination, only after a focused prototype and quota review.

The previous PostgreSQL/Hyperdrive/Neon proposal is superseded by this decision. Do not provision Neon, another PostgreSQL provider, Hyperdrive, or a paid service under this plan.

This is an architecture decision only. It does not mean Cloudflare resources have been created, data has been migrated, application routes have been ported, or production has been deployed.

## Verified current application constraints

The current codebase is not directly deployable to Workers as-is:

- `server.ts` starts a long-running Express/Node server.
- `server/db.ts` uses native `better-sqlite3`, a local SQLite file, and synchronous statements.
- The schema declares 71 application tables.
- The source inventory records 453 direct `db.prepare` call sites, 9 direct `db.transaction` call sites, and 86 `lastInsertRowid` usages.
- Uploads use local filesystem storage under `uploads/`.
- WebSockets use the Node `ws` package attached to the Node HTTP server.

D1 uses SQLite-compatible SQL through an asynchronous Worker binding. This is a closer SQL match than PostgreSQL, but it is not a drop-in replacement for the synchronous native `better-sqlite3` API. Do not import the current database module or Node server into the Worker.

## Target request/data flow

1. Browser loads the frontend from Vercel.
2. Frontend calls a versioned BARHAMTOSH API on Cloudflare Workers.
3. Worker uses a D1 binding for durable relational records.
4. Uploads are stored in R2; D1 stores object keys and metadata, not local filesystem paths.
5. Realtime connections may use Durable Objects after authorization, reconnect, message-delivery, and quota tests.
6. D1 remains the central relational source of truth if the workload fits the Free-plan limits. Durable Object storage is not a substitute for the central application database.

## D1 Free-plan limits and constraints

The official D1 documentation currently lists:

- 10 D1 databases per Free account.
- 500 MB maximum size per database.
- 5 GB total D1 storage per Free account.
- 5 million rows read per day and 100,000 rows written per day.
- 50 read subrequests per Worker invocation on Free.
- 7 days of Time Travel history on Free.

D1 enforces the daily row-read and row-write limits. If an account exceeds either daily limit, further D1 queries can fail until the daily reset. These are hard capacity constraints, not service-level guarantees. Confirm current limits in the Cloudflare dashboard before provisioning.

Official references:
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/d1/reference/faq/
- https://developers.cloudflare.com/d1/worker-api/

Workers, R2, and Durable Objects also have their own quotas. Do not assume that all traffic, media storage, or realtime usage is unlimited or permanently free. Configure account spending controls and usage alerts; do not enable paid overages without explicit approval.

## Implementation sequence

### Stage A — compatibility and capacity inventory

- Keep the current SQLite database and Node application unchanged.
- Complete the schema, index, foreign-key, trigger, SQL-call-site, transaction, generated-ID, upload, session, and WebSocket inventory.
- Measure the current database file size and realistic daily read/write workload before deciding whether D1 Free is sufficient.
- Identify large blobs or files that must move to R2 rather than D1 rows.

### Stage B — isolated D1 proof of concept

- Add a separate Worker entry point and D1 binding without replacing `server.ts`.
- Create a versioned D1 migration for a small, non-sensitive test table.
- Prove prepared statements, reads, writes, batch atomicity, error handling, and a Worker-to-D1 integration test.
- Use only synthetic test data. Do not copy personal or production records into preview.

### Stage C — schema and migration rehearsal

- Convert the existing 71-table schema into reviewed, versioned D1 SQL migrations.
- Replace synchronous database access with asynchronous repository functions.
- Replace manual transaction assumptions with supported D1 batch operations and explicitly tested boundaries.
- Review all `PRAGMA`, schema-introspection, generated-ID, conflict-handling, date/time, and multi-statement SQL behavior.
- Export a consistent SQLite backup, checksum it, and rehearse import into a disposable D1 database.
- Reconcile table counts, IDs, foreign keys, uniqueness, indexes, and representative records.

### Stage D — incremental API migration

- Move one small API area at a time behind the Worker, preserving API contracts.
- Keep the existing Node/SQLite application operational during development.
- Test account creation, login, required age and gender fields, permissions, messaging, groups, posts, commerce, delivery, healthcare, invoices, innovation, and administration.
- Do not introduce unreviewed dual-writes. Use a controlled export/import and a defined cutover plan.

### Stage E — storage, realtime, and session security

- Add R2 upload/download adapters with authorization, file-size/type validation, and private object access.
- Prototype Durable Objects for realtime only after quota and reconnect testing.
- Review secure HttpOnly/Secure/SameSite cookies, CSRF protections, and authorization at every API and socket boundary.
- Keep secrets in encrypted platform settings; never commit them.

### Stage F — staging and release gate

- Run automated tests and end-to-end smoke tests against isolated staging resources.
- Verify row counts, constraints, uploads, authentication, messaging, and all migrated workflows.
- Measure D1 row reads/writes and database size against Free quotas using realistic test loads.
- Confirm rollback to the preserved SQLite snapshot.
- Do not merge, cut over, or deploy production without explicit review.

## Open blockers

- Cloudflare account and actual Free-plan eligibility: not verified here.
- D1 database and binding: not created.
- D1 migrations for the 71-table schema: not implemented.
- Asynchronous D1 repository layer: not implemented.
- R2 bucket and upload adapter: not created.
- Durable Objects realtime prototype: not implemented.
- Full data import/reconciliation and rollback rehearsal: not performed.
- Vercel-to-Worker routing and production secrets: not configured.

## Release status

**Not production-ready.** This document records the current target architecture and migration constraints. It is not evidence of provisioned infrastructure, migrated data, successful Worker deployment, or a working production platform.

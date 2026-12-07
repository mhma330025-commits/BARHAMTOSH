# D1 Migration Foundation — BARHAMTOSH

## Decision

Cloudflare D1 Free is the approved database target for the current cost-constrained plan, subject to a capacity proof-of-concept. The earlier PostgreSQL/Neon/Hyperdrive proposal is superseded. No external database provider or paid plan is approved.

The current local SQLite database remains untouched and remains the source of truth until a controlled migration and explicit cutover approval.

## Evidence from the current codebase

The static inventory on the development branch reports:

- 71 declared application tables.
- 453 direct `db.prepare` call sites.
- 9 direct `db.transaction` call sites.
- 86 `lastInsertRowid` usages.
- SQLite-specific schema and query behavior including `PRAGMA`, `AUTOINCREMENT`, `INSERT OR IGNORE`, `INSERT OR REPLACE`, and SQLite date expressions.
- A native synchronous `better-sqlite3` dependency in `server/db.ts`.
- A local database file and local filesystem upload paths.

These counts are a static inventory, not a runtime workload measurement or proof that every dynamic SQL path has been captured.

## Why D1 is a closer fit — and what still must change

D1 uses SQLite-compatible SQL and supports prepared statements through the Cloudflare Worker binding API. This reduces SQL-dialect conversion compared with PostgreSQL.

D1 is not a drop-in replacement for `better-sqlite3`:

- D1 operations are asynchronous; the current application database calls are synchronous.
- D1 statements are prepared and executed through the Worker binding, with explicit result handling.
- Manual transaction control cannot simply be carried over; D1 batch operations and their atomicity must be used and tested.
- Runtime `PRAGMA`/schema-inspection behavior must be replaced with versioned migrations.
- Generated-ID behavior must be mapped and tested using supported D1 result metadata or `RETURNING`.
- The existing Node Express server, filesystem uploads, and Node WebSocket server are separate portability issues and must not be imported into the Worker.

Official API references:
- https://developers.cloudflare.com/d1/worker-api/
- https://developers.cloudflare.com/d1/worker-api/prepared-statements/
- https://developers.cloudflare.com/d1/reference/migrations/

## Free-plan capacity gate

Current published D1 Free limits include 500 MB per database, 5 GB total D1 storage per account, 5 million rows read per day, 100,000 rows written per day, 50 read subrequests per Worker invocation, and 7 days of Time Travel history.

These limits can cause queries to fail when daily quotas are exceeded. Before using D1 for production workloads, measure:

1. Current SQLite database file size and expected growth.
2. Daily rows read/written under representative usage.
3. The cost of common dashboard, feed, search, chat, and reporting queries.
4. Index coverage and query plans.
5. Backup/export and restore procedures.

If the application cannot fit within these limits, stop before production cutover and return with a capacity decision. Do not silently enable paid billing or switch to an external database.

Source: https://developers.cloudflare.com/d1/platform/limits/

## Implementation phases

### Phase 0 — preserve and measure

- Keep the current SQLite database, schema, and Node runtime unchanged.
- Record the database size, schema checksum, table counts, indexes, triggers, and foreign-key relationships.
- Complete the SQL call-site audit, including dynamically constructed statements.
- Establish representative synthetic test data and query workload measurements.
- Do not run seed routines against any production database.

### Phase 1 — schema migrations

- Convert the current 71-table schema into ordered, versioned D1 SQL migration files.
- Review all constraints, indexes, triggers, default values, and foreign keys.
- Replace runtime schema mutation and `PRAGMA` inspection with migration-managed schema evolution.
- Test migrations against a disposable local D1 database before any remote database exists.

### Phase 2 — asynchronous repository adapter

- Define a Worker-only asynchronous repository boundary around D1.
- Keep the existing Node/SQLite adapter for local development while route migration is underway.
- Port one service at a time; do not attempt a blind global replacement of `db.prepare`.
- Explicitly map query results, changes, generated IDs, conflict behavior, and error handling.
- Replace manual transaction flows with reviewed D1 batch operations; test rollback/atomicity assumptions.
- Add unit and integration tests for every migrated service.

### Phase 3 — import rehearsal

- Create a consistent SQLite backup and record its checksum.
- Import only synthetic or explicitly approved test data into a disposable D1 database.
- Preserve primary keys and relationships.
- Reconcile all 71 table counts, foreign keys, unique constraints, indexes, and representative records.
- Rehearse restore from the retained SQLite backup.
- Measure import time and D1 quota consumption.

### Phase 4 — incremental Worker routes

- Keep `server.ts` and the current production runtime operational.
- Move one API group at a time to the Worker, preserving API contracts.
- Validate authentication, account creation, required age/gender fields, sessions, permissions, messaging, groups, posts, commerce, delivery, healthcare, invoices, innovation, and administration.
- Do not use unreviewed dual-writes.
- Use a controlled export/import and a documented cutover/rollback plan.

### Phase 5 — files and realtime

- Move uploads to R2 only after authorization, file limits, content-type checks, private access, and deletion behavior are tested.
- Prototype Durable Objects for realtime separately; do not make them the source of truth for platform records.
- Review session cookies, CSRF protections, API authorization, and socket authorization.
- Keep all secrets in encrypted environment settings, never in source control.

### Phase 6 — release gate

- Run full CI and staging end-to-end tests.
- Confirm data reconciliation, query quotas, storage headroom, upload access, and realtime behavior.
- Confirm rollback to the retained SQLite snapshot.
- Require explicit approval before merge, production deployment, data cutover, or any paid resource.

## Current status

- D1 database: not created.
- D1 binding in Wrangler: not configured; a real database ID is required.
- 71-table D1 migrations: not implemented.
- Async D1 repository adapter: not implemented.
- Data import/reconciliation: not performed.
- R2 and Durable Objects: not provisioned.
- Production deployment/cutover: not performed.

**This is a migration plan, not a claim of production readiness.**

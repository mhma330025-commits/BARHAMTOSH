# PostgreSQL Migration Foundation — BARHAMTOSH

## Decision recorded

PostgreSQL is approved as the **target central production database** for BARHAMTOSH. This does not authorize deleting, replacing, or abandoning the current SQLite database. SQLite remains the source of truth until a verified migration and an explicit cutover.

The PostgreSQL hosting provider is intentionally not selected in this change. Provider selection must account for connection pooling, backups/PITR, region, TLS, operational limits, cost, and compatibility with the chosen Node.js driver.

## Verified baseline (development branch)

- The current application opens SQLite through `better-sqlite3` in `server/db.ts`.
- The schema declares 71 application tables, spanning identity, profiles, social features, groups, messaging, commerce, transport/delivery, healthcare, real estate, jobs, agriculture, innovation, invoices, news, and community operations.
- SQL access is spread across the database module and service modules including `auth-v2.ts`, `delivery.ts`, `innovations.ts`, `invoices.ts`, `news.ts`, `routes.ts`, and `seed.ts`.
- The current code uses SQLite-specific behavior including `PRAGMA`, `AUTOINCREMENT`, `INSERT OR IGNORE`, `INSERT OR REPLACE`, `lastInsertRowid`, and SQLite date expressions. Several services use multi-statement transactions.
- `server.ts` starts a long-lived Express/Node process, attaches WebSockets, and serves local `uploads/`. These are separate deployment concerns and are not solved by changing the database alone.

## Migration safety rules

1. Do not remove or mutate the current SQLite production data as part of schema preparation.
2. Do not perform a blind text replacement of SQL syntax or change all services in one commit.
3. Do not use unreviewed dual-writes as the migration strategy. A failed second write can create silent divergence.
4. Every migration must be versioned, repeatable where practical, observable, and tested against a production-like PostgreSQL instance.
5. Keep a tested backup and a documented rollback path. Do not cut over until row counts, key relationships, constraints, representative records, and application workflows reconcile.
6. Preserve existing API contracts and all current modules during the transition.

## Phased implementation

### Phase 0 — baseline and inventory (this change)

- Record the approved target database and current SQLite compatibility risks.
- Keep this work on a dedicated feature branch.
- No production data, application queries, or runtime database behavior are changed in this phase.

### Phase 1 — schema and query inventory

- Export the live SQLite schema and enumerate every table, index, trigger, foreign key, and migration.
- Inventory every database call site, prepared statement, transaction, generated ID use, and SQLite-only expression.
- Classify SQL into portable SQL and PostgreSQL-specific rewrites.
- Add tests for transaction boundaries and generated IDs before changing their implementation.

### Phase 2 — PostgreSQL foundation

- Select a managed PostgreSQL provider and a supported Node.js driver.
- Introduce a typed database boundary with explicit transaction handling and parameterized queries.
- Add versioned PostgreSQL migrations; preserve SQLite initialization for local development until parity is proven.
- Use a connection pool suitable for the selected runtime. Do not create a new database connection per request.
- Add integration tests that run against PostgreSQL, not SQLite mocks.

### Phase 3 — data migration rehearsal

- Take a consistent SQLite backup and record its checksum and table row counts.
- Convert schema types and constraints deliberately (including booleans, timestamps, JSON/text fields, and generated identifiers).
- Import in dependency order while preserving primary keys and relationships.
- Reconcile per-table row counts, foreign-key integrity, unique constraints, and representative application records.
- Rehearse the import more than once and measure downtime before scheduling a cutover.

### Phase 4 — application parity and controlled cutover

- Port one service area at a time and run the complete test suite after each area.
- Validate authentication, sessions, messaging, groups, posts, commerce, deliveries, healthcare, invoices, innovation, and administration workflows.
- Freeze writes for the final consistent export/import, verify reconciliation, then switch the database configuration.
- Retain the pre-cutover SQLite backup read-only for the agreed rollback window. Never automatically delete it.

### Phase 5 — deployment readiness

- Move uploads to durable object storage and verify upload/download authorization.
- Move WebSocket/realtime workloads to a supported persistent service or separately hosted Node runtime.
- Replace the browser's in-memory bearer-token lifecycle with a reviewed secure cookie/session design and CSRF protections where applicable.
- Configure independent production secrets and verify WhatsApp Cloud API credentials.
- Run staging smoke tests and operational checks before any production promotion.

## Current blockers

- PostgreSQL provider and connection/runtime model: not yet selected.
- Full schema/query inventory and PostgreSQL migration scripts: not yet implemented.
- Durable object storage: not yet implemented.
- Persistent realtime hosting: not yet implemented.
- Browser session redesign: not yet implemented.
- Production migration, cutover, and rollback rehearsal: not yet performed.

## Release gate

This document is a migration foundation only. It is **not** evidence that PostgreSQL has been provisioned, that data has been migrated, or that BARHAMTOSH is ready for production on Vercel. Keep the existing release PR unmerged until the above gates pass.

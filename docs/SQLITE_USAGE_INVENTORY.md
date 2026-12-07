# SQLite Usage Inventory — BARHAMTOSH

## Scope and method

Inventory generated from the tracked TypeScript server files on `feature/postgresql-migration-foundation` on 2026-12-07. The scan covered every `server/*.ts` file plus `server.ts` and the tracked scripts. Counts below are static source occurrences, not runtime query telemetry. Dynamic SQL assembled from variables still requires manual review.

## Database call-site inventory

| File | Lines | `db.prepare` | `db.transaction` | `lastInsertRowid` | Notes |
|---|---:|---:|---:|---:|---|
| `server/ai.ts` | 126 | 5 | 0 | 0 | Read-only dashboard aggregates |
| `server/auth-v2.ts` | 288 | 29 | 0 | 2 | Runtime schema inspection/ALTER TABLE; authentication and session reads/writes |
| `server/db.ts` | 1,018 | 3 | 0 | 0 | Native better-sqlite3 initialization, 71 declared tables, indexes/schema and additive migrations |
| `server/delivery.ts` | 964 | 63 | 1 | 4 | Delivery workflow and invoice generation; INSERT OR IGNORE; SQLite datetime expressions |
| `server/innovations.ts` | 780 | 33 | 1 | 6 | Innovation workflow; INSERT OR IGNORE; SQLite datetime expressions |
| `server/invoices.ts` | 1,311 | 71 | 4 | 1 | Invoice lifecycle, sequence allocation, payments and tax records |
| `server/news.ts` | 292 | 11 | 0 | 2 | Editorial/news workflows |
| `server/routes.ts` | 2,282 | 146 | 1 | 33 | Core API: users, social, chat, commerce, bookings, maps and other modules; INSERT OR IGNORE and INSERT OR REPLACE |
| `server/seed.ts` | 906 | 92 | 2 | 38 | Demo/initial data seeding; INSERT OR IGNORE; must not run against an uninitialized production database without an explicit reviewed seed policy |
| `server/ws.ts` | 131 | 0 | 0 | 0 | WebSocket service reads/writes through the shared database module |
| `server/security.ts` | 130 | 0 | 0 | 0 | Filesystem path/security checks |
| `server/whatsapp.ts` | 74 | 0 | 0 | 0 | WhatsApp provider adapter |
| **Total direct database call sites** | | **453** | **9** | **86** | Excludes SQL calls hidden behind any non-`db.prepare` helper or generated SQL |

## SQLite-specific compatibility findings

- Native driver: `better-sqlite3` is imported by `server/db.ts`; it is synchronous and depends on a native Node module. It cannot be carried into the Workers runtime as-is.
- Database file: local `data/barhamtosh.db`, with WAL and foreign-key PRAGMAs.
- Schema: exactly 71 declared application tables, 71 primary-key declarations, 29 inline UNIQUE declarations, 126 foreign-key REFERENCES clauses, and 1 CHECK constraint in the checked-in schema snapshot. No standalone CREATE INDEX statements were found in that snapshot or `server/db.ts`; query-performance/index design still needs a dedicated review. There are also idempotent column additions for `delivery_requests`, `innovations`, and user auth fields.
- Identity generation: 86 static uses of `lastInsertRowid` across the scanned files. PostgreSQL migration must use `INSERT ... RETURNING id` (or an equivalent explicit helper) and preserve numeric ID compatibility where required.
- Transactions: 9 direct `db.transaction` occurrences across delivery, innovation, invoice, core route, and seed services. Each must be converted to async PostgreSQL transactions with explicit rollback/error propagation.
- Conflict handling: 9 `INSERT OR IGNORE` occurrences and 1 `INSERT OR REPLACE` occurrence. These need semantic review; PostgreSQL `ON CONFLICT DO NOTHING/DO UPDATE` is not automatically equivalent to SQLite REPLACE.
- Time functions: SQLite `datetime('now')` and related expressions occur in multiple modules. Define a consistent timestamp/time-zone policy and convert deliberately.
- Schema migration: `PRAGMA table_info` and runtime `ALTER TABLE` logic exist in `server/db.ts` and `server/auth-v2.ts`; replace with versioned PostgreSQL migrations rather than runtime schema mutation.
- SQL placeholders: the current driver uses positional `?` placeholders. PostgreSQL driver queries normally use `$1, $2, ...`; a reviewed query adapter or explicit service migration is required.
- SQL behavior: review SQLite-specific scalar functions such as `MAX`, `COALESCE`, `LIKE`, date handling, and integer-backed booleans. Do not rely on blind text replacement.

## Non-database runtime dependencies

- `server.ts` creates a long-lived Express/Node HTTP server, serves Vite/static assets, creates a local `uploads/` directory, and attaches the existing WebSocket server.
- `server/ws.ts` uses the `ws` Node package and is attached to the Node HTTP server. This needs a separately designed Durable Objects/WebSocket implementation; it is not a simple package swap.
- `server/routes.ts` configures Multer disk storage under local `uploads/` and serves upload URLs; `server/innovations.ts` stores innovation-file metadata and URLs. The route module also reads a generated delivery ZIP/manifest from the local `delivery/` directory. Move these file flows to R2 only after mapping authorization, size/type limits, download access, and delivery-package behavior.
- `server/seed.ts` runs from `server.ts` startup through `seedIfEmpty()`. The Worker proof-of-concept must not import or invoke it.

## Migration order

1. Freeze the current SQLite schema as the reference and create a reproducible schema/foreign-key/index inventory.
2. Add a separate Worker entry point that does not import `server.ts`, `server/db.ts`, or any Node-only service.
3. Select a managed PostgreSQL provider, provision a staging database only after cost/region/backup review, and connect through Hyperdrive.
4. Build versioned PostgreSQL migrations and integration tests for each table and transaction boundary.
5. Port services incrementally, beginning with low-risk read-only health/metadata routes, then identity and core flows.
6. Rehearse export/import and reconcile all 71 tables, primary keys, foreign keys, unique constraints, and representative workflows.
7. Move uploads and realtime separately; cut over only after end-to-end staging tests and rollback rehearsal.

## Important limitation

This inventory is a static first pass. It is not yet a complete SQL AST audit, schema relationship report, or successful PostgreSQL migration. It does not authorize production changes. Keep SQLite data and the existing Node application untouched until migration parity is demonstrated.

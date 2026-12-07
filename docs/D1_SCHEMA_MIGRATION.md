# BARHAMTOSH D1 schema migration

## Initial migration

`migrations/0001_initial.sql` contains the 71 application table declarations from `server/db.ts`, followed by the additional columns applied by `ensureBarhamtoshAuthSchema()` and the idempotent schema extensions in `initSchema()`.

The migration deliberately excludes runtime `PRAGMA` statements. Foreign-key declarations remain in the table definitions and are checked by the schema test.

## Verification

Run:

```sh
npm test
```

The D1 schema test executes the migration against a disposable in-memory SQLite database using the project's pinned `better-sqlite3` dependency. It checks:

- Exactly 71 application tables are created.
- Required account, delivery, and innovation extension columns exist.
- The schema contains no invalid foreign-key declarations.
- The migration contains exactly 71 unique table declarations.

This is a SQLite syntax/schema compatibility check. It is **not** a Cloudflare D1 local-runtime test and does not prove Worker binding compatibility, D1 quota fit, application route compatibility, or production readiness.

## Next validation gate

Before configuring a remote D1 binding, run the same SQL with Wrangler against a disposable **local** D1 database and record the Wrangler/D1 runtime version and result. Then compare the resulting schema inventory with the source SQLite database, including indexes, triggers, and foreign keys. No remote database, production data, billing change, deployment, or cutover is authorized by this migration artifact.

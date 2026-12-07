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

## Wrangler local-D1 validation

A separate `wrangler.d1.local.toml` file defines a local-test-only binding with a placeholder UUID. It is intentionally separate from the deploy configuration in `wrangler.toml` and is not a real remote database reference.

Run:

```sh
npm install
node scripts/verify-d1-local.mjs
```

The verification script uses Wrangler v4, applies the migration with `--local` into a fresh temporary persistence directory, then queries the local D1 SQLite catalog and asserts that exactly 71 application tables exist. It does not pass `--remote`, create a Cloudflare resource, or access an account.

The GitHub Actions workflow `.github/workflows/d1-schema-validation.yml` runs the source-schema test, this isolated local-D1 verification, the D1 adapter contract tests, the isolated Worker route tests, and the frontend production build on branch pushes and pull requests.\n\n## Async D1 adapter foundation\n\n`cloudflare/d1-database.ts` introduces a small, dependency-free asynchronous adapter for D1 `first`, `all`, `run`, and ordered `batch` operations. It binds parameters, checks unsuccessful D1 results, and treats an empty batch as a no-op. Its contract is covered by `tests/d1-database-adapter.test.ts` and can be run with `npm run test:d1-adapter`.\n\nThis adapter is only a migration seam. It does **not** replace `better-sqlite3`, convert synchronous call sites, make Express compatible with Workers, or wire the existing authentication/routes to D1. The current Worker remains an isolated health-check proof of concept. Existing route migration must be performed feature-by-feature with authorization, session, and integration tests before any production cutover.

# PostgreSQL Migration Foundation — Superseded

This proposal is retained for history only. It is **not the approved database direction**.

The current approved direction for BARHAMTOSH is Cloudflare D1 on the Cloudflare Free plan, subject to capacity validation. Do not provision PostgreSQL, Neon, or Hyperdrive under the current plan.

See:
- `docs/CLOUDFLARE_FREE_ARCHITECTURE.md` for the approved architecture.
- `docs/D1_MIGRATION_FOUNDATION.md` for the D1 migration plan.

The existing SQLite database remains unchanged and must be preserved until a tested migration, data reconciliation, rollback rehearsal, and explicit cutover approval are complete.

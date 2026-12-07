# PostgreSQL Provider Evaluation — Superseded

The previous Neon Free recommendation is withdrawn and is **not approved**.

The current approved direction is Cloudflare D1 on the Cloudflare Free plan, subject to schema, workload, storage, and daily quota validation. Do not create a Neon project, external PostgreSQL database, Hyperdrive binding, or paid service under the current decision.

See `docs/CLOUDFLARE_FREE_ARCHITECTURE.md` and `docs/D1_MIGRATION_FOUNDATION.md`.

No external database was provisioned by the previous proposal. No production data should be copied until the D1 proof of concept and migration rehearsal pass.

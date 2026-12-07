# PostgreSQL Provider Evaluation — BARHAMTOSH

## Decision status

**Recommended candidate for a non-production staging database: Neon Free. Not yet approved or provisioned.**

The approved architecture remains:
- Vercel for the frontend.
- Cloudflare Workers for the API runtime.
- PostgreSQL as the central database.
- Cloudflare Hyperdrive as the Worker-to-PostgreSQL connection layer.

Cloudflare does not itself provide the managed PostgreSQL database in this design. A separate PostgreSQL provider is required.

## Why Neon is a viable candidate

Cloudflare's official Hyperdrive documentation explicitly lists Neon as a supported PostgreSQL-compatible provider and provides a Neon-specific connection guide:
- https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/
- https://developers.cloudflare.com/hyperdrive/reference/supported-databases-and-features/

Neon's published Free plan currently includes:
- 100 CU-hours of compute per project per month.
- 1 GB of PostgreSQL storage per project.
- 5 GB of public network transfer per project per month.
- Up to 10 branches per project.
- Compute scales to zero after 5 minutes of inactivity.
- 6 hours of instant-restore history and one manual snapshot.

Official source:
- https://github.com/neondatabase/website/blob/main/content/faqs/free-plan-limits-and-quotas.md

Cloudflare Hyperdrive is included in the Workers Free plan with a published limit of 100,000 database queries per day. Exceeding a Free-plan quota can cause further operations to fail until reset.
- https://developers.cloudflare.com/hyperdrive/platform/pricing/

## Recommended use

Use Neon Free only for:
- schema conversion experiments;
- automated integration tests;
- staging data that is synthetic or explicitly approved and non-sensitive;
- rehearsing import/export and reconciliation.

Do not treat this Free plan as an approved production database for BARHAMTOSH. The 1 GB storage ceiling, compute quota/scale-to-zero behavior, limited restore history, and single manual snapshot need to be considered against the platform's healthcare, identity, messaging, commerce, delivery, and invoicing data. Production use requires a separate review of backup/PITR, retention, access controls, region, operational support, and capacity.

## Connection design

For Workers, use Cloudflare Hyperdrive with a supported PostgreSQL driver. Cloudflare's Neon guide instructs users to create a dedicated database role and provide Hyperdrive with a direct (non-Neon-pooled) connection string; Hyperdrive supplies the connection pooling layer.

Never put the database connection string in:
- source code;
- `wrangler.toml`;
- frontend environment variables;
- GitHub commits or issue comments.

Store credentials only in the provider/Cloudflare encrypted configuration surfaces. Do not send credentials in chat.

## Not yet done

- No Neon account or project has been created.
- No PostgreSQL database has been provisioned.
- No Hyperdrive binding has been created.
- No production or personal data has been copied.
- No paid plan or billing setting has been enabled.

## Approval needed before provisioning

Confirm whether Neon Free may be used for an isolated staging database only. This approval does not authorize paid upgrades or production data migration. Any paid plan or production cutover requires a separate review and explicit approval.

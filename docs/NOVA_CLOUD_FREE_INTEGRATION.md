# BARHAMTOSH ↔ NOVA CLOUD FREE integration boundary

## Approved system ownership

- **NOVA CLOUD FREE** is the independently deployed central backend service hosted on the Cloudflare Free platform.
- **BARHAMTOSH** is a client application. Its browser/mobile frontend calls NOVA CLOUD FREE through versioned HTTPS APIs.
- Cloudflare D1, R2, and any future Cloudflare runtime bindings are owned and accessed by NOVA CLOUD FREE, not directly by the BARHAMTOSH client.
- Authentication, session issuance/validation, authorization, and shared business rules belong to NOVA CLOUD FREE. BARHAMTOSH must not maintain a second competing implementation of these responsibilities.

## Request path

`BARHAMTOSH client → HTTPS API → NOVA CLOUD FREE → D1/R2 and other approved Cloudflare resources`

The client must never receive Cloudflare database credentials, service tokens, or privileged bindings. All secrets remain server-side. API requests must use HTTPS, validate input on the server, enforce authorization for every protected operation, and return stable versioned response shapes.

## Integration stages

1. Finish and validate NOVA CLOUD FREE independently, including its runtime entry point, D1 binding, migrations, health/readiness checks, auth/session lifecycle, rate limits, and error handling.
2. Publish an explicit API contract (base URL, version prefix, endpoints, request/response schemas, auth headers, error codes, CORS policy, and environment configuration).
3. Add a BARHAMTOSH client API layer that reads the NOVA base URL from environment configuration. No endpoint URL or secret is hard-coded into the frontend.
4. Migrate one vertical slice at a time, beginning with account registration/login and session refresh/revocation. Verify both the backend integration tests and client flow before moving to the next module.
5. Move remaining modules to the same central API. Keep legacy Express/SQLite paths isolated until each module has a tested replacement and an explicit cutover plan.

## Current repository status and limits

This BARHAMTOSH repository contains an isolated Cloudflare Worker health-check proof of concept and an asynchronous D1 adapter foundation. These are engineering scaffolds, **not** the completed NOVA CLOUD FREE service and not a live connection from BARHAMTOSH to NOVA.

The D1 schema migration and local tests validate the database schema only. The adapter is not yet wired into the application routes. The existing Express server still depends on synchronous `better-sqlite3`, local filesystem uploads, and a Node WebSocket server.

Do not configure a production NOVA API URL, expose credentials, create remote Cloudflare resources, import real user data, deploy, or switch production traffic until the NOVA service and API contract are available and the owner explicitly approves the cutover.

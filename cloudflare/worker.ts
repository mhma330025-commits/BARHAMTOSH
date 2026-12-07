export interface Env {
  APP_ENV?: string;
}

/**
 * Isolated Cloudflare Workers entry point.
 *
 * This proof-of-concept intentionally does not import the existing Express
 * server, better-sqlite3 database module, seed routines, filesystem uploads,
 * or Node WebSocket server. Database and application routes are not wired yet.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method !== "GET") {
      return json(
        {
          ok: false,
          error: "method_not_allowed",
          allowed: ["GET"],
        },
        405,
        { allow: "GET" },
      );
    }

    if (url.pathname === "/health" || url.pathname === "/api/v1/health") {
      return json({
        ok: true,
        service: "barhamtosh-api",
        runtime: "cloudflare-workers",
        environment: env.APP_ENV ?? "unconfigured",
        database: "not_configured",
        phase: "isolated-runtime-smoke-test",
      });
    }

    return json(
      {
        ok: false,
        error: "not_found",
      },
      404,
    );
  },
};

function json(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

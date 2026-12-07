import assert from "node:assert/strict";
import test from "node:test";
import worker from "../cloudflare/worker.ts";

test("Cloudflare Worker health endpoint reports isolated runtime only", async () => {
  const response = await worker.fetch(
    new Request("https://barhamtosh-api-preview.workers.dev/api/v1/health"),
    { APP_ENV: "preview" },
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");

  const body = await response.json() as Record<string, unknown>;
  assert.equal(body.ok, true);
  assert.equal(body.service, "barhamtosh-api");
  assert.equal(body.runtime, "cloudflare-workers");
  assert.equal(body.environment, "preview");
  assert.equal(body.database, "not_configured");
});

test("Cloudflare Worker rejects non-GET methods", async () => {
  const response = await worker.fetch(
    new Request("https://barhamtosh-api-preview.workers.dev/health", { method: "POST" }),
    { APP_ENV: "preview" },
  );

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET");
  const body = await response.json() as Record<string, unknown>;
  assert.equal(body.error, "method_not_allowed");
});

test("Cloudflare Worker returns JSON 404 for routes not implemented yet", async () => {
  const response = await worker.fetch(
    new Request("https://barhamtosh-api-preview.workers.dev/api/users"),
    { APP_ENV: "preview" },
  );

  assert.equal(response.status, 404);
  const body = await response.json() as Record<string, unknown>;
  assert.equal(body.error, "not_found");
});

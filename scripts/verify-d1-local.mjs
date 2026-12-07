import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const config = path.join(root, "wrangler.d1.local.toml");
const persist = fs.mkdtempSync(path.join(os.tmpdir(), "barhamtosh-d1-local-"));
const database = "barhamtosh-local-schema-test";

function wrangler(args) {
  const result = spawnSync(
    "npx",
    ["--yes", "wrangler@4", "--config", config, ...args],
    { cwd: root, encoding: "utf8", env: { ...process.env, CI: "1" } },
  );
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  assert.equal(result.status, 0, `Wrangler command failed: wrangler ${args.join(" ")}`);
  return result.stdout.trim();
}

try {
  // No --remote flag is used. A fresh temporary persistence directory isolates this run.
  wrangler([
    "d1", "migrations", "apply", database,
    "--local", `--persist-to=${persist}`,
  ]);

  const output = wrangler([
    "d1", "execute", database,
    "--local", `--persist-to=${persist}`,
    "--json",
    "--command",
    "SELECT COUNT(*) AS table_count FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations'",
  ]);

  const payload = JSON.parse(output);
  const pending = [payload];
  let tableCount;
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== "object") continue;
    if (Array.isArray(value)) {
      pending.push(...value);
      continue;
    }
    if (Object.hasOwn(value, "table_count")) {
      tableCount = Number(value.table_count);
      break;
    }
    pending.push(...Object.values(value));
  }
  assert.equal(tableCount, 71, "Wrangler local D1 must contain exactly 71 application tables");
  console.log("D1 local schema verification passed: 71 application tables.");
} finally {
  fs.rmSync(persist, { recursive: true, force: true });
}

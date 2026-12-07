import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import Database from "better-sqlite3";

const migrationPath = "migrations/0001_initial.sql";
const migrationSql = fs.readFileSync(migrationPath, "utf8");

test("initial D1 migration creates the complete 71-table application schema", () => {
  const db = new Database(":memory:");
  try {
    db.pragma("foreign_keys = ON");
    assert.doesNotMatch(migrationSql, /^\s*PRAGMA\b/im, "D1 migration must not depend on runtime PRAGMA statements");
    db.exec(migrationSql);

    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).all() as Array<{ name: string }>;
    assert.equal(tables.length, 71, "all declared application tables must be present");

    const namesOfTables = new Set(tables.map((table) => table.name));
    const requiredColumns: Record<string, string[]> = {
      users: ["age", "gender", "phone_verified", "failed_login_attempts", "locked_until"],
      delivery_requests: [
        "pickup_lat", "pickup_lng", "dropoff_lat", "dropoff_lng", "distance_km",
        "estimated_minutes", "estimated_fee", "urgency", "payment_method",
        "payment_status", "delivery_otp_pin", "courier_lat", "courier_lng",
        "recipient_phone_masked", "source_module", "source_ref_id", "invoice_id",
        "rating_score", "started_at", "delivered_at"
      ],
      innovations: [
        "required_specialties_json", "prototype_notes", "funding_needs_details",
        "manufacturing_needs_details", "nda_required", "updated_at"
      ]
    };

    for (const [table, expected] of Object.entries(requiredColumns)) {
      const columns = db.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>;
      const names = new Set(columns.map((column) => column.name));
      for (const column of expected) assert.ok(names.has(column), `missing ${table}.${column}`);
    }

    for (const table of tables) {
      const references = db.prepare(`PRAGMA foreign_key_list("${table.name}")`).all() as Array<{ table: string }>;
      for (const reference of references) {
        assert.ok(namesOfTables.has(reference.table), `${table.name} references missing table ${reference.table}`);
      }
    }

    const foreignKeyErrors = db.prepare("PRAGMA foreign_key_check").all();
    assert.deepEqual(foreignKeyErrors, [], "schema must not contain invalid foreign-key declarations");
  } finally {
    db.close();
  }
});

test("migration table inventory matches server/db.ts exactly", () => {
  const sourceSql = fs.readFileSync("server/db.ts", "utf8");
  const sourceTables = [...sourceSql.matchAll(/CREATE TABLE IF NOT EXISTS\s+([A-Za-z_][A-Za-z0-9_]*)/gi)]
    .map((match) => match[1]);
  const declarations = [...migrationSql.matchAll(/CREATE TABLE IF NOT EXISTS\s+([A-Za-z_][A-Za-z0-9_]*)/gi)]
    .map((match) => match[1]);
  assert.equal(sourceTables.length, 71);
  assert.equal(declarations.length, 71);
  assert.equal(new Set(declarations).size, 71, "each application table must be declared exactly once");
  assert.deepEqual(declarations, sourceTables, "migration table order and names must match source schema");
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS users/i);
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS invoice_tax_records/i);
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS innovation_agreements/i);
});

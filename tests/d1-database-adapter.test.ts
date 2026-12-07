import assert from "node:assert/strict";
import test from "node:test";
import {
  D1DatabaseAdapter,
  type D1DatabaseLike,
  type D1PreparedStatement,
  type D1Result,
} from "../cloudflare/d1-database.ts";

function createMockDatabase() {
  const calls: Array<{ sql: string; params: unknown[]; method: string }> = [];
  const database: D1DatabaseLike = {
    prepare(sql: string): D1PreparedStatement {
      let params: unknown[] = [];
      const statement: D1PreparedStatement = {
        bind(...values: unknown[]) {
          params = values;
          return statement;
        },
        async first<T>() {
          calls.push({ sql, params, method: "first" });
          return { id: 7 } as T;
        },
        async all<T>() {
          calls.push({ sql, params, method: "all" });
          return { success: true, results: [{ id: 7 }] as T[] };
        },
        async run() {
          calls.push({ sql, params, method: "run" });
          return { success: true, meta: { changes: 1 } };
        },
      };
      return statement;
    },
    async batch(statements) {
      calls.push({
        sql: String(statements.length),
        params: [],
        method: "batch",
      });
      return statements.map(() => ({ success: true }));
    },
  };
  return { database, calls };
}

test("D1 adapter binds parameters and returns the first row", async () => {
  const { database, calls } = createMockDatabase();
  const adapter = new D1DatabaseAdapter(database);

  const row = await adapter.first<{ id: number }>(
    "SELECT id FROM users WHERE phone = ?",
    ["01000000000"],
  );

  assert.deepEqual(row, { id: 7 });
  assert.deepEqual(calls[0], {
    sql: "SELECT id FROM users WHERE phone = ?",
    params: ["01000000000"],
    method: "first",
  });
});

test("D1 adapter returns rows and checks unsuccessful results", async () => {
  const { database } = createMockDatabase();
  const adapter = new D1DatabaseAdapter(database);

  assert.deepEqual(await adapter.all("SELECT id FROM users"), [{ id: 7 }]);
  await assert.rejects(
    () => new D1DatabaseAdapter({
      prepare() {
        return {
          bind() { return this; },
          async first() { return null; },
          async all() { return { success: false, error: "read failed" }; },
          async run() { return { success: true }; },
        };
      },
      async batch() { return []; },
    }).all("SELECT 1"),
    /read failed/,
  );
});

test("D1 adapter runs parameterized writes and reports changes", async () => {
  const { database, calls } = createMockDatabase();
  const result = await new D1DatabaseAdapter(database).run(
    "UPDATE users SET name = ? WHERE id = ?",
    ["Citizen", 7],
  );

  assert.equal(result.meta?.changes, 1);
  assert.equal(calls[0].method, "run");
  assert.deepEqual(calls[0].params, ["Citizen", 7]);
});

test("D1 adapter batches statements in order and treats an empty batch as a no-op", async () => {
  const { database, calls } = createMockDatabase();
  const adapter = new D1DatabaseAdapter(database);

  assert.deepEqual(await adapter.batch([]), []);
  assert.equal(calls.length, 0);

  const results = await adapter.batch([
    { sql: "INSERT INTO users(name) VALUES (?)", params: ["A"] },
    { sql: "UPDATE users SET name = ? WHERE id = ?", params: ["B", 7] },
  ]);
  assert.equal(results.length, 2);
  assert.equal(calls[0].method, "batch");
  assert.equal(calls[0].sql, "2");
});

test("D1 adapter rejects unsuccessful writes and batches", async () => {
  const failingDatabase: D1DatabaseLike = {
    prepare() {
      return {
        bind() { return this; },
        async first() { return null; },
        async all() { return { success: true, results: [] }; },
        async run() { return { success: false, error: "write failed" }; },
      };
    },
    async batch() {
      return [{ success: false, error: "batch failed" }];
    },
  };
  const adapter = new D1DatabaseAdapter(failingDatabase);

  await assert.rejects(() => adapter.run("DELETE FROM users"), /write failed/);
  await assert.rejects(
    () => adapter.batch([{ sql: "DELETE FROM users" }]),
    /batch failed/,
  );
});

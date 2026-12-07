import fs from 'fs';
import os from 'os';
import path from 'path';

const tempDbPath = path.join(os.tmpdir(), `barhamtosh-schema-export-${Date.now()}.db`);
process.env.BARHAMTOSH_DB_PATH = tempDbPath;

async function main() {
  const { db, initSchema } = await import('../server/db.ts');
  initSchema();

  const rows = db
    .prepare(
      `SELECT type, name, sql
       FROM sqlite_master
       WHERE sql IS NOT NULL
         AND name NOT LIKE 'sqlite_%'
       ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, name ASC`
    )
    .all() as Array<{ type: string; name: string; sql: string }>;

  const header = [
    '-- ============================================================================',
    '-- BARHAMTOSH SUPER APP — COMPLETE DATABASE SCHEMA (SQLite + WAL)',
    `-- Generated at: ${new Date().toISOString()}`,
    `-- Total Objects: ${rows.length} tables and indexes`,
    '-- ============================================================================',
    '',
    'PRAGMA journal_mode = WAL;',
    'PRAGMA foreign_keys = ON;',
    '',
  ].join('\n');

  const body = rows.map((r) => `-- [${r.type.toUpperCase()}] ${r.name}\n${r.sql.trim()};`).join('\n\n');

  const docsDir = path.resolve(process.cwd(), 'docs');
  if (!fs.existsSync(docsDir)) {
    fs.mkdirSync(docsDir, { recursive: true });
  }
  const outFile = path.join(docsDir, 'database_schema.sql');
  fs.writeFileSync(outFile, `${header}${body}\n`, 'utf8');

  try {
    db.close();
  } catch {
    // ignore
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const f = `${tempDbPath}${suffix}`;
    if (fs.existsSync(f)) {
      try {
        fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
  }

  console.log(`Exported ${rows.length} schema objects to ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

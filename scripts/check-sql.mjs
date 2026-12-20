/**
 * Parses every migration and seed file against the real PostgreSQL grammar
 * (libpg-query / libpg_query WASM), including PL/pgSQL function bodies.
 *
 * This is a static check. It proves the SQL is syntactically valid and that
 * every PL/pgSQL block is well formed. It does NOT prove the schema is
 * semantically correct — a reference to a non-existent column parses fine.
 * Semantic checks live in tests/integration and need a live database.
 */
import fs from 'node:fs';
import path from 'node:path';

let pg;
try {
  pg = await import('libpg-query');
} catch {
  console.error(
    'libpg-query is not installed. Run:  npm install -D libpg-query\n' +
      'Skipping SQL check.',
  );
  process.exit(0);
}

await pg.loadModule();

const roots = ['database/migrations', 'database/seed'];
let failures = 0;
let statements = 0;

for (const root of roots) {
  if (!fs.existsSync(root)) continue;
  const files = fs.readdirSync(root).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    const full = path.join(root, file);
    const sql = fs.readFileSync(full, 'utf8');

    try {
      const parsed = await pg.parse(sql);
      const n = parsed.stmts?.length ?? 0;
      statements += n;
      await pg.parsePlPgSQL(sql);
      console.log(`  ok    ${full.padEnd(56)} ${String(n).padStart(3)} statements`);
    } catch (error) {
      failures++;
      const details = error.sqlDetails ?? {};
      console.error(`  FAIL  ${full}`);
      console.error(`        ${details.message ?? error.message}`);
      if (details.cursorPosition) {
        const line = sql.slice(0, details.cursorPosition).split('\n').length;
        console.error(`        near line ${line}`);
      }
    }
  }
}

console.log(
  failures === 0
    ? `\nSQL check passed — ${statements} statements parsed.`
    : `\nSQL check FAILED — ${failures} file(s) with errors.`,
);
process.exit(failures === 0 ? 0 : 1);

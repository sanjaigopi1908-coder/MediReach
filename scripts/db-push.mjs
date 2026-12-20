#!/usr/bin/env node
/**
 * Apply database/migrations (and optionally database/seed) to a PostgreSQL
 * database over a connection string. Built for hosted Supabase projects, where
 * there is no local Docker daemon and no psql client.
 *
 * WHAT IT GUARANTEES
 * ------------------
 *   * Files run in numeric order, one transaction per file. A file that fails
 *     is rolled back whole; it never leaves half a migration behind.
 *   * Applied files are recorded in public.schema_migrations, so re-running is
 *     safe and only pending files execute.
 *   * It names the exact file and SQL error when something fails, so the
 *     fallback (pasting that one file into the dashboard SQL editor) is easy.
 *
 * STORAGE POLICIES
 *   0010_storage.sql creates policies on storage.objects, which on hosted
 *   Supabase is owned by supabase_storage_admin rather than postgres. The
 *   runner attempts `set local role supabase_storage_admin` for that file and
 *   falls back to the session role if the membership is not granted.
 *
 * Usage:
 *   SUPABASE_DB_URL="postgresql://..." node scripts/db-push.mjs           # migrations
 *   SUPABASE_DB_URL="postgresql://..." node scripts/db-push.mjs --seed    # + seed data
 *   ... --dry-run     list what would run, connect but change nothing
 */

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const withSeed = process.argv.includes('--seed');
const dryRun = process.argv.includes('--dry-run');

const connectionString =
  process.env.SUPABASE_DB_URL ?? process.env.DATABASE_URL ?? '';

if (!connectionString) {
  console.error(`
Set SUPABASE_DB_URL to your database connection string.

  Supabase dashboard -> Connect -> Session pooler (IPv4-friendly), e.g.
  postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres

The connection string contains your database password. Pass it as an
environment variable; never commit it.
`);
  process.exit(1);
}

/** Files whose statements must run as the storage owner on hosted Supabase. */
const STORAGE_FILES = new Set(['0010_storage.sql']);

async function sqlFiles(dir) {
  const entries = await readdir(path.join(root, dir));
  return entries.filter((f) => f.endsWith('.sql')).sort();
}

function redact(url) {
  try {
    const u = new URL(url);
    if (u.password) u.password = '***';
    return u.toString();
  } catch {
    return '<unparseable connection string>';
  }
}

async function main() {
  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    application_name: 'medireach-db-push',
  });

  console.log(`\nMediReach -> ${redact(connectionString)}\n`);

  await client.connect();

  const { rows: whoami } = await client.query(
    'select current_user, current_database(), version()',
  );
  console.log(
    `  connected as ${whoami[0].current_user} to ${whoami[0].current_database}`,
  );
  console.log(`  ${whoami[0].version.split(' ').slice(0, 2).join(' ')}\n`);

  await client.query(`
    create table if not exists public.schema_migrations (
      filename   text primary key,
      applied_at timestamptz not null default now()
    )
  `);

  const { rows: done } = await client.query(
    'select filename from public.schema_migrations',
  );
  const applied = new Set(done.map((r) => r.filename));

  const plan = [];
  for (const file of await sqlFiles('database/migrations')) {
    plan.push({ file, dir: 'database/migrations', key: file });
  }
  if (withSeed) {
    for (const file of await sqlFiles('database/seed')) {
      // Seeds use ON CONFLICT throughout, so they are re-runnable by design
      // and are deliberately not recorded as applied.
      plan.push({ file, dir: 'database/seed', key: null });
    }
  }

  let ran = 0;
  let skipped = 0;

  for (const { file, dir, key } of plan) {
    const label = `${dir === 'database/seed' ? 'seed' : 'migration'}  ${file}`;

    if (key && applied.has(key)) {
      console.log(`  --    ${label}  (already applied)`);
      skipped++;
      continue;
    }

    if (dryRun) {
      console.log(`  would run  ${label}`);
      continue;
    }

    const sql = await readFile(path.join(root, dir, file), 'utf8');

    try {
      await client.query('begin');

      if (STORAGE_FILES.has(file)) {
        // A failed SET ROLE aborts the enclosing transaction, which would make
        // every later statement fail with "current transaction is aborted"
        // and hide the real cause. The savepoint keeps the attempt optional.
        //
        // On a stock hosted project this attempt fails and is not needed:
        // supabase_storage_admin memberships are superuser-only, but Supabase
        // grants `postgres` enough privilege on storage.objects to create
        // policies anyway, despite the table being owned elsewhere.
        await client.query('savepoint storage_role');
        try {
          await client.query('set local role supabase_storage_admin');
          await client.query('release savepoint storage_role');
          console.log('        (running as supabase_storage_admin)');
        } catch {
          await client.query('rollback to savepoint storage_role');
          console.log('        (storage admin role unavailable; using session role)');
        }
      }

      await client.query(sql);

      if (key) {
        await client.query(
          'insert into public.schema_migrations (filename) values ($1) on conflict do nothing',
          [key],
        );
      }

      await client.query('commit');
      console.log(`  ok    ${label}`);
      ran++;
    } catch (error) {
      await client.query('rollback').catch(() => {});
      console.error(`\n  FAILED  ${label}`);
      console.error(`          ${error.message}`);
      if (error.hint) console.error(`          hint: ${error.hint}`);
      if (error.position) console.error(`          at character ${error.position}`);
      console.error(`
  Nothing from this file was applied; earlier files are committed and
  recorded, so fixing the cause and re-running resumes from here.

  If this is ${[...STORAGE_FILES][0]} and the error mentions ownership of
  "objects", paste that one file into the dashboard SQL editor instead -- it
  runs there with the privileges this connection lacks -- then re-run with:
      node scripts/db-push.mjs${withSeed ? ' --seed' : ''}
`);
      await client.end();
      process.exit(1);
    }
  }

  await client.end();

  if (dryRun) {
    console.log('\nDry run: nothing was changed.\n');
    return;
  }

  console.log(
    `\nDone -- ${ran} file${ran === 1 ? '' : 's'} applied, ${skipped} already present.\n`,
  );

  if (!withSeed) {
    console.log('Reference data was not loaded. Re-run with --seed to add it.\n');
  }
}

main().catch(async (error) => {
  console.error(`\nFailed to connect or run: ${error.message}`);
  if (/ENOTFOUND|EAI_AGAIN/.test(error.message)) {
    console.error(
      '\nThe host could not be resolved. Check the connection string, and\n' +
        'prefer the Session pooler host if your network has no IPv6.\n',
    );
  }
  if (/password authentication failed/i.test(error.message)) {
    console.error(
      '\nWrong database password. Reset it under Project Settings ->\n' +
        'Database -> Database password, then rebuild the string.\n',
    );
  }
  console.error();
  process.exit(1);
});

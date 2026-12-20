#!/usr/bin/env node
/**
 * One-command setup against a hosted Supabase project.
 *
 * Writes .env.local, applies every migration and the reference data, then
 * creates the clearly-labelled demonstration accounts, so `npm run dev` comes
 * up with a populated application rather than empty lists.
 *
 * It needs four values from the Supabase dashboard:
 *
 *   SUPABASE_URL                Project Settings -> API -> Project URL
 *   SUPABASE_ANON_KEY           Project Settings -> API -> anon / publishable
 *   SUPABASE_SERVICE_ROLE_KEY   Project Settings -> API -> service_role
 *   SUPABASE_DB_URL             Connect -> Session pooler connection string
 *
 * Usage (PowerShell):
 *   $env:SUPABASE_URL="https://xxxx.supabase.co"
 *   $env:SUPABASE_ANON_KEY="..."
 *   $env:SUPABASE_SERVICE_ROLE_KEY="..."
 *   $env:SUPABASE_DB_URL="postgresql://..."
 *   npm run setup:hosted
 *
 * Nothing is written outside .env.local, which is gitignored. The service-role
 * key is never given a NEXT_PUBLIC_ prefix.
 */

import { spawn } from 'node:child_process';
import { writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const force = process.argv.includes('--force');

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.SUPABASE_DB_URL ?? process.env.DATABASE_URL;

const missing = [];
if (!url) missing.push('SUPABASE_URL');
if (!anonKey) missing.push('SUPABASE_ANON_KEY');
if (!serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
if (!dbUrl) missing.push('SUPABASE_DB_URL');

if (missing.length) {
  console.error(`
Missing: ${missing.join(', ')}

Get them from your Supabase project:
  Project Settings -> API      URL, anon key, service_role key
  Connect (top bar)            Session pooler connection string

Then set all four and re-run. See SETUP-HOSTED.md for the exact steps.
`);
  process.exit(1);
}

if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/.test(url.replace(/\/$/, ''))) {
  console.warn(`\n  ! ${url} is not the usual https://<ref>.supabase.co shape.`);
  console.warn('    Continuing, but check it is the Project URL and not the API docs URL.\n');
}

if (anonKey === serviceKey) {
  console.error(
    '\nThe anon key and the service-role key are identical. One of them was\n' +
      'pasted twice. They are different keys; the service-role key bypasses\n' +
      'row-level security entirely.\n',
  );
  process.exit(1);
}

function run(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, ...env },
    });
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${args.join(' ')} exited with ${code}`)),
    );
  });
}

const ENV_LOCAL = `# Written by scripts/setup-hosted.mjs. Not committed -- see .gitignore.
# The service-role key below bypasses row-level security. Server-side only.

NEXT_PUBLIC_SUPABASE_URL=${url.replace(/\/$/, '')}
NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonKey}
SUPABASE_SERVICE_ROLE_KEY=${serviceKey}

NEXT_PUBLIC_SITE_URL=http://localhost:3000

# Optional. Left blank deliberately: the application runs a clearly-labelled
# demo mode for each of these rather than pretending the integration exists.
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=
NEXT_PUBLIC_VIDEO_PROVIDER=demo
NEXT_PUBLIC_RAZORPAY_KEY_ID=
NEXT_PUBLIC_STUN_URLS=stun:stun.l.google.com:19302
`;

async function main() {
  const envPath = path.join(root, '.env.local');

  console.log('\n=== 1/3  Writing .env.local ===');
  let exists = true;
  try {
    await access(envPath);
  } catch {
    exists = false;
  }

  if (exists && !force) {
    console.log('  .env.local already exists -- left untouched. Use --force to overwrite.');
  } else {
    await writeFile(envPath, ENV_LOCAL, 'utf8');
    console.log(`  wrote ${envPath}`);
  }

  console.log('\n=== 2/3  Applying migrations and reference data ===');
  await run(process.execPath, ['scripts/db-push.mjs', '--seed'], {
    SUPABASE_DB_URL: dbUrl,
  });

  console.log('=== 3/3  Creating demonstration accounts ===');
  await run(process.execPath, ['scripts/seed-demo-accounts.mjs', '--confirm-remote'], {
    SUPABASE_URL: url,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
  });

  console.log(`
=============================================================================
Setup complete. Start the application:

    npm run dev        then open http://localhost:3000

ONE DASHBOARD SETTING STILL MATTERS
  Authentication -> Sign In / Providers -> Email: turn OFF "Confirm email"
  if you want to register new accounts through the UI without a mail round
  trip. The seeded accounts below are already confirmed and work either way.

TO RUN THE INTEGRATION SUITE (the part that was never executed):
    npm run test:integration
  with TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY and
  TEST_SUPABASE_SERVICE_ROLE_KEY set -- see SETUP-HOSTED.md.
=============================================================================
`);
}

main().catch((error) => {
  console.error(`\nSetup stopped: ${error.message}\n`);
  process.exit(1);
});

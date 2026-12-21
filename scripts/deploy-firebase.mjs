#!/usr/bin/env node
/**
 * Deploy MediReach to Cloud Run, then point Firebase Hosting at it.
 *
 * The result is the application served from https://<project-id>.web.app with
 * every server feature intact: middleware, the nine Server Action modules,
 * per-request Supabase auth, and PPR streaming.
 *
 * Why two steps: Firebase Hosting on its own serves static files only, and this
 * application cannot be statically exported. So the Next.js server runs as a
 * container on Cloud Run, and Hosting rewrites all traffic to it. Hosting keeps
 * owning the domain, the TLS certificate and the CDN.
 *
 * Usage (PowerShell, from the project root):
 *   npm run deploy
 *
 * Flags:
 *   --build-only    Push a new Cloud Run revision, leave Hosting alone.
 *   --host-only     Re-deploy Hosting config only, skip the container build.
 *   --dry-run       Print the commands that would run, execute nothing.
 *
 * Reads NEXT_PUBLIC_* from .env.local and passes them as Docker build args,
 * because `next build` inlines those into the browser bundle and they must be
 * present at BUILD time, not just at run time. Server-only secrets go the other
 * way: set on the Cloud Run service, never baked into the image.
 */

import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const dryRun = process.argv.includes('--dry-run');
const buildOnly = process.argv.includes('--build-only');
const hostOnly = process.argv.includes('--host-only');

/** Keep in step with the `run` block in firebase.json. */
const SERVICE_ID = 'medireach';
const REGION = 'asia-south1';

/** Inlined into the browser bundle at build time. None of these is a secret. */
const PUBLIC_VARS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SITE_URL',
  'NEXT_PUBLIC_GOOGLE_MAPS_API_KEY',
  'NEXT_PUBLIC_VIDEO_PROVIDER',
  'NEXT_PUBLIC_RAZORPAY_KEY_ID',
  'NEXT_PUBLIC_STUN_URLS',
];

/** Set on the Cloud Run service. These must never reach an image layer. */
const SECRET_VARS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'GOOGLE_MAPS_SERVER_API_KEY',
  'DAILY_API_KEY',
  'AGORA_APP_CERTIFICATE',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'TURN_URL',
  'TURN_USERNAME',
  'TURN_CREDENTIAL',
  'ADMIN_BOOTSTRAP_EMAILS',
];

const fail = (msg) => {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
};

/** Minimal .env parser: KEY=VALUE, '#' comments, optional surrounding quotes. */
async function readEnvLocal() {
  let text;
  try {
    text = await readFile(path.join(root, '.env.local'), 'utf8');
  } catch {
    fail('.env.local not found. Run `npm run setup:hosted` first.');
  }

  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }

  // A real environment variable wins over the file, so CI and one-off
  // overrides work without editing .env.local.
  for (const key of [...PUBLIC_VARS, ...SECRET_VARS]) {
    if (process.env[key] !== undefined && process.env[key] !== '') env[key] = process.env[key];
  }

  return env;
}

function run(cmd, args, { secrets = [] } = {}) {
  // Values that must not appear in the console transcript.
  const shown = args.map((a) => (secrets.some((s) => s && a.includes(s)) ? '<redacted>' : a));
  console.log(`\n  > ${cmd} ${shown.join(' ')}\n`);

  if (dryRun) return Promise.resolve();

  return new Promise((resolve) => {
    // shell: true so the Windows `gcloud.cmd` / `firebase.cmd` shims resolve.
    const child = spawn(cmd, args, { cwd: root, stdio: 'inherit', shell: true });
    child.on('error', () => fail(`${cmd} is not installed or not on PATH.`));
    child.on('exit', (code) => (code === 0 ? resolve() : fail(`${cmd} exited with code ${code}.`)));
  });
}

async function main() {
  const env = await readEnvLocal();

  for (const key of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']) {
    if (!env[key]) fail(`${key} is missing from .env.local.`);
  }

  const siteUrl = env.NEXT_PUBLIC_SITE_URL ?? '';
  if (!hostOnly && /localhost|127\.0\.0\.1/.test(siteUrl)) {
    fail(
      [
        `NEXT_PUBLIC_SITE_URL is still "${siteUrl}".`,
        '',
        'It is compiled into the bundle and used for auth redirects and e-mail',
        'links, so building with localhost sends every signed-in user back to a',
        'machine that is not the server. Set it to your Hosting URL first:',
        '',
        '  NEXT_PUBLIC_SITE_URL=https://<project-id>.web.app',
        '',
        'Then add that URL to Supabase -> Authentication -> URL Configuration.',
      ].join('\n'),
    );
  }

  if (!hostOnly) {
    // Hand the public values to the build through .env.production, which Next
    // loads on its own. Build args were the obvious alternative, but
    // `gcloud run deploy --source` has no documented path from
    // --set-build-env-vars to a Dockerfile ARG, so this route is the one that
    // is actually specified to work.
    //
    // .env.local beats .env.production in Next's precedence order, so writing
    // this does not change what `npm run dev` or a local build sees.
    const productionEnv = [
      '# Generated by scripts/deploy-firebase.mjs. Do not edit; do not commit.',
      '#',
      '# NEXT_PUBLIC_* only. Next inlines these into the browser bundle, so the',
      '# container build needs them present. Every value here is public by',
      '# definition. Secrets stay in .env.local and are set on Cloud Run.',
      ...PUBLIC_VARS.filter((k) => env[k] !== undefined).map((k) => `${k}=${env[k]}`),
      '',
    ].join('\n');

    console.log(`\n  Writing .env.production (${PUBLIC_VARS.filter((k) => env[k] !== undefined).length} public values)`);
    if (!dryRun) await writeFile(path.join(root, '.env.production'), productionEnv, 'utf8');

    const runtimeEnv = SECRET_VARS.filter((k) => env[k])
      .map((k) => `${k}=${env[k]}`)
      .join(',');

    const args = [
      'run', 'deploy', SERVICE_ID,
      '--source', '.',
      '--region', REGION,
      '--platform', 'managed',
      // Hosting rewrites reach the service unauthenticated; Hosting itself is
      // the public edge. Auth is the application's own, via Supabase.
      '--allow-unauthenticated',
      // Firebase Hosting rewrites require ingress "all" or they 403.
      '--ingress', 'all',
      '--port', '8080',
      '--memory', '1Gi',
      '--cpu', '1',
      // Hosting gives up at 60s, so a longer Run timeout cannot be observed.
      '--timeout', '60',
      '--concurrency', '80',
      '--min-instances', '0',
      '--max-instances', '10',
    ];
    if (runtimeEnv) args.push(`--set-env-vars=${runtimeEnv}`);

    const secretValues = SECRET_VARS.map((k) => env[k]).filter(Boolean);
    await run('gcloud', args, { secrets: secretValues });
  }

  if (!buildOnly) {
    await run('firebase', ['deploy', '--only', 'hosting']);
  }

  console.log(
    dryRun
      ? '\n  Dry run complete. Nothing was deployed.\n'
      : '\n  Done. Run `firebase hosting:sites:list` to confirm the live URL.\n',
  );
}

main().catch((error) => fail(error?.message ?? String(error)));

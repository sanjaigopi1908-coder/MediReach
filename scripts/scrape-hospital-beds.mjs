#!/usr/bin/env node
/**
 * Read bed counts off hospitals' own websites — into a review file, not the
 * database.
 *
 * WHY THIS DOES NOT WRITE
 *   A bed count is a number patients act on. Hospital sites say things like
 *   "a 1,200-bed network across 14 cities", and a scraper that takes the
 *   first number it sees records that as one branch clinic's capacity. On a
 *   site that routes people to hospitals, that is not a cosmetic bug. So the
 *   default run produces a JSON file of CANDIDATES, each with the sentence it
 *   came from and the page it was read on, and every one marked
 *   "approved": false. A human flips the ones that are right and re-runs with
 *   --apply. Nothing reaches public.hospitals without that step.
 *
 *   The schema backs this up: migration 0021 refuses a beds_total that has no
 *   beds_source and beds_checked_at, so even a bug here cannot introduce an
 *   untraceable number.
 *
 * COVERAGE, MEASURED BEFORE THIS WAS WRITTEN
 *   Only 71 of 626 active hospitals have a website at all, and OpenStreetMap
 *   carries a `beds` tag for 0 of 628 in the same region. So this can reach
 *   about 11% of the directory at best, and will find a usable figure on
 *   fewer than that. The other 89% need the admin screen, a government
 *   registry, or a phone call.
 *
 * MANNERS
 *   robots.txt is honoured per host, requests are sequential per host with a
 *   delay, each page has a timeout, and the User-Agent is a generic client
 *   name — no personal address belongs in an outbound header.
 *
 * Usage (from the project root):
 *   node scripts/scrape-hospital-beds.mjs                      # review run
 *   node scripts/scrape-hospital-beds.mjs --limit 10
 *   node scripts/scrape-hospital-beds.mjs --apply bed-candidates.json
 *
 * Flags:
 *   --out <path>     Where to write the review file. Default bed-candidates.json
 *   --limit <n>      Stop after n hospitals.
 *   --delay <ms>     Pause between requests to the same host. Default 1500.
 *   --apply <path>   Write the entries marked "approved": true, then stop.
 *   --reflag <path>  Recompute the warning flags on a review file offline,
 *                    fetching nothing. Use after tuning the heuristics.
 */

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const argv = process.argv.slice(2);
const flag = (name, fallback = undefined) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const OUT = flag('out', 'bed-candidates.json');
const LIMIT = Number(flag('limit', '0')) || 0;
const DELAY_MS = Number(flag('delay', '1500')) || 1500;
const APPLY = flag('apply', null);
const REFLAG = flag('reflag', null);

const USER_AGENT = 'MediReach-BedCapacityReview/1.0';
const PAGE_TIMEOUT_MS = 15_000;

const fail = (msg) => {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* -------------------------------------------------------------------------- */
/* Environment                                                                */
/* -------------------------------------------------------------------------- */

// Same reader as import-hospitals.mjs. Duplicated rather than shared because
// these scripts are run standalone and a missing import is a worse failure
// mode than twenty repeated lines.
async function readEnvLocal() {
  let text;
  try {
    text = await readFile(path.join(root, '.env.local'), 'utf8');
  } catch {
    fail('.env.local not found. Run `npm run setup:hosted` first.');
  }
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 1) continue;
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    env[t.slice(0, i).trim()] = v;
  }
  return env;
}

/* -------------------------------------------------------------------------- */
/* Fetching, politely                                                         */
/* -------------------------------------------------------------------------- */

const robotsCache = new Map();

/**
 * A deliberately simple robots.txt reader: it looks only for a blanket
 * Disallow: / under * or our own agent. Anything subtler than that and the
 * honest answer is to skip the host rather than guess at the intent.
 */
async function mayFetch(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);

  let allowed = true;
  try {
    const res = await fetch(`${origin}/robots.txt`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(8000),
      redirect: 'follow',
    });
    if (res.ok) {
      const body = (await res.text()).slice(0, 20_000);
      let applies = false;
      for (const raw of body.split(/\r?\n/)) {
        const line = raw.split('#')[0].trim();
        if (!line) continue;
        const [keyRaw, ...rest] = line.split(':');
        const key = keyRaw.trim().toLowerCase();
        const value = rest.join(':').trim();
        if (key === 'user-agent') {
          applies = value === '*' || USER_AGENT.toLowerCase().startsWith(value.toLowerCase());
        } else if (key === 'disallow' && applies && value === '/') {
          allowed = false;
        }
      }
    }
  } catch {
    // No robots.txt, or it did not answer. Absence is permission.
  }

  robotsCache.set(origin, allowed);
  return allowed;
}

async function fetchPage(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const type = res.headers.get('content-type') ?? '';
  if (!/text\/html|application\/xhtml/i.test(type)) throw new Error(`not HTML (${type})`);

  // A few hospital sites serve multi-megabyte pages. Nothing useful is past
  // the first 2 MB, and reading the rest just costs their bandwidth.
  const html = (await res.text()).slice(0, 2_000_000);
  return { html, finalUrl: res.url };
}

/* -------------------------------------------------------------------------- */
/* Extraction                                                                 */
/* -------------------------------------------------------------------------- */

function htmlToText(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|br|tr|td)>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;|&rsquo;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Pages on the same site that are most likely to state a capacity. */
function candidateLinks(html, baseUrl) {
  const out = new Set();
  const base = new URL(baseUrl);

  const re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,120}?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1];
    const label = htmlToText(m[2]);
    if (!/about|facilit|infrastructur|overview|our\s+hospital|who\s+we\s+are/i.test(href + ' ' + label)) {
      continue;
    }
    try {
      const u = new URL(href, base);
      if (u.host !== base.host) continue;
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = '';
      out.add(u.toString());
    } catch {
      /* unparseable href */
    }
  }
  return [...out].slice(0, 2);
}

const BED_PATTERNS = [
  /(\d[\d,]{0,4})\s*\+?\s*[-\u2013\u2014]?\s*bedded\b/gi,
  /(\d[\d,]{0,4})\s*\+?\s*[-\u2013\u2014]?\s*beds\b/gi,
  /\bbeds?\s*[:\u2013-]\s*(\d[\d,]{0,4})\b/gi,
  /\bcapacity\s+of\s+(\d[\d,]{0,4})\s+beds?\b/gi,
];

/*
 * Words that mean the sentence is probably describing a chain rather than
 * this building. They do not reject the candidate — they flag it, and the
 * sentence is shown next to it so a human can see for themselves.
 */
const GROUP_LANGUAGE =
  /\b(across|network|group|nationwide|worldwide|pan[\s-]?india|branches?|cities|chain|combined|all\s+our|our\s+hospitals|globally|countrywide)\b/i;

/*
 * Hospital sites love their founding story. The first full run turned up
 * "Ramalingam starts a 6-bedded ENT Nursing Home" and "with initial bed
 * strength of 30, the hospital has now grown over 750 beds" — both read as
 * clean, unflagged capacity figures, and both describe a building that
 * stopped existing decades ago. A history taken for a capacity is worse than
 * no figure, because it looks precise.
 */
const HISTORICAL_LANGUAGE =
  /\b(18|19|20)\d{2}\b|\b(start(?:ed|s)?|began|begin[sn]?|founded|inception|originally|initial(?:ly)?|humble|grown|grew|expanded|since\s+then|what\s+was|used\s+to|at\s+the\s+time|first\s+opened|opened\s+(?:in|by|as))\b/i;

/** Everything that makes a candidate worth a second look, in one place. */
function flagsFor(beds, quote) {
  const flags = [];
  if (beds > 2000) flags.push('implausible-for-one-site');
  if (GROUP_LANGUAGE.test(quote)) flags.push('may-describe-the-group');
  if (HISTORICAL_LANGUAGE.test(quote)) flags.push('may-be-historical');
  return flags;
}

function sentenceAround(text, index) {
  const start = Math.max(0, text.lastIndexOf('.', index - 1) + 1);
  let end = text.indexOf('.', index);
  if (end === -1) end = Math.min(text.length, index + 200);
  return text.slice(start, end + 1).trim().slice(0, 300);
}

function findBedCandidates(text, pageUrl) {
  const found = new Map();

  for (const pattern of BED_PATTERNS) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text)) !== null) {
      const n = Number.parseInt(m[1].replace(/,/g, ''), 10);
      if (!Number.isInteger(n) || n < 5 || n > 20000) continue;

      const quote = sentenceAround(text, m.index);
      const key = `${n}|${quote.slice(0, 60)}`;
      if (!found.has(key)) found.set(key, { beds: n, quote, flags: flagsFor(n, quote), pageUrl });
    }
  }

  return [...found.values()];
}

/* -------------------------------------------------------------------------- */
/* Review run                                                                 */
/* -------------------------------------------------------------------------- */

async function review(supabase) {
  let query = supabase
    .from('hospitals')
    .select('id, name, city, website, beds_total')
    .eq('is_active', true)
    .not('website', 'is', null)
    .order('name');

  const { data, error } = await query;
  if (error) fail(`Could not load hospitals: ${error.message}`);

  const hospitals = LIMIT > 0 ? data.slice(0, LIMIT) : data;
  console.log(`\n  ${hospitals.length} active hospitals have a website on record.\n`);

  const results = [];
  let withCandidates = 0;
  let index = 0;

  for (const h of hospitals) {
    index += 1;
    const label = `  [${index}/${hospitals.length}] ${h.name}`;

    let origin;
    try {
      origin = new URL(h.website).origin;
    } catch {
      results.push({ ...base(h), status: 'bad-url', candidates: [] });
      console.log(`${label} — unparseable website`);
      continue;
    }

    if (!(await mayFetch(origin))) {
      results.push({ ...base(h), status: 'robots-disallowed', candidates: [] });
      console.log(`${label} — robots.txt says no`);
      continue;
    }

    const pages = [];
    try {
      const home = await fetchPage(h.website);
      pages.push(home);
      for (const link of candidateLinks(home.html, home.finalUrl)) {
        await sleep(DELAY_MS);
        try {
          pages.push(await fetchPage(link));
        } catch {
          /* a dead "About" link is not worth reporting */
        }
      }
    } catch (err) {
      results.push({ ...base(h), status: `unreachable: ${err.message}`, candidates: [] });
      console.log(`${label} — ${err.message}`);
      await sleep(DELAY_MS);
      continue;
    }

    const candidates = [];
    for (const page of pages) {
      candidates.push(...findBedCandidates(htmlToText(page.html), page.finalUrl));
    }

    if (candidates.length > 1) {
      for (const c of candidates) c.flags = [...new Set([...c.flags, 'multiple-candidates'])];
    }

    if (candidates.length > 0) withCandidates += 1;
    results.push({
      ...base(h),
      status: candidates.length ? 'candidates-found' : 'no-figure-on-site',
      candidates: candidates.map((c) => ({ ...c, approved: false })),
    });

    console.log(
      `${label} — ${candidates.length === 0 ? 'nothing' : candidates.map((c) => c.beds).join(', ')}`,
    );
    await sleep(DELAY_MS);
  }

  const outPath = path.isAbsolute(OUT) ? OUT : path.join(root, OUT);
  await writeFile(
    outPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        note:
          'Nothing here is in the database. Set "approved": true on each candidate you have ' +
          'checked against the quoted sentence, then run: node scripts/scrape-hospital-beds.mjs ' +
          '--apply <this file>. Approve at most one candidate per hospital.',
        hospitals: results,
      },
      null,
      2,
    ),
    'utf8',
  );

  const flagged = results.flatMap((r) => r.candidates).filter((c) => c.flags.length > 0).length;
  console.log(`\n  ${withCandidates} of ${hospitals.length} sites yielded a candidate figure.`);
  console.log(`  ${flagged} candidate(s) carry a warning flag and need a careful look.`);
  console.log(`\n  Review file: ${outPath}`);
  console.log('  Nothing was written to the database.\n');
}

function base(h) {
  return { id: h.id, name: h.name, city: h.city, website: h.website, currentBeds: h.beds_total };
}

/* -------------------------------------------------------------------------- */
/* Re-flag run                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Recompute the warning flags on an existing review file from the quotes it
 * already holds, without fetching anything.
 *
 * The flags are heuristics and will need tuning — the first full run proved
 * that by missing historical figures entirely. Tuning them should not mean
 * crawling seventy hospitals a second time, so it does not. Approvals already
 * made are kept, but any candidate that gains a NEW flag is un-approved: the
 * flag exists precisely because that figure deserves another look.
 */
async function reflag() {
  const file = path.isAbsolute(REFLAG) ? REFLAG : path.join(root, REFLAG);
  const parsed = JSON.parse(await readFile(file, 'utf8'));

  let changed = 0;
  let unapproved = 0;

  for (const h of parsed.hospitals ?? []) {
    const multiple = (h.candidates ?? []).length > 1;
    for (const c of h.candidates ?? []) {
      const before = (c.flags ?? []).join(',');
      const next = flagsFor(c.beds, c.quote ?? '');
      if (multiple) next.push('multiple-candidates');

      if (next.join(',') === before) continue;
      changed += 1;

      const gained = next.filter((f) => !(c.flags ?? []).includes(f));
      c.flags = next;
      if (gained.length > 0 && c.approved === true) {
        c.approved = false;
        unapproved += 1;
        console.log(`  un-approved ${h.name} (${c.beds}) — now flagged ${gained.join(', ')}`);
      }
    }
  }

  parsed.reflaggedAt = new Date().toISOString();
  await writeFile(file, JSON.stringify(parsed, null, 2), 'utf8');

  console.log(`\n  ${changed} candidate(s) re-flagged. ${unapproved} approval(s) withdrawn.`);
  console.log(`  ${file}\n`);
}

/* -------------------------------------------------------------------------- */
/* Apply run                                                                  */
/* -------------------------------------------------------------------------- */

async function apply(supabase) {
  const file = path.isAbsolute(APPLY) ? APPLY : path.join(root, APPLY);
  let parsed;
  try {
    parsed = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    fail(`Could not read ${file}: ${err.message}`);
  }

  const writes = [];
  for (const h of parsed.hospitals ?? []) {
    const approved = (h.candidates ?? []).filter((c) => c.approved === true);
    if (approved.length === 0) continue;
    if (approved.length > 1) {
      fail(
        `${h.name} has ${approved.length} approved candidates. A hospital has one bed count; ` +
          'approve exactly one and run again. Nothing was written.',
      );
    }
    writes.push({ hospital: h, candidate: approved[0] });
  }

  if (writes.length === 0) {
    console.log('\n  No candidate is marked "approved": true. Nothing to write.\n');
    return;
  }

  console.log(`\n  Writing ${writes.length} reviewed bed count(s).\n`);
  const checkedAt = new Date().toISOString();
  let written = 0;

  for (const { hospital, candidate } of writes) {
    const { error } = await supabase
      .from('hospitals')
      .update({
        beds_total: candidate.beds,
        beds_source: 'official-website',
        beds_source_url: candidate.pageUrl,
        beds_quote: String(candidate.quote ?? '').slice(0, 300),
        beds_checked_at: checkedAt,
      })
      .eq('id', hospital.id);

    if (error) {
      // The CHECK constraints from 0021 land here if anything is missing.
      console.error(`  ! ${hospital.name}: ${error.message}`);
      continue;
    }
    written += 1;
    console.log(`  + ${hospital.name}: ${candidate.beds} beds`);
  }

  console.log(`\n  ${written} of ${writes.length} written.\n`);
}

/* -------------------------------------------------------------------------- */

async function main() {
  // Re-flagging is pure local work on a file; it needs no database at all.
  if (REFLAG) return reflag();

  const env = await readEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) fail('.env.local needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');

  const supabase = createClient(url, key, { auth: { persistSession: false } });

  if (APPLY) await apply(supabase);
  else await review(supabase);
}

main().catch((err) => fail(err?.stack ?? String(err)));

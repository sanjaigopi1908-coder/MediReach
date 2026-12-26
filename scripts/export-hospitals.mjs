#!/usr/bin/env node
/**
 * Export every hospital row from public.hospitals to files on disk.
 *
 * WHY A SCRIPT AND NOT THE DASHBOARD'S "DOWNLOAD CSV"
 *   The dashboard's export caps at the rows the table editor has fetched and
 *   writes Postgres array literals ({A,B}) that spreadsheets show as braces.
 *   This paginates the whole table, flattens `facilities` to a readable list,
 *   and writes GeoJSON as well so the same export opens directly in QGIS,
 *   geojson.io or a Leaflet layer without a conversion step.
 *
 * WHY THE SERVICE-ROLE KEY
 *   Row-level security hides inactive and demo rows from the anon key. An
 *   export that silently omits the rows an admin withdrew is worse than no
 *   export, so this reads with the service role and labels every row's
 *   is_active / is_demo_record instead of filtering them away.
 *
 * LICENCE
 *   Most rows came from OpenStreetMap and carry source='osm'. OSM data is
 *   ODbL: redistributing it requires crediting © OpenStreetMap contributors.
 *   The script writes that notice beside the data so a file that travels on
 *   its own still carries its terms.
 *
 * Usage (from the project root):
 *   npm run export:hospitals
 *   node scripts/export-hospitals.mjs --format csv --city Chennai
 *   node scripts/export-hospitals.mjs --active-only --out ./somewhere
 *
 * Flags:
 *   --out <dir>      Output directory. Default: ./exports
 *   --format <fmt>   csv | json | geojson | all. Default: all
 *   --city <name>    Only this city (exact, case-insensitive).
 *   --state <name>   Only this state (exact, case-insensitive).
 *   --emergency      Only rows with a VERIFIED emergency department.
 *   --active-only    Omit rows withdrawn from search (is_active = false).
 *   --no-demo        Omit seeded demonstration rows.
 *   --stdout         Write JSON to stdout instead of to files.
 */

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const argv = process.argv.slice(2);
const flag = (name, fallback = undefined) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};
const has = (name) => argv.includes(`--${name}`);

const fail = (msg) => {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
};

const OUT_DIR = path.resolve(root, flag('out', 'exports'));
const FORMAT = String(flag('format', 'all')).toLowerCase();
const CITY = flag('city', null);
const STATE = flag('state', null);
const EMERGENCY_ONLY = has('emergency');
const ACTIVE_ONLY = has('active-only');
const NO_DEMO = has('no-demo');
const TO_STDOUT = has('stdout');

if (!['csv', 'json', 'geojson', 'all'].includes(FORMAT)) {
  fail(`--format must be csv, json, geojson or all (got "${FORMAT}").`);
}

/* -------------------------------------------------------------------------- */
/* Environment                                                                */
/* -------------------------------------------------------------------------- */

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
/* Columns                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Listed explicitly rather than `select=*` so a column added to the table
 * later cannot quietly change the CSV's shape for whoever is parsing it.
 */
const COLUMNS = [
  'id',
  'name',
  'type',
  'address_line',
  'city',
  'state',
  'pincode',
  'phone',
  'website',
  'latitude',
  'longitude',
  'has_emergency',
  'emergency_verified',
  'emergency_verified_source',
  'emergency_verified_at',
  'operating_hours',
  'facilities',
  'beds_total',
  'beds_source',
  'beds_source_url',
  'beds_quote',
  'beds_checked_at',
  'rating_average',
  'source',
  'source_ref',
  'is_demo_record',
  'is_active',
  'created_at',
  'updated_at',
];

/* -------------------------------------------------------------------------- */
/* Derived columns                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Computed here rather than stored. They are the difference between a list of
 * names and a file you can act on: 2,291 of 2,413 rows have no website, and
 * `google_maps_url` is the one link that exists for EVERY row and leads to the
 * hospital's own phone number, opening hours and site.
 *
 * Mirrors googleMapsPlaceUrl in src/lib/hospital-links.ts. Duplicated rather
 * than imported because this script is plain Node with no bundler and that
 * module is TypeScript behind the @/ alias. If one changes, change both.
 */
const DERIVED = ['google_maps_url', 'directions_url'];

function derive(row, column) {
  if (column === 'google_maps_url') {
    const query = [row.name, row.address_line, row.city, row.state]
      .map((part) => (typeof part === 'string' ? part.trim() : ''))
      // 'Address not recorded' is a sentinel the importer writes, not an
      // address; sending it to Google is how a search returns nothing.
      .filter((part) => part && part !== 'Address not recorded')
      .filter((part, i, all) => all.indexOf(part) === i)
      .join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  if (column === 'directions_url') {
    return `https://www.google.com/maps/dir/?api=1&destination=${row.latitude},${row.longitude}`;
  }

  return '';
}

/** Every column the output carries: stored, then derived. */
const OUTPUT_COLUMNS = [...COLUMNS, ...DERIVED];

const withDerived = (row) => ({
  ...row,
  google_maps_url: derive(row, 'google_maps_url'),
  directions_url: derive(row, 'directions_url'),
});

/* -------------------------------------------------------------------------- */
/* CSV                                                                         */
/* -------------------------------------------------------------------------- */

/**
 * RFC 4180 quoting. Every field is quoted, which costs a few bytes and
 * removes the whole class of bugs where a hospital named "St. Mary's, Anna
 * Nagar" splits into two columns.
 *
 * The leading-character guard defuses formula injection: a cell beginning
 * =, +, - or @ is executed by Excel and Google Sheets when the file is
 * opened, and these names come from a public wiki anyone can edit.
 *
 * UNGUARDED exempts the columns the database constrains too tightly for free
 * text to reach. `phone` is the one that matters: hospitals_phone_format
 * pins it to ^\+?[0-9 ()-]{8,20}$, so a +91 number cannot be a formula, and
 * prefixing it with an apostrophe corrupts it in every reader that shows the
 * apostrophe literally.
 */
const UNGUARDED = new Set([
  'phone',
  'google_maps_url',
  'directions_url',
  'latitude',
  'longitude',
  'beds_total',
  'rating_average',
  'has_emergency',
  'emergency_verified',
  'is_demo_record',
  'is_active',
]);

function csvCell(value, column = null) {
  let s;
  if (value === null || value === undefined) s = '';
  else if (Array.isArray(value)) s = value.join('; ');
  else if (typeof value === 'boolean') s = value ? 'true' : 'false';
  else s = String(value);

  if (!UNGUARDED.has(column) && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function toCsv(rows) {
  const lines = [OUTPUT_COLUMNS.map((c) => csvCell(c, null)).join(',')];
  for (const row of rows) {
    const full = withDerived(row);
    lines.push(OUTPUT_COLUMNS.map((c) => csvCell(full[c], c)).join(','));
  }
  // CRLF and a UTF-8 BOM: Excel on Windows reads a BOM-less UTF-8 CSV as
  // the ANSI code page and mangles every non-Latin character in it.
  return `\ufeff${lines.join('\r\n')}\r\n`;
}

/* -------------------------------------------------------------------------- */
/* GeoJSON                                                                     */
/* -------------------------------------------------------------------------- */

function toGeoJson(rows) {
  return {
    type: 'FeatureCollection',
    // Stated explicitly: some older readers still default to EPSG:3857.
    crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
    attribution: '© OpenStreetMap contributors, ODbL — rows where source = "osm"',
    features: rows.map((row) => {
      const full = withDerived(row);
      const properties = {};
      for (const c of OUTPUT_COLUMNS) {
        if (c === 'latitude' || c === 'longitude') continue;
        properties[c] = full[c];
      }
      return {
        type: 'Feature',
        // GeoJSON is [longitude, latitude]. Reversing these is the single
        // most common way a map export lands in the sea off West Africa.
        geometry: { type: 'Point', coordinates: [row.longitude, row.latitude] },
        properties,
      };
    }),
  };
}

/* -------------------------------------------------------------------------- */
/* Fetch                                                                       */
/* -------------------------------------------------------------------------- */

const PAGE = 1000; // PostgREST's own ceiling; asking for more returns 1000.

async function fetchAll(supabase) {
  const rows = [];

  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from('hospitals')
      .select(COLUMNS.join(','))
      // Ordered by id last so the page boundary is deterministic: two rows
      // with the same city and name would otherwise be free to swap between
      // requests and one of them could be fetched twice, or never.
      .order('state', { ascending: true })
      .order('city', { ascending: true })
      .order('name', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);

    if (CITY) query = query.ilike('city', CITY);
    if (STATE) query = query.ilike('state', STATE);
    if (EMERGENCY_ONLY) query = query.eq('emergency_verified', true);
    if (ACTIVE_ONLY) query = query.eq('is_active', true);
    if (NO_DEMO) query = query.eq('is_demo_record', false);

    const { data, error } = await query;
    if (error) fail(`Export failed at row ${from}: ${error.message}`);

    rows.push(...data);
    if (!TO_STDOUT) process.stderr.write(`\r  fetched ${rows.length} rows…`);
    if (data.length < PAGE) break;
  }

  if (!TO_STDOUT) process.stderr.write('\r');
  return rows;
}

/* -------------------------------------------------------------------------- */
/* Main                                                                        */
/* -------------------------------------------------------------------------- */

const ATTRIBUTION = `MediReach — hospital export
=============================

Rows whose \`source\` column is "osm" were imported from OpenStreetMap and are
licensed under the Open Database License (ODbL 1.0). You may copy, adapt and
use them commercially, including in a product, provided you:

  * credit "© OpenStreetMap contributors" wherever the data is shown, and
  * release any adapted *database* you publish under the ODbL as well.

  https://www.openstreetmap.org/copyright
  https://opendatacommons.org/licenses/odbl/1-0/

Columns worth reading before you trust a row
--------------------------------------------
  has_emergency        The hospital's (or OSM's) claim of an emergency dept.
  emergency_verified   Whether a human confirmed it against a citable source.
                       ONLY this column should be used to route a patient in
                       crisis. has_emergency alone is an unverified assertion.
  beds_total           Bed count, with beds_source / beds_source_url / the
                       quote it was read from. NULL where never checked.
  is_active            false = withdrawn from public search, kept for history.
  is_demo_record       true  = fictional seed data, not a real provider.
  rating_average       Derived from reviews in this app only.
`;

async function main() {
  const env = await readEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    fail('.env.local is missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const rows = await fetchAll(supabase);

  if (rows.length === 0) fail('No rows matched. Check --city / --state spelling.');

  if (TO_STDOUT) {
    process.stdout.write(JSON.stringify(rows.map(withDerived), null, 2));
    return;
  }

  await mkdir(OUT_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `hospitals-${stamp}`;
  const written = [];

  const write = async (name, body) => {
    const file = path.join(OUT_DIR, name);
    await writeFile(file, body, 'utf8');
    written.push(file);
  };

  if (FORMAT === 'csv' || FORMAT === 'all') await write(`${base}.csv`, toCsv(rows));
  if (FORMAT === 'json' || FORMAT === 'all') {
    await write(`${base}.json`, `${JSON.stringify(rows.map(withDerived), null, 2)}\n`);
  }
  if (FORMAT === 'geojson' || FORMAT === 'all') {
    await write(`${base}.geojson`, `${JSON.stringify(toGeoJson(rows), null, 2)}\n`);
  }
  await write('ATTRIBUTION.txt', ATTRIBUTION);

  /* ----------------------------------------------------------------------- */
  /* Summary — what is actually in the file, so gaps are visible at a glance. */
  /* ----------------------------------------------------------------------- */

  const count = (predicate) => rows.filter(predicate).length;
  const cities = new Set(rows.map((r) => r.city)).size;
  const states = new Set(rows.map((r) => r.state)).size;

  console.log(`
  Exported ${rows.length} hospitals  (${cities} cities, ${states} states)

    verified emergency   ${count((r) => r.emergency_verified)}
    claims emergency     ${count((r) => r.has_emergency)}
    bed count on record  ${count((r) => r.beds_total !== null)}
    phone number         ${count((r) => r.phone)}
    website              ${count((r) => r.website)}
    facility tags        ${count((r) => (r.facilities ?? []).length > 0)}
    withdrawn (inactive) ${count((r) => !r.is_active)}
    demo records         ${count((r) => r.is_demo_record)}

  Every row also carries google_maps_url and directions_url, derived from its
  name and position — the only two links that exist for all ${rows.length}.
`);
  for (const file of written) console.log(`    ${path.relative(root, file)}`);
  console.log();
}

main().catch((error) => fail(error?.message ?? String(error)));

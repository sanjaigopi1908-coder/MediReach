#!/usr/bin/env node
/**
 * Import real hospitals from OpenStreetMap into public.hospitals.
 *
 * WHY OPENSTREETMAP AND NOT GOOGLE PLACES
 *   Google's Maps Platform terms let you cache latitude and longitude for 30
 *   days and nothing else: names, addresses and ratings carry no caching
 *   exception and must be fetched fresh on each use. A hospital directory
 *   stored in our own database is exactly what that forbids. OpenStreetMap is
 *   ODbL, which permits commercial use and storage provided the data is
 *   credited — so the import is lawful and the interface carries the credit.
 *
 * WHAT IT WILL NOT DO
 *   It never sets emergency_verified. OSM has an `emergency=yes` tag, but that
 *   is a volunteer's assertion and this project's rule is that an unconfirmed
 *   emergency department must not reach a patient in crisis as a badge. Every
 *   imported row lands unverified and is promoted by a human who phoned the
 *   hospital, via the admin screen.
 *
 * Usage (PowerShell, from the project root):
 *   node scripts/import-hospitals.mjs --area Chennai --dry-run
 *   node scripts/import-hospitals.mjs --area Chennai
 *
 * Flags:
 *   --area <name>   Administrative area to import. Default: Chennai.
 *   --state <name>  State written to each row. Default: Tamil Nadu.
 *   --limit <n>     Stop after n hospitals. Useful for a first look.
 *   --dry-run       Print what would change; write nothing.
 *   --include-weak  Keep records the quality filter would reject.
 *   --around a,b    Import everything within --km of this lat,lng instead
 *                   of a named area. Administrative boundaries stop at the
 *                   city limit; "near me" does not.
 *   --km <n>        Radius for --around. Default 25.
 *   --clinics       Also import clinics, surgeries, physiotherapists and
 *                   dentists, not hospitals alone.
 *
 * Re-running is safe: rows are matched on source_ref and updated in place.
 */

import { readFile } from 'node:fs/promises';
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

const AREA = flag('area', 'Chennai');
const STATE = flag('state', 'Tamil Nadu');
const LIMIT = Number(flag('limit', '0')) || 0;
const DRY_RUN = has('dry-run');
const INCLUDE_WEAK = has('include-weak');
const CLINICS = has('clinics');

/*
 * --around <lat>,<lng> --km <n>: import a circle instead of a named area.
 * Boundaries stop at the city limit; patients do not.
 */
const AROUND = (() => {
  const raw = flag('around', null);
  if (!raw) return null;
  const [lat, lng] = raw.split(',').map((n) => Number(n.trim()));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    fail('--around needs <lat>,<lng>, for example --around 13.0827,80.2707');
  }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) fail('--around coordinates are out of range.');
  const km = Number(flag('km', '25'));
  if (!Number.isFinite(km) || km <= 0 || km > 200) fail('--km must be between 1 and 200.');
  return { lat, lng, km };
})();

/*
 * Mirrors, tried in order. The main instance answers 502 under load for a
 * city-sized query often enough that a single endpoint is not dependable,
 * and an import that dies halfway through a recruitment demo is worse than
 * a slightly slower one.
 */
const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const fail = (msg) => {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
};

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
/* Fetch                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Both tagging schemes are queried. OSM has an older `amenity=hospital` and a
 * newer `healthcare=hospital`, and real data uses a mixture of the two, so
 * asking for only one silently loses a large share of the facilities.
 */
/**
 * Where to look: a named administrative area, or a radius around a point.
 *
 * AROUND exists because administrative boundaries are the wrong shape for
 * "near me". Importing area="Chennai" fills a box about 34 km by 17 km and
 * stops dead at the city limit, so someone in Tambaram or Avadi gets told
 * the nearest hospital is 16 km away while several sit a few streets from
 * them, unimported. A patient does not live inside a boundary relation.
 *
 * It also sidesteps a brittleness in the area form: it matches `name:en`
 * exactly, so a district whose OSM name differs by a word returns nothing
 * at all rather than an error.
 */
function aroundClause(around) {
  return `(around:${Math.round(around.km * 1000)},${around.lat},${around.lng})`;
}

function overpassQuery(area, includeClinics, around) {
  /*
   * `nwr` is node+way+relation in one clause, which is what the six lines
   * here used to spell out.
   *
   * CLINICS, and why they were missing
   *   Someone searching for "physiotherapy" wants a physiotherapist, and a
   *   physiotherapist is not an amenity=hospital. Importing only hospitals
   *   left 412 named clinics and doctors' surgeries in Chennai — 12 of them
   *   physiotherapy practices — invisible to every search on the site.
   *   amenity=doctors is OSM's tag for a surgery or small practice, and
   *   healthcare=physiotherapist is its own thing again.
   */
  // One scope expression, used by every clause below.
  const within = around ? aroundClause(around) : '(area.a)';

  const kinds = ['amenity"="hospital', 'healthcare"="hospital'];
  if (includeClinics) {
    kinds.push(
      'amenity"="clinic',
      'healthcare"="clinic',
      'amenity"="doctors',
      'healthcare"="doctor',
      'amenity"="dentist',

      /*
       * These were being classified but never fetched.
       *
       * classify() and facilitiesOf() both knew what to do with
       * healthcare=psychotherapist, optometrist, midwife and alternative —
       * and the query never asked for any of them, so the branches were
       * dead and those practices could not appear however hard anyone
       * searched. Physiotherapist and dentist were asked for; the rest of
       * the same family were not.
       */
      'healthcare"="physiotherapist',
      'healthcare"="dentist',
      'healthcare"="psychotherapist',
      'healthcare"="optometrist',
      'healthcare"="midwife',
      'healthcare"="alternative',

      /*
       * The other things a patient would call a hospital or a medical
       * place. health centres and nursing homes especially: in suburban
       * Tamil Nadu those ARE the local hospital.
       */
      'healthcare"="centre',
      'healthcare"="nursing_home',
      'amenity"="nursing_home',
      'healthcare"="rehabilitation',
      'healthcare"="birthing_centre',
      'healthcare"="laboratory',
      'healthcare"="sample_collection',
      'healthcare"="blood_donation',
      'healthcare"="yes',
    );
  }
  const clauses = kinds.map((k) => `  nwr["${k}"]${within};`).join('\n');

  const areaLine = around
    ? ''
    : `area["name:en"="${area}"]["boundary"="administrative"]->.a;\n`;

  return `
[out:json][timeout:180];
${areaLine}(
${clauses}
);
out center tags;`.trim();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchFromOverpass(area) {
  const body = new URLSearchParams({ data: overpassQuery(area, CLINICS, AROUND) });
  const problems = [];

  for (const endpoint of OVERPASS_MIRRORS) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            // Overpass answers 406 without one. A generic client name,
            // deliberately: no personal address belongs in an outbound header.
            'User-Agent': 'MediReach-HospitalImport/1.0',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        });

        if (response.ok) {
          const payload = await response.json();
          const host = new URL(endpoint).host;
          console.log(`  Source: ${host}`);
          return Array.isArray(payload.elements) ? payload.elements : [];
        }

        problems.push(`${new URL(endpoint).host} -> HTTP ${response.status}`);
        // 429 and 504 mean "busy", so back off before trying again.
        if (attempt === 1) await sleep(4000);
      } catch (error) {
        problems.push(`${new URL(endpoint).host} -> ${error?.message ?? 'network error'}`);
        if (attempt === 1) await sleep(4000);
      }
    }
  }

  fail(`Every Overpass mirror failed:\n    ${problems.join('\n    ')}\n\n  These are free community servers. Wait a few minutes and retry.`);
}

/* -------------------------------------------------------------------------- */
/* Quality filter                                                             */
/* -------------------------------------------------------------------------- */

/**
 * OSM tags things as hospitals that are not hospitals.
 *
 * The Chennai extract carries neighbourhood names — "Kasimedu", "Kalaignar
 * Karunanidhi Nagar" — tagged amenity=hospital. Publishing those as
 * healthcare facilities would be worse than publishing nothing.
 *
 * NOTHING IS DISCARDED
 *   A first attempt at this dropped the doubtful ones, and it threw out
 *   Sankara Nethralaya — one of the best-known eye hospitals in the country —
 *   along with a Tamil-script name and several real research foundations. Any
 *   name-based rule will keep making that mistake, because a hospital is not
 *   obliged to have "hospital" in its name.
 *
 *   So classification decides VISIBILITY, not inclusion. Everything is
 *   imported. Confident records go live; uncertain ones arrive with
 *   is_active = false, which hides them from the locator and leaves them in
 *   the admin screen for a human to approve with the existing activate
 *   control. A missed hospital is then a click away rather than lost, and a
 *   residential street never reaches a patient.
 */

/**
 * Facility words across the scripts and naming traditions actually present in
 * Tamil Nadu — English, Tamil, and the Sanskrit-derived forms ("nethralaya"
 * for an eye hospital, "vaidya sala" for an ayurvedic one) that an
 * English-only list silently drops.
 */
const FACILITY_WORDS = new RegExp(
  [
    // Long, distinctive stems: safe to match anywhere in the name.
    'hospit', 'hospiyal', 'clini', 'medic', 'health', 'nursing', 'maternity',
    'centre', 'center', 'institute', 'foundation', 'dispensary', 'surgic',
    'ortho', 'dental', 'nethral', 'cancer', 'cardiac', 'neuro', 'urolog',
    'ayurved', 'siddha', 'homoeo', 'homeo', 'vaidya', 'speciality',
    'specialty', 'polyclinic', 'diagnost', 'infirmary', 'sanator',
    'memorial', 'mission', 'trust',
    /*
     * Short tokens, anchored on BOTH sides. Without the leading boundary
     * these collide inside ordinary words, and the collisions are not
     * hypothetical: 'unani' matched "Kar(unani)dhi" and published a
     * residential neighbourhood as a hospital, while 'ent\\b' matched the tail
     * of "differ(ent)".
     */
    '\\bunani\\b', '\\bent\\b', '\\bcure\\b', '\\bcare\\b', '\\bscan\\b',
    '\\beye\\b', '\\bskin\\b', '\\bchild\\b', '\\bphc\\b', '\\bchc\\b',
    '\\besi\\b', '\\blab\\b', '\\baid post\\b',
    // Tamil: hospital, medical, clinic.
    'மருத்துவமனை', 'மருத்துவ', 'கிளினிக்', 'ஆஸ்பத்திரி',
  ].join('|'),
  'i',
);

/** Names that are places, not facilities. Checked before the facility words. */
const PLACE_WORDS = /\b(nagar|colony|street|road|layout|extension|puram|pettai|medu|kuppam|village|taluk|ward)\b/i;

/**
 * 'confident' goes live; 'uncertain' is imported hidden for review.
 */
function classify(tags) {
  const name = (tags.name ?? '').trim();
  if (name.length < 3) return 'uncertain';

  /*
   * An explicit healthcare tag is the record SAYING what it is, which beats
   * inferring it from the name. This filter exists to catch neighbourhood
   * polygons mis-tagged amenity=hospital — and nobody tags a neighbourhood
   * healthcare=physiotherapist.
   *
   * Without this, the name test decides, and "Sahar's Rehab" and "Elite
   * Physiotherapy" carry no facility word, so both needed two corroborating
   * tags they do not have and were dropped. Of Chennai's 12 physiotherapy
   * practices only 15 of 412 clinics have a phone at all, so demanding
   * corroboration would throw away most of the clinic data.
   */
  const healthcareTag = (tags.healthcare ?? '').toLowerCase();
  const amenityTag = (tags.amenity ?? '').toLowerCase();

  /*
   * A SPECIFIC practice type is strong evidence on its own. Nobody labels a
   * neighbourhood healthcare=physiotherapist; the tag takes deliberate
   * effort and names a trade.
   */
  const specificPractice = [
    'physiotherapist', 'dentist', 'psychotherapist', 'optometrist', 'midwife', 'alternative',
    'nursing_home', 'rehabilitation', 'birthing_centre', 'laboratory', 'sample_collection',
    'blood_donation',
  ].includes(healthcareTag) || ['dentist', 'nursing_home'].includes(amenityTag);

  /*
   * A GENERIC one is not. amenity=clinic and healthcare=hospital are exactly
   * what a hurried mapper drops on a locality: Chennai has such nodes named
   * "Koyambedu" and "Kasimedu", both neighbourhoods, and PLACE_WORDS cannot
   * catch them because \bmedu\b does not match inside "Koyambedu". A first
   * pass treated these as proof and put both live. So a generic tag is worth
   * one corroborating point, no more, and still needs a second signal below.
   */
  const genericPractice =
    ['clinic', 'doctor', 'hospital', 'centre', 'yes'].includes(healthcareTag) ||
    ['clinic', 'doctors'].includes(amenityTag);

  const declared = specificPractice;

  /*
   * ORDER MATTERS. The place-name veto is decided on the NAME ALONE, before
   * `declared` is allowed to vouch for anything.
   *
   * Letting the tag override the veto looked right and was wrong: Chennai
   * has nodes tagged healthcare=hospital and amenity=clinic named
   * "Kasimedu", "Koyambedu" and "Kalaignar Karunanidhi Nagar", which are
   * neighbourhoods. A dry run put all three live — the exact failure this
   * filter was written for, and the one named in this file's header. They
   * are correctly absent from the live database today.
   *
   * So: a place word with no facility word in the NAME is always uncertain,
   * tag or no tag. `declared` only promotes a name that is merely
   * unrecognised, such as "Sahar's Rehab".
   */
  const facilityByName = FACILITY_WORDS.test(name);
  const placeOnly = PLACE_WORDS.test(name) && !facilityByName;
  if (placeOnly) return 'uncertain';
  if (facilityByName || declared) return 'confident';

  /*
   * No facility word, but a record carrying real contact detail is very
   * unlikely to be a neighbourhood polygon — somebody has maintained it.
   * Two independent signals, so a lone stray tag is not enough.
   */
  const corroborating =
    Number(genericPractice) +
    Number(Boolean(tags.phone || tags['contact:phone'])) +
    Number(Boolean(tags.operator)) +
    Number(Boolean(tags['addr:street'])) +
    Number(Boolean(tags.website || tags['contact:website'])) +
    Number(Boolean(tags.emergency)) +
    Number(Boolean(tags['healthcare:speciality'])) +
    Number(Boolean(tags.beds));

  return corroborating >= 2 ? 'confident' : 'uncertain';
}

/* -------------------------------------------------------------------------- */
/* Mapping                                                                    */
/* -------------------------------------------------------------------------- */

function coordsOf(el) {
  if (Number.isFinite(el.lat) && Number.isFinite(el.lon)) return { lat: el.lat, lng: el.lon };
  if (el.center && Number.isFinite(el.center.lat)) return { lat: el.center.lat, lng: el.center.lon };
  return null;
}

/**
 * Maps OSM tagging onto the hospital_type enum.
 *
 * The enum has exactly four values -- government, private, clinic,
 * multispecialty (migration 0001). Anything outside that set is rejected by
 * Postgres, so this returns one of those four and nothing else. An earlier
 * version invented 'nursing_home' and 'multi_specialty', and the insert
 * failed on the first row.
 */
function hospitalType(tags) {
  const name = (tags.name ?? '').toLowerCase();
  const operator = (tags['operator:type'] ?? '').toLowerCase();

  /*
   * A clinic is a clinic whatever its name says. These tags are the record's
   * own statement of what it is, so they beat guessing from the name below —
   * "Sparsh Physiotherapy & Sport Injury Clinic" would land on 'clinic' by
   * name anyway, but "Sahar's Rehab" would have been filed as a private
   * hospital, which it is not.
   */
  const healthcare = (tags.healthcare ?? '').toLowerCase();
  const amenity = (tags.amenity ?? '').toLowerCase();
  if (
    healthcare === 'physiotherapist' ||
    healthcare === 'dentist' ||
    healthcare === 'doctor' ||
    healthcare === 'clinic' ||
    healthcare === 'centre' ||
    healthcare === 'nursing_home' ||
    healthcare === 'rehabilitation' ||
    healthcare === 'birthing_centre' ||
    healthcare === 'laboratory' ||
    amenity === 'nursing_home' ||
    amenity === 'clinic' ||
    amenity === 'doctors' ||
    amenity === 'dentist'
  ) {
    return 'clinic';
  }

  if (operator === 'government' || operator === 'public') return 'government';
  if (/government|govt|district|municipal|corporation|\besi\b|railway|primary health/.test(name)) {
    return 'government';
  }
  if (/multispeciality|multi-speciality|multispecialty|multi speciality/.test(name)) {
    return 'multispecialty';
  }
  // Nursing homes have no enum value of their own; 'clinic' is the closest
  // honest fit, and nearer the truth than calling one a private hospital.
  if (/clinic|dispensary|polyclinic|nursing/.test(name)) return 'clinic';
  return 'private';
}

function addressOf(tags) {
  const parts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'] ?? tags['addr:neighbourhood'],
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(', ');
  // Honest placeholder: better than inventing a street we do not have.
  return tags['addr:full'] ?? 'Address not recorded';
}

/**
 * A phone number the database will actually accept, or null.
 *
 * hospitals_phone_format requires ^\\+?[0-9 ()-]{8,20}$. OSM numbers are typed
 * by volunteers and routinely carry several numbers separated by ';' or ',',
 * extensions ("x204"), slashes, and non-breaking spaces -- all of which the
 * constraint rejects, and one bad row fails the whole batch.
 *
 * So the first number is taken, normalised to the permitted character set,
 * and then CHECKED against the same pattern the database uses. Anything that
 * still does not match becomes null: an absent phone number is a small loss,
 * a failed import is a large one, and a mangled number is worse than both
 * when somebody dials it in an emergency.
 */
const PHONE_OK = /^\+?[0-9 ()-]{8,20}$/;

function phoneOf(tags) {
  const raw = tags.phone ?? tags['contact:phone'] ?? null;
  if (!raw) return null;

  const first = String(raw).split(/[;,/]/)[0];

  const cleaned = first
    .replace(/\u00a0/g, ' ')      // non-breaking space
    .replace(/[\u2010-\u2015]/g, '-') // typographic dashes
    .replace(/[^\d+() -]/g, '')   // drop extensions and stray letters
    .replace(/\s+/g, ' ')
    .trim();

  return PHONE_OK.test(cleaned) ? cleaned : null;
}

/** Only a well-formed http(s) URL; OSM carries bare hostnames and junk. */
function websiteOf(tags) {
  const raw = tags.website ?? tags['contact:website'] ?? null;
  if (!raw) return null;
  const first = String(raw).split(/[;,\s]/)[0].trim();
  if (!first) return null;
  const withScheme = /^https?:\/\//i.test(first) ? first : `https://${first}`;
  try {
    const u = new URL(withScheme);
    if (!u.hostname.includes('.')) return null;
    return u.toString().slice(0, 300);
  } catch {
    return null;
  }
}

/*
 * Fields a refresh must NEVER write back.
 *
 *   emergency_verified  A human phoned the hospital and confirmed it. The
 *                       importer always carries `false`, so leaving this in
 *                       would silently un-verify an emergency department on
 *                       the next run — the single most dangerous thing this
 *                       script could do.
 *   is_active           An admin published a record the classifier was unsure
 *                       about, or hid one that turned out to be wrong.
 *   beds_*              A reviewed bed count, with the page it was read from.
 *                       OSM carries no `beds` tag for any hospital in these
 *                       regions, so a refresh would otherwise blank a figure
 *                       a human had checked. Inserts still carry the tag
 *                       through when it does exist, because an insert writes
 *                       the whole row.
 */
const PRESERVE = [
  'emergency_verified',
  'emergency_verified_source',
  'is_active',
  'beds_total',
  'beds_source',
  'beds_source_url',
  'beds_quote',
  'beds_checked_at',
];

/** "general_practice" -> "General practice". */
function prettifyTag(token) {
  const t = token.trim().replace(/_/g, ' ');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

/**
 * Facilities, from the tags OSM actually carries.
 *
 * `healthcare:speciality` is a semicolon-separated list and is the only
 * facility-ish tag with meaningful coverage here (29 of 628 in Chennai).
 * Everything else is a single boolean. An empty array is the honest result
 * for the large majority, and the interface says so rather than implying the
 * hospital has no facilities.
 */
function facilitiesOf(tags) {
  const out = new Set();

  for (const token of (tags['healthcare:speciality'] ?? '').split(';')) {
    const label = prettifyTag(token);
    if (label) out.add(label);
  }

  /*
   * A practice's own `healthcare` tag IS a speciality, and the single most
   * likely thing a patient types. Without these three lines a search for
   * "physiotherapy" finds a physiotherapist only when the word is in their
   * name: true for 10 of Chennai's 12, and false for the other 2. Migration
   * 0022 made `facilities` searchable precisely so this works.
   */
  const healthcare = (tags.healthcare ?? '').toLowerCase();
  if (healthcare === 'physiotherapist') out.add('Physiotherapy');
  if (healthcare === 'dentist' || tags.amenity === 'dentist') out.add('Dentistry');
  if (healthcare === 'psychotherapist') out.add('Psychotherapy');
  if (healthcare === 'alternative') out.add('Alternative medicine');
  if (healthcare === 'midwife') out.add('Midwifery');
  if (healthcare === 'optometrist') out.add('Optometry');
  if (healthcare === 'nursing_home' || tags.amenity === 'nursing_home') out.add('Nursing home');
  if (healthcare === 'rehabilitation') out.add('Rehabilitation');
  if (healthcare === 'birthing_centre') out.add('Maternity');
  if (healthcare === 'laboratory' || healthcare === 'sample_collection') out.add('Diagnostics');
  if (healthcare === 'blood_donation') out.add('Blood bank');
  if (healthcare === 'centre') out.add('Health centre');

  if (tags.wheelchair === 'yes') out.add('Wheelchair accessible');
  if (tags.pharmacy === 'yes' || tags.dispensing === 'yes') out.add('Pharmacy');
  if (tags['healthcare:speciality:surgery'] === 'yes') out.add('Surgery');

  return [...out].slice(0, 20);
}

/**
 * Bed capacity from the OSM tag, with its provenance.
 *
 * Returns {} when the tag is absent or unparseable, which leaves every bed
 * column null — the schema refuses a count without a source anyway, so there
 * is no way for a bare number to slip through from here.
 */
function bedsOf(tags, el) {
  const raw = tags.beds ?? tags['capacity:beds'];
  const n = Number.parseInt(String(raw ?? '').trim(), 10);
  if (!Number.isInteger(n) || n < 1 || n > 20000) return {};

  return {
    beds_total: n,
    beds_source: 'osm',
    beds_source_url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    beds_quote: `OpenStreetMap tag beds=${String(raw).slice(0, 40)}`,
    beds_checked_at: new Date().toISOString(),
  };
}

const PINCODE = /^[1-9][0-9]{5}$/;

function toRow(el, { state, city, classification }) {
  const tags = el.tags ?? {};
  const c = coordsOf(el);
  if (!c) return null;

  const pincode = (tags['addr:postcode'] ?? '').trim();

  return {
    source: 'osm',
    source_ref: `osm:${el.type}/${el.id}`,
    name: tags.name.trim().slice(0, 200),
    type: hospitalType(tags),
    address_line: addressOf(tags).slice(0, 300),
    /*
     * The record's own idea of where it is, before the caller's.
     *
     * With --area the fallback is the area name and is nearly always right.
     * With --around the circle crosses district lines, so stamping every row
     * "Chennai" would label a Tambaram clinic as Chennai and make the city
     * column — which search matches on — quietly wrong. addr:town and
     * addr:village are what rural and suburban mappers use where addr:city
     * is absent.
     */
    city: (
      tags['addr:city'] ??
      tags['addr:town'] ??
      tags['addr:village'] ??
      tags['addr:suburb'] ??
      city
    ).slice(0, 100),
    state,
    pincode: PINCODE.test(pincode) ? pincode : null,
    phone: phoneOf(tags),
    website: websiteOf(tags),
    latitude: c.lat,
    longitude: c.lng,

    // The OSM tag is recorded as a CLAIM only. `emergency_verified` stays
    // false, so the locator's emergency filter keeps ignoring these until a
    // human confirms each one against a citable source.
    has_emergency: tags.emergency === 'yes',
    emergency_verified: false,

    operating_hours: tags.opening_hours ?? null,

    facilities: facilitiesOf(tags),

    /*
     * `beds` is a documented OSM tag and the right place for a capacity to
     * come from, so it is read here. In practice not one hospital in the
     * imported regions carries it, which is why bed capacity is a reviewed
     * field rather than an imported one -- see migration 0021. When the tag
     * IS present it arrives with its provenance attached, because the schema
     * will not store a count without one.
     */
    ...bedsOf(tags, el),

    // Real facility, so no demonstration badge.
    is_demo_record: false,

    /*
     * Uncertain records are imported but hidden. They show up in the admin
     * hospital screen, where the existing activate control publishes them
     * after a human has looked. Nothing is lost; nothing doubtful is shown.
     */
    is_active: classification === 'confident',
  };
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

async function main() {
  const env = await readEnvLocal();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) fail('NEXT_PUBLIC_SUPABASE_URL is missing from .env.local.');
  if (!key && !DRY_RUN) fail('SUPABASE_SERVICE_ROLE_KEY is missing from .env.local.');

  console.log(`\n  Importing hospitals for ${AREA}, ${STATE}${DRY_RUN ? '  (DRY RUN)' : ''}\n`);

  const elements = await fetchFromOverpass(AREA);
  console.log(`  Overpass returned ${elements.length} elements`);

  const named = elements.filter((el) => el.tags?.name && coordsOf(el));
  console.log(`  ${named.length} have both a name and coordinates`);

  const classified = named.map((el) => ({
    el,
    classification: INCLUDE_WEAK ? 'confident' : classify(el.tags),
  }));

  const confident = classified.filter((c) => c.classification === 'confident');
  const uncertain = classified.filter((c) => c.classification === 'uncertain');
  console.log(`  ${confident.length} go live, ${uncertain.length} imported hidden for review`);

  if (uncertain.length > 0) {
    console.log('\n  Hidden pending review (no facility word, little corroborating detail):');
    for (const { el } of uncertain.slice(0, 12)) console.log(`    - ${el.tags.name}`);
    if (uncertain.length > 12) console.log(`    ... and ${uncertain.length - 12} more`);
    console.log('  These ARE imported. Activate the real ones in Admin > Hospitals.');
  }

  const rows = classified
    .map(({ el, classification }) => toRow(el, { state: STATE, city: AREA, classification }))
    .filter(Boolean)
    .slice(0, LIMIT > 0 ? LIMIT : undefined);

  const withPhone = rows.filter((r) => r.phone).length;
  const withPin = rows.filter((r) => r.pincode).length;
  const claimEmergency = rows.filter((r) => r.has_emergency).length;

  console.log(`\n  Prepared ${rows.length} rows`);
  console.log(`    with a phone number : ${withPhone}`);
  console.log(`    with a pincode      : ${withPin}`);
  console.log(`    claiming emergency  : ${claimEmergency}  (all land UNVERIFIED)`);
  console.log(`    live immediately    : ${rows.filter((r) => r.is_active).length}`);
  console.log(`    hidden for review   : ${rows.filter((r) => !r.is_active).length}`);

  if (DRY_RUN) {
    /*
     * Spell out what a refresh of an existing row would and would not touch.
     * The preserved set is the safety-critical part of this script, and it is
     * not something anyone should have to read the source to confirm.
     */
    const sample = rows[0] ?? {};
    const wouldWrite = Object.keys(sample).filter(
      (k) => k !== 'source_ref' && !PRESERVE.includes(k),
    );
    console.log('\n  On re-import, an existing hospital would have these refreshed:');
    console.log(`    ${wouldWrite.join(', ')}`);
    console.log('  and these left exactly as they are:');
    console.log(`    source_ref (match key), ${PRESERVE.join(', ')}`);

    console.log('\n  --- first 10 ---');
    for (const r of rows.slice(0, 10)) {
      console.log(
        `    ${r.is_active ? 'LIVE  ' : 'hidden'}  ${r.name}  [${r.type}]`,
      );
    }
    console.log('\n  Dry run complete. Nothing was written.\n');
    return;
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });

  /*
   * Split into inserts and updates by hand rather than using PostgREST's
   * upsert.
   *
   * Migration 0018 makes hospitals_source_ref_key a PARTIAL unique index
   * ("where source_ref is not null"), so that the many hand-entered rows with
   * a null source_ref do not collide with one another. Postgres will not use a
   * partial index for ON CONFLICT unless the statement repeats the predicate,
   * and PostgREST offers no way to send one -- hence "no unique or exclusion
   * constraint matching the ON CONFLICT specification".
   *
   * The index still does its job: it is what makes a duplicate source_ref
   * impossible at the database level. Only the conflict-resolution shortcut is
   * unavailable, so the work is done explicitly here.
   */
  const refs = rows.map((r) => r.source_ref);
  const existing = new Set();

  const LOOKUP_CHUNK = 200;
  for (let i = 0; i < refs.length; i += LOOKUP_CHUNK) {
    const { data, error } = await supabase
      .from('hospitals')
      .select('source_ref')
      .in('source_ref', refs.slice(i, i + LOOKUP_CHUNK));
    if (error) fail(`Lookup failed: ${error.message}`);
    for (const row of data ?? []) existing.add(row.source_ref);
  }

  const toInsert = rows.filter((r) => !existing.has(r.source_ref));
  const toUpdate = rows.filter((r) => existing.has(r.source_ref));
  console.log(`\n  ${toInsert.length} new, ${toUpdate.length} already present (will refresh)`);

  let written = 0;
  const CHUNK = 100;

  for (let i = 0; i < toInsert.length; i += CHUNK) {
    const slice = toInsert.slice(i, i + CHUNK);
    const { error } = await supabase.from('hospitals').insert(slice);
    if (error) fail(`Insert failed at row ${i}: ${error.message}`);
    written += slice.length;
    process.stdout.write(`\r  Inserted ${written}/${toInsert.length}`);
  }
  if (toInsert.length > 0) process.stdout.write('\n');

  /*
   * Updates deliberately do NOT touch emergency_verified, its source, or
   * is_active. Those three carry human decisions -- a phone call that
   * confirmed an emergency department, or an admin who published a record the
   * importer was unsure about. Re-running a refresh must not quietly undo
   * them.
   */
  let refreshed = 0;
  /*
   * Fields a refresh must never write back: see PRESERVE at module scope.
   *
   *   emergency_verified  A human phoned the hospital and confirmed it. The
   *                       importer always carries `false`, so leaving it in
   *                       would silently un-verify an emergency department on
   *                       the next run -- the single most dangerous thing this
   *                       script could do.
   *   is_active           An admin published a record the classifier was
   *                       unsure about, or hid one that turned out wrong.
   *   source_ref          The match key itself.
   */
  for (const row of toUpdate) {
    const fields = { ...row };
    delete fields.source_ref;
    for (const key of PRESERVE) delete fields[key];

    const { error } = await supabase
      .from('hospitals')
      .update(fields)
      .eq('source_ref', row.source_ref);
    if (error) fail(`Update failed for ${row.source_ref}: ${error.message}`);
    refreshed += 1;
    if (refreshed % 25 === 0 || refreshed === toUpdate.length) {
      process.stdout.write(`\r  Refreshed ${refreshed}/${toUpdate.length}`);
    }
  }
  if (toUpdate.length > 0) process.stdout.write('\n');

  console.log(`\n  Done. ${written} inserted, ${refreshed} refreshed.`);
  console.log('  Every one is UNVERIFIED for emergency care — confirm each by phone');
  console.log('  in the admin screen before the emergency filter will show it.\n');
}

main().catch((e) => fail(e?.message ?? String(e)));

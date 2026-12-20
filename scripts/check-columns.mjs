#!/usr/bin/env node
/**
 * Cross-check every column named in a PostgREST `.select()` against the schema.
 *
 * WHY THIS EXISTS
 * ---------------
 * Supabase returns `{ data, error }` rather than throwing, and the service
 * layer frequently casts the result (`as unknown as Row[]`) to attach a
 * hand-written shape. That cast silences TypeScript, so a column that does not
 * exist — `verification_note` instead of `rejection_reason`, `file_path`
 * instead of `storage_path` — compiles cleanly and fails only at runtime, in
 * production, as an empty list.
 *
 * Three such bugs were found by hand in this project. This script finds the
 * fourth.
 *
 * WHAT IT CHECKS
 *   * tables and views referenced by .from('…') exist
 *   * every plain column in the matching .select() exists on that relation
 *
 * WHAT IT DOES NOT CHECK
 *   * embedded relations (`doctor:doctors ( … )`) — their inner columns are
 *     checked against the embedded table, but the FK hint spelling is not
 *   * dynamic selects built from variables
 *   * RPC arguments (scripts/check-sql.mjs parses those via the real grammar)
 */

import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const MIGRATIONS = join(ROOT, 'database', 'migrations');
const SRC = join(ROOT, 'src');

/* -------------------------------------------------------------------------- */
/* Schema                                                                     */
/* -------------------------------------------------------------------------- */

/** @returns {Promise<Map<string, Set<string>>>} relation name -> column names */
async function readSchema() {
  const relations = new Map();
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort();

  for (const file of files) {
    const sql = await readFile(join(MIGRATIONS, file), 'utf8');

    // CREATE TABLE public.x ( ... );
    const tableRe = /create table (?:if not exists )?public\.(\w+)\s*\(([\s\S]*?)\n\);/gi;
    let match;
    while ((match = tableRe.exec(sql)) !== null) {
      const [, name, body] = match;
      const columns = relations.get(name) ?? new Set();

      for (const rawLine of body.split('\n')) {
        const line = rawLine.trim();
        if (line === '' || line.startsWith('--')) continue;
        // Skip table-level constraints.
        if (/^(constraint|primary key|unique|foreign key|check|exclude)\b/i.test(line)) continue;

        const column = line.match(/^"?([a-z_][a-z0-9_]*)"?\s+/i);
        if (column) columns.add(column[1]);
      }

      relations.set(name, columns);
    }

    // ALTER TABLE public.x ADD COLUMN y
    const alterRe =
      /alter table (?:if exists )?public\.(\w+)\s+add column (?:if not exists )?"?([a-z_][a-z0-9_]*)"?/gi;
    while ((match = alterRe.exec(sql)) !== null) {
      const [, table, column] = match;
      const columns = relations.get(table) ?? new Set();
      columns.add(column);
      relations.set(table, columns);
    }

    // CREATE VIEW public.x AS SELECT ... — collect its output names.
    // Views: parsed without a regex, because the WITH (security_invoker = on)
    // clause and the nested SELECT make a single pattern fragile. Views are
    // few, so a straightforward scan is clearer and more reliable.
    for (const decl of findViewDeclarations(sql)) {
      const columns = relations.get(decl.name) ?? new Set();
      for (const item of splitTopLevel(decl.selectList)) {
        const alias = item.match(/\bas\s+"?([a-z_][a-z0-9_]*)"?\s*$/i);
        if (alias) {
          columns.add(alias[1]);
          continue;
        }
        const bare = item.trim().match(/^(?:\w+\.)?"?([a-z_][a-z0-9_]*)"?$/i);
        if (bare) columns.add(bare[1]);
      }
      relations.set(decl.name, columns);
    }
  }

  return relations;
}


/**
 * Locate every `create [or replace] view public.<name> ... as select <list> from`
 * and return the name together with its top-level select list.
 */
function findViewDeclarations(sql) {
  const found = [];
  const marker = 'view public.';
  let cursor = 0;

  while (true) {
    const at = sql.toLowerCase().indexOf(marker, cursor);
    if (at === -1) break;
    cursor = at + marker.length;

    // Confirm this really is a CREATE VIEW and not a comment mentioning one.
    const prefix = sql.slice(Math.max(0, at - 40), at).toLowerCase();
    if (!prefix.includes('create')) continue;

    const nameMatch = sql.slice(cursor).match(/^([a-z_][a-z0-9_]*)/i);
    if (!nameMatch) continue;
    const name = nameMatch[1];

    // The body runs to the statement terminator at the start of a line.
    const rest = sql.slice(cursor);
    const selectAt = rest.toLowerCase().indexOf('select');
    if (selectAt === -1) continue;

    const afterSelect = rest.slice(selectAt + 'select'.length);
    const fromAt = afterSelect.toLowerCase().search(/\bfrom\b/);
    if (fromAt === -1) continue;

    found.push({ name, selectList: afterSelect.slice(0, fromAt) });
  }

  return found;
}

/** Split a comma-separated SQL list, ignoring commas inside parentheses. */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if (char === '(') depth++;
    else if (char === ')') depth--;
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) parts.push(current);
  return parts;
}

/* -------------------------------------------------------------------------- */
/* Source                                                                     */
/* -------------------------------------------------------------------------- */

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (/\.tsx?$/.test(entry.name)) yield path;
  }
}

/**
 * Parse one select list into { columns, embeds }.
 * `doctor:doctors!fk ( full_name )` becomes an embed on table `doctors`.
 */
function parseSelect(selectText) {
  const columns = [];
  const embeds = [];

  for (const rawItem of splitTopLevel(selectText)) {
    const item = rawItem.trim();
    if (item === '' || item === '*') continue;

    const embed = item.match(/^(?:([a-z_][a-z0-9_]*)\s*:\s*)?([a-z_][a-z0-9_]*)(?:!\w+)?\s*\(([\s\S]*)\)$/i);
    if (embed) {
      const [, , table, inner] = embed;
      embeds.push({ table, inner });
      continue;
    }

    // `alias:column` or a plain column; count() aggregates are not columns.
    const plain = item.match(/^(?:[a-z_][a-z0-9_]*\s*:\s*)?([a-z_][a-z0-9_]*)$/i);
    if (plain) columns.push(plain[1]);
  }

  return { columns, embeds };
}

/* -------------------------------------------------------------------------- */

const relations = await readSchema();
const problems = [];
let checked = 0;

for await (const file of walk(SRC)) {
  const source = await readFile(file, 'utf8');

  // .from('table') ... .select(`...`) — allow whitespace and chained calls.
  const re = /\.from\(\s*['"`](\w+)['"`]\s*\)([\s\S]{0,200}?)\.select\(\s*(['"`])([\s\S]*?)\3/g;

  let match;
  while ((match = re.exec(source)) !== null) {
    const [, table, , , selectText] = match;
    const line = source.slice(0, match.index).split('\n').length;
    const where = `${relative(ROOT, file)}:${line}`;

    const known = relations.get(table);
    if (!known) {
      problems.push(`${where} — unknown relation '${table}'`);
      continue;
    }

    const check = ({ columns, embeds }, tableName) => {
      const cols = relations.get(tableName);
      if (!cols) {
        problems.push(`${where} — unknown embedded relation '${tableName}'`);
        return;
      }
      for (const column of columns) {
        checked++;
        if (!cols.has(column)) {
          problems.push(`${where} — '${tableName}' has no column '${column}'`);
        }
      }
      for (const embed of embeds) {
        check(parseSelect(embed.inner), embed.table);
      }
    };

    check(parseSelect(selectText), table);
  }
}

if (problems.length > 0) {
  console.error('\nColumn check FAILED:\n');
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(`\n${problems.length} problem(s). ${checked} column reference(s) checked.\n`);
  process.exit(1);
}

console.log(`\nColumn check passed — ${checked} column references match the schema.\n`);

/**
 * Canonical writer for everything under public/data/.
 *
 * Two problems this solves:
 *
 * 1. `lastUpdated` used to advance on every pipeline run even when the numbers
 *    were byte-identical, so a dataset that had silently stopped refreshing
 *    still looked fresh. Here `lastUpdated` only moves when the *content*
 *    changes; `lastChecked` records the most recent successful run.
 *
 * 2. Official Pakistani statistics are heavily revised - provisional (P)
 *    figures become revised (R) and then final, often months later. Silently
 *    overwriting them destroys the audit trail. Every restatement of a
 *    previously published value is therefore appended to revisions.json.
 */

import { readFile, writeFile } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(__dirname, '..', '..', 'public', 'data');
const REVISIONS_PATH = resolve(DATA_DIR, 'revisions.json');

/** Keys that change on every run and carry no analytical meaning. */
const VOLATILE_KEYS = new Set([
  'lastUpdated',
  'lastChecked',
  'generatedAt',
  'retrievedAt',
  'lastVerified',
  'updatedAt',
  'evidence',
  'sourceEvidence',
  'validation',
]);

/** Keys used to identify a row inside an array of observations. */
const ROW_KEYS = ['date', 'month', 'year', 'fyLabel', 'country', 'sector', 'name', 'key', 'id'];

const INHERITED_PERIODS = {
  by_sector: ['sectorPeriod', 'sectorPriorPeriod'],
  by_country: ['countryPeriod', 'countryPriorPeriod'],
  topExportCountries: ['exportCountryPeriod'],
  topImportCountries: ['importCountryPeriod'],
  itBreakdown: ['summary.period'],
};

function inheritedPeriodChanged(before, after, field) {
  return (INHERITED_PERIODS[field] || []).some(path => {
    const get = value => path.split('.').reduce((item, key) => item?.[key], value);
    return get(before) != null && get(after) != null && get(before) !== get(after);
  });
}

function rowKeyOf(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  if (item.countryCode) return `countryCode=${item.countryCode}${item.year != null ? `,year=${item.year}` : ''}`;
  for (const k of ROW_KEYS) {
    if (item[k] !== undefined && item[k] !== null) return `${k}=${item[k]}`;
  }
  return null;
}

function representsNewObservation(before, after, rowKey) {
  if (!rowKey.startsWith('id=')) return false;
  for (const key of ['date', 'month', 'period', 'asOf', 'latestMonth']) {
    if (before[key] != null && after[key] != null && before[key] !== after[key]) return true;
  }
  return false;
}

/**
 * Walk two JSON trees together and collect changes to numeric values that
 * already existed in the previous version. Additions are not revisions.
 */
export function collectRevisions(before, after, path = '', out = []) {
  if (before === undefined || after === undefined) return out;

  if (typeof before === 'number' && typeof after === 'number') {
    if (before !== after) {
      if (Math.abs(after - before) > Number.EPSILON * Math.max(1, Math.abs(before), Math.abs(after)) * 16) {
        out.push({ path, from: before, to: after });
      }
    }
    return out;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    const keyed = before.every((x) => rowKeyOf(x)) && after.every((x) => rowKeyOf(x));
    if (keyed) {
      const afterByKey = new Map(after.map((x) => [rowKeyOf(x), x]));
      for (const item of before) {
        const k = rowKeyOf(item);
        const next = afterByKey.get(k);
        if (next && !representsNewObservation(item, next, k)) {
          collectRevisions(item, next, `${path}[${k}]`, out);
        }
      }
    } else {
      const n = Math.min(before.length, after.length);
      for (let i = 0; i < n; i++) collectRevisions(before[i], after[i], `${path}[${i}]`, out);
    }
    return out;
  }

  if (before && after && typeof before === 'object' && typeof after === 'object') {
    if (['date', 'month', 'year', 'fy', 'fiscalYear', 'fyLabel', 'period', 'asOf', 'latestMonth', 'fytdLabel', 'observationDate'].some(key =>
      before[key] != null && after[key] != null && before[key] !== after[key])) return out;
    if (/^FY\d{2,4}$/.test(before.label) && /^FY\d{2,4}$/.test(after.label) && before.label !== after.label) return out;
    for (const key of Object.keys(before)) {
      if (VOLATILE_KEYS.has(key)) continue;
      // Diagnostics and source locators are audited, but are not economic observations.
      if (/evidence$|reconciliation$/i.test(key)) continue;
      if (inheritedPeriodChanged(before, after, key)) continue;
      if (!(key in after)) continue;
      collectRevisions(before[key], after[key], path ? `${path}.${key}` : key, out);
    }
  }
  return out;
}

/** Deep copy with volatile keys stripped, for content comparison. */
export function stripVolatile(value) {
  if (Array.isArray(value)) return value.map(stripVolatile);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (VOLATILE_KEYS.has(key)) continue;
      out[key] = stripVolatile(value[key]);
    }
    return out;
  }
  return value;
}

async function readJsonSafe(path) {
  try {
    return JSON.parse(await readFile(path, 'utf-8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function evidenceReferences(data) {
  const references = new Set();
  const walk = value => {
    if (!value || typeof value !== 'object') return;
    if (value.artifactId) references.add(value.artifactId);
    for (const item of Object.values(value)) walk(item);
  };
  walk(data);
  return [...references].sort();
}

export function describeRevisions(dataset, revisions, today, previous, current) {
  const evidenceBefore = evidenceReferences(previous);
  const evidenceAfter = evidenceReferences(current);
  return revisions.map(r => ({
      date: today,
      dataset,
      path: r.path,
      from: r.from,
      to: r.to,
      changePct: r.from === 0 ? null : Math.round(((r.to - r.from) / Math.abs(r.from)) * 1000) / 10,
      kind: r.kind || (evidenceBefore.length === 0 && evidenceAfter.length > 0 ? 'initial-verification' : 'historical-revision'),
      evidenceBefore,
      evidenceAfter,
      previousEvidenceAvailable: evidenceBefore.length > 0,
      reason: current.revisionReason || (evidenceBefore.length === 0 && evidenceAfter.length > 0
        ? 'First archived verification of this previously untraceable value; not evidence of an issuer restatement.'
        : 'Historical value changed during extraction; compare the archived inputs and parser versions.'),
    }));
}

async function appendRevisions(dataset, revisions, today, previous, current) {
  if (revisions.length === 0) return 0;
  const log = (await readJsonSafe(REVISIONS_PATH)) || { entries: [] };
  if (!Array.isArray(log.entries)) throw new Error('Invalid revision ledger');
  const entries = [...log.entries, ...describeRevisions(dataset, revisions, today, previous, current)];

  entries.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
  await writeFile(
    REVISIONS_PATH,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        description:
          'Every restatement of a previously published figure. Pakistani official statistics are routinely revised from provisional to final; this log preserves what changed, when, and by how much.',
        entryCount: entries.length,
        entries,
      },
      null,
      2,
    ) + '\n',
  );
  return revisions.length;
}

/**
 * Write a dataset file, maintaining honest freshness metadata and the
 * revision log.
 *
 * @param {string} filename e.g. "fdi.json"
 * @param {object} data     the full document to write (may include lastUpdated)
 * @param {object} [opts]
 * @param {boolean} [opts.trackRevisions=true]
 * @returns {Promise<{changed:boolean, revisions:number}>}
 */
export async function writeDataFile(filename, data, opts = {}) {
  const { trackRevisions = true } = opts;
  const path = resolve(DATA_DIR, filename);
  const today = new Date().toISOString().slice(0, 10);
  const previous = await readJsonSafe(path);
  validateNumericValues(data, filename);

  const changed =
    previous === null ||
    JSON.stringify(stripVolatile(previous)) !== JSON.stringify(stripVolatile(data));

  const output = {
    ...data,
    // `lastUpdated` answers "when did these numbers last change?" - not
    // "when did the job last run", which is what `lastChecked` answers.
    lastUpdated: changed ? today : previous?.lastUpdated || today,
    lastChecked: today,
  };

  let revisionCount = 0;
  if (changed && previous && trackRevisions) {
    const dataset = filename.replace(/\.json$/, '');
    const revisions = collectRevisions(previous, data);
    revisionCount = await appendRevisions(dataset, revisions, today, previous, data);
  }

  await writeFile(path, JSON.stringify(output, null, 2) + '\n');
  return { changed, revisions: revisionCount };
}

export function validateNumericValues(value, path = '') {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`${path}: non-finite numeric value`);
  if (typeof value === 'string' && /(?:^|\.)(?:period|fytdLabel|fytdPriorLabel)$/.test(path) && /\b(?:null|undefined)\b/i.test(value)) {
    throw new Error(`${path}: invalid reporting period "${value}"`);
  }
  if (Array.isArray(value)) value.forEach((item, index) => validateNumericValues(item, `${path}[${index}]`));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) validateNumericValues(item, `${path}.${key}`);
  }
}

// Exported for unit tests.
export const __test__ = { collectRevisions, stripVolatile, rowKeyOf };

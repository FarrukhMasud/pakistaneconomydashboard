#!/usr/bin/env node

/**
 * Pakistan Economic Dashboard — Data Update Script
 *
 * Fetches latest data from the SBP EasyData API and updates
 * the JSON files in public/data/.
 *
 * Usage:
 *   npm run update-data                           # update all SBP-sourced data
 *   npm run update-data -- --section remittances   # update only remittances
 *   npm run update-data -- --section kpi           # update only KPI summary
 *   npm run update-data -- --manual                # guided manual entry for PBS/MoF data
 *   SBP_API_KEY=xxx npm run update-data            # pass API key via env
 *
 * Get your free API key:
 *   1. Register at https://easydata.sbp.org.pk
 *   2. Go to My Account → API Key → Generate
 *   3. Save it in a .env file as SBP_API_KEY=your_key_here
 *
 * Coverage:
 *   ✅ Auto (SBP API):  Workers' Remittances (monthly, by country)
 *   📄 File update:     Reserves, exchange rates, trade, detailed FDI,
 *                        IT/services and fiscal data via parse-sbp-excel.mjs
 *
 * Manual data sources:
 *   - Reserves & Exchange Rates: SBP (https://www.sbp.org.pk)
 *   - Trade:       PBS (https://www.pbs.gov.pk/content/external-trade-statistics)
 *   - FDI:         Board of Investment (https://invest.gov.pk)
 *   - IT/Services: SBP EBOPS + Exports and Imports of Goods & Services
 *   - Inflation:   PBS (https://www.pbs.gov.pk/price-statistics)
 *   - Fiscal:      Ministry of Finance (https://www.finance.gov.pk)
 *   - Defence:     Ministry of Defence / SIPRI
 */

import { readFile, writeFile } from 'fs/promises';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createInterface } from 'readline';
import { writeDataFile as writeCanonicalData } from './lib/data-writer.mjs';
import { collectSourceReceipts, recordSourceFailure } from './lib/source-evidence.mjs';
import { isDatasetHeld } from './lib/dataset-holds.mjs';
import {
  parseApiSeries, monthlyApiRows, mergeApiFields, sourceNumber, officialUrl,
  sumComplete, consecutiveMonths, assertReconciled, requireSourceUnit, retainHistory, retainFieldHistory, fdiMonthlyComparison,
} from './lib/ingestion-validation.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(__dirname, '..', 'public', 'data');

// ─── SBP EasyData API Configuration ───

const SBP_API_BASE = 'https://easydata.sbp.org.pk/api/v1';

// Series keys for Workers' Remittances (TS_GP_BOP_WR_M.*)
const SERIES = {
  remittances_total: 'TS_GP_BOP_WR_M.WR0010',
  remit_usa: 'TS_GP_BOP_WR_M.WR0020',
  remit_uk: 'TS_GP_BOP_WR_M.WR0030',
  remit_saudi: 'TS_GP_BOP_WR_M.WR0040',
  remit_uae: 'TS_GP_BOP_WR_M.WR0050',
  remit_other_gcc: 'TS_GP_BOP_WR_M.WR0100',
  remit_eu: 'TS_GP_BOP_WR_M.WR0150',
};

// Series keys for Inflation (TS_GP_PT_CPI_M.*)
const INFLATION_SERIES = {
  national_cpi:   { key: 'TS_GP_PT_CPI_M.P00011516', name: 'National CPI YoY' },
  urban_cpi:      { key: 'TS_GP_PT_CPI_M.P00021516', name: 'Urban CPI YoY' },
  rural_cpi:      { key: 'TS_GP_PT_CPI_M.P00031516', name: 'Rural CPI YoY' },
  spi:            { key: 'TS_GP_PT_CPI_M.P00111516', name: 'SPI Combined YoY' },
  urban_food:     { key: 'TS_GP_PT_CPI_M.P00041516', name: 'Urban Food CPI YoY' },
  rural_food:     { key: 'TS_GP_PT_CPI_M.P00051516', name: 'Rural Food CPI YoY' },
  urban_nonfood:  { key: 'TS_GP_PT_CPI_M.P00061516', name: 'Urban Non-Food CPI YoY' },
  rural_nonfood:  { key: 'TS_GP_PT_CPI_M.P00071516', name: 'Rural Non-Food CPI YoY' },
  wpi:            { key: 'TS_GP_PT_CPI_M.P00081516', name: 'WPI YoY' },
};

// Series keys for Public Finance (TS_GP_PF_SPF_Y.*)
const PUBLIC_FINANCE_SERIES = {
  fiscal_balance:      { key: 'TS_GP_PF_SPF_Y.SPF370000', name: 'Fiscal Balance' },
  primary_balance:     { key: 'TS_GP_PF_SPF_Y.SPF450000', name: 'Primary Balance' },
  total_revenue:       { key: 'TS_GP_PF_SPF_Y.SPF010000', name: 'Total Revenue' },
  tax_revenue:         { key: 'TS_GP_PF_SPF_Y.SPF050000', name: 'Tax Revenue' },
  nontax_revenue:      { key: 'TS_GP_PF_SPF_Y.SPF090000', name: 'Non-Tax Revenue' },
  total_expenditure:   { key: 'TS_GP_PF_SPF_Y.SPF130000', name: 'Total Expenditure' },
  current_expenditure: { key: 'TS_GP_PF_SPF_Y.SPF170000', name: 'Current Expenditure' },
  dev_expenditure:     { key: 'TS_GP_PF_SPF_Y.SPF250000', name: 'Development Expenditure' },
};

// Series keys for Monetary Sector
const MONETARY_SERIES = {
  m2:              { key: 'TS_GP_BAM_M2_W.M000070', name: 'Broad Money (M2)' },
  m2_yoy:          { key: 'TS_GP_BAM_M2_W.M000500', name: 'M2 YoY Growth' },
  credit_private:  { key: 'TS_GP_BAM_M2_W.M000340', name: 'Credit to Private Sector' },
  credit_pvt_yoy:  { key: 'TS_GP_BAM_M2_W.M000480', name: 'Private Sector Credit YoY Growth' },
  deposits:        { key: 'TS_GP_BAM_M2_W.M000030', name: 'Total Deposits with Banks' },
  deposits_yoy:    { key: 'TS_GP_BAM_M2_W.M000490', name: 'Total Deposits YoY Growth' },
  nfa:             { key: 'TS_GP_BAM_M2_W.M000080', name: 'NFA of Banking System' },
  budgetary:       { key: 'TS_GP_BAM_M2_W.M000150', name: 'Budgetary Support Borrowings' },
  reserve_money:   { key: 'TS_GP_BAM_RM_W.R000050', name: 'Reserve Money' },
};

// SBP Gross Reserves (BOP BPM6)
const RESERVES_SERIES_KEY = 'TS_GP_BOP_BPM6SUM_M.P00730';

// Monthly direct investment in Pakistan (BOP BPM6)
const FDI_MONTHLY_SERIES = {
  net_fdi: { key: 'TS_GP_BOP_BPM6SUM_M.P00330', name: 'Net Direct Investment in Pakistan' },
  equity: { key: 'TS_GP_BOP_BPM6SUM_M.P00340', name: 'Equity and Reinvested Earnings' },
  debt: { key: 'TS_GP_BOP_BPM6SUM_M.P00350', name: 'Debt Instruments' },
};

// ─── Helpers ───

function getApiKey() {
  if (process.env.SBP_API_KEY) return process.env.SBP_API_KEY;
  try {
    const envPath = resolve(__dirname, '..', '.env');
    const envFile = readFileSync(envPath, 'utf-8');
    const match = envFile.match(/^SBP_API_KEY=(.+)$/m);
    if (match) return match[1].trim();
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  return null;
}

async function writeDataFile(filename, data) {
  return writeCanonicalData(filename, { ...data, sourceEvidence: await collectSourceReceipts(data) });
}

export async function fetchSeries(seriesKey, apiKey, startDate, endDate, dependencies = {}) {
  const url = new URL(`${SBP_API_BASE}/series/${seriesKey}/data`);
  url.searchParams.set('api_key', apiKey);
  url.searchParams.set('format', 'json');
  if (startDate) url.searchParams.set('start_date', startDate);
  if (endDate) url.searchParams.set('end_date', endDate);

  try {
    const res = await (dependencies.fetchImpl ?? fetch)(url.toString(), {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) PakistanEconomicDashboard/1.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`SBP API ${res.status} for ${seriesKey}`);
    }
    const body = Buffer.from(await res.arrayBuffer());
    if (apiKey && body.includes(Buffer.from(apiKey))) throw new Error(`SBP response contains credentials for ${seriesKey}; refusing to archive it`);
    const captureSourceArtifact = dependencies.captureArtifact ?? (await import('./lib/source-evidence.mjs')).captureSourceArtifact;
    const receipt = await captureSourceArtifact({
      sourceKey: seriesKey,
      sourceUrl: officialUrl(url.toString()),
      responseUrl: officialUrl(res.url || url.toString()),
      body,
      contentType: res.headers.get('content-type') || 'application/json',
      filename: `${seriesKey}.json`,
      parser: 'update-data.mjs',
    });
    return { raw: JSON.parse(body.toString('utf8')), receipt };
  } catch (error) {
    const reason = String(error.message || error).split(apiKey || '\0').join('[redacted]');
    await (dependencies.recordFailure ?? recordSourceFailure)(seriesKey, reason);
    throw error;
  }
}

// SBP returns { columns: [...], rows: [[...], ...] }
// Each row: [datasetName, seriesKey, seriesName, observationDate, observationValue, unit, status, comments]
export async function fetchSeriesRequired(seriesKey, apiKey, startDate, endDate) {
  const { raw, receipt } = await fetchSeries(seriesKey, apiKey, startDate, endDate);
  return parseApiSeries(raw, seriesKey, receipt);
}

async function readJson(filename) {
  const raw = await readFile(resolve(DATA_DIR, filename), 'utf-8');
  return JSON.parse(raw);
}

async function writeJson(filename, data) {
  const { changed, revisions } = await writeDataFile(filename, data);
  console.log(
    `  ✅ Updated ${filename}${changed ? '' : ' (no change)'}${revisions ? ` · ${revisions} revision(s) logged` : ''}`,
  );
}

const getValue = (item) => sourceNumber(item?.value, { required: false });
const getDate = (item) => item.date;
const toYearMonth = (dateStr) => dateStr.substring(0, 7);
const today = () => new Date().toISOString().split('T')[0];
const round2 = (n) => n === null ? null : Math.round(sourceNumber(n) * 100) / 100;

function fiveYearsAgo() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 5);
  return d.toISOString().split('T')[0];
}

function askQuestion(rl, question) {
  return new Promise(resolve => rl.question(question, resolve));
}

// Track results for summary
const results = { updated: [], failed: [], skipped: [] };

function logResult(section, status, detail = '') {
  results[status].push(detail ? `${section}: ${detail}` : section);
}

function acquisitionMetadata(label, options) {
  return {
    dataSource: options.officialFiles ? 'SBP official downloadable Excel/PDF tables' : label,
    sourceMode: options.officialFiles ? 'official-files' : 'api',
  };
}

// ─── Update Functions ───

async function updateRemittances(apiKey, options = {}) {
  const fetchData = options.fetchSeries || fetchSeriesRequired;
  console.log('\n💸 Updating Remittances...');
  const start = fiveYearsAgo(), end = today();

  try {
    const [totalData, usaData, ukData, saudiData, uaeData, otherGccData, euData] = await Promise.all([
      fetchData(SERIES.remittances_total, apiKey, start, end),
      fetchData(SERIES.remit_usa, apiKey, start, end),
      fetchData(SERIES.remit_uk, apiKey, start, end),
      fetchData(SERIES.remit_saudi, apiKey, start, end),
      fetchData(SERIES.remit_uae, apiKey, start, end),
      fetchData(SERIES.remit_other_gcc, apiKey, start, end),
      fetchData(SERIES.remit_eu, apiKey, start, end),
    ]);

    const existing = await readJson('remittances.json');
    const incoming = mergeApiFields({
      total: totalData, usa: usaData, uk: ukData, saudiArabia: saudiData,
      uae: uaeData, otherGcc: otherGccData, eu: euData,
    }, ['total', 'usa', 'uk', 'saudiArabia', 'uae', 'otherGcc', 'eu']);
    for (const rows of [totalData, usaData, ukData, saudiData, uaeData, otherGccData, euData]) requireSourceUnit(rows, 'US$ million');
    const monthly = retainFieldHistory(existing.monthly || [], incoming, ['total', 'usa', 'uk', 'saudiArabia', 'uae', 'otherGcc', 'eu']);
    const { reconcileBopObservations } = await import('./parse-sbp-excel.mjs');
    const reconciliation = await reconcileBopObservations(incoming, [['total', /^Workers.*Remittances$/i, 'BOP-workers-remittances']]);
    const last12 = monthly.slice(-12);
    const sourceCountries = [
      ['Saudi Arabia', 'saudiArabia'], ['UAE', 'uae'], ['United Kingdom', 'uk'],
      ['United States', 'usa'], ['EU Countries', 'eu'], ['Other GCC Countries', 'otherGcc'],
    ].map(([country, field]) => {
      const complete = last12.length === 12 && consecutiveMonths(last12, 'date', { allowGaps: true })?.length === 12;
      const total = complete ? sumComplete(last12.map(row => row[field])) : null;
      return {
        country, value: total === null ? null : Math.round(total),
        period: { start: last12[0]?.date, end: last12.at(-1)?.date, expectedMonths: 12 },
        missingReason: total === null ? 'incomplete-trailing-12-months' : null,
        evidence: { derivation: 'sum', complete: last12.length === 12 && last12.every(row => row.evidence?.[field]), inputs: last12.map(row => row.evidence?.[field]).filter(Boolean) },
      };
    }).sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));

    if (monthly.length > 0) {
      await writeJson('remittances.json', {
        ...existing,
        monthly,
        reconciliation,
        sourceCountries,
        missingValuePolicy: 'Null means missing or suppressed; zero is an explicitly reported zero. Corridor totals require all 12 consecutive months. Selected corridors are not an exhaustive total.',
        ...acquisitionMetadata('SBP EasyData API', options),
        lastUpdated: today(),
        dataCoverage: `${monthly[0].date} – ${monthly.at(-1).date}`,
      });
      console.log(`  📊 ${monthly.length} months (${monthly[0].date} → ${monthly.at(-1).date})`);
      logResult('Remittances', 'updated', `${monthly.length} months`);
    } else {
      logResult('Remittances', 'failed', 'No data');
    }
  } catch (err) {
    console.error(`  ❌ ${err.message}`);
    logResult('Remittances', 'failed', err.message);
  }
}

async function updateInflation(apiKey, options = {}) {
  const fetchData = options.fetchSeries || fetchSeriesRequired;
  console.log(`\n📈 Updating Inflation data from ${options.officialFiles ? 'official SBP files' : 'SBP EasyData API'}...`);

  try {
    const existing = await readJson('inflation.json');
    const result = {
      ...existing,
      ...acquisitionMetadata('SBP EasyData API - Inflation Snapshot (Base: 2015-16)', options),
      lastUpdated: today(),
    };

    for (const [id, s] of Object.entries(INFLATION_SERIES)) {
      const rows = await fetchData(s.key, apiKey, fiveYearsAgo(), today());
      requireSourceUnit(rows, 'percent');
      const data = retainHistory(existing[id]?.data || [], monthlyApiRows(rows));
      result[id] = { name: s.name, seriesKey: s.key, data };
      console.log(`    ${s.name}: ${data.length} observations`);
    }

    await writeJson('inflation.json', result);
    logResult('Inflation', 'updated', `${Object.keys(INFLATION_SERIES).length} series`);
  } catch (err) {
    console.error(`  ❌ ${err.message}`);
    logResult('Inflation', 'failed', err.message);
  }
}

async function updatePublicFinance(apiKey, options = {}) {
  const fetchData = options.fetchSeries || fetchSeriesRequired;
  console.log(`\n🏛️ Updating Public Finance data from ${options.officialFiles ? 'official SBP files' : 'SBP EasyData API'}...`);

  try {
    const existing = await readJson('fiscal.json');
    if (await isDatasetHeld('fiscal', existing)) {
      logResult('Public Finance', 'skipped', 'withheld pending the recorded two-person review');
      return;
    }
    const pfResult = {};

    for (const [id, s] of Object.entries(PUBLIC_FINANCE_SERIES)) {
      const rows = await fetchData(s.key, apiKey, '2010-01-01', today());
      requireSourceUnit(rows, 'PKR million');
      const data = rows.map(r => {
          const dateStr = getDate(r);
          const year = parseInt(dateStr.substring(0, 4));
          if (rows.some(other => other !== r && other.date.slice(0, 4) === dateStr.slice(0, 4))) {
            throw new Error(`${s.key}: duplicate fiscal year`);
          }
          return { ...r, fy: 'FY' + String(year).slice(-2), value: getValue(r) };
        })
        .sort((a, b) => a.fy.localeCompare(b.fy));
      pfResult[id] = { name: s.name, seriesKey: s.key, data: retainHistory(existing.publicFinance?.[id]?.data || [], data, 'fy') };
      console.log(`    ${s.name}: ${data.length} observations`);
    }

    existing.publicFinance = pfResult;
    existing.lastUpdated = today();
    Object.assign(existing, acquisitionMetadata('SBP EasyData API - Summary of Public Finance + GDP Table', options));
    await writeJson('fiscal.json', existing);
    logResult('Public Finance', 'updated', `${Object.keys(PUBLIC_FINANCE_SERIES).length} series`);
  } catch (err) {
    console.error(`  ❌ ${err.message}`);
    logResult('Public Finance', 'failed', err.message);
  }
}

async function updateReserves(apiKey) {
  console.log('\n🏦 Updating Reserves data from SBP EasyData API...');

  try {
    const rows = await fetchSeriesRequired(RESERVES_SERIES_KEY, apiKey, fiveYearsAgo(), today());
    requireSourceUnit(rows, 'US$ million');
    const existing = await readJson('reserves.json');
    const incoming = monthlyApiRows(rows)
      .map(r => ({ ...r, date: getDate(r).substring(0, 7), sbp: r.value === null ? null : Math.round(getValue(r) * 10) / 10 }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const monthly = retainHistory(existing.monthly || [], incoming);

    const result = {
      ...existing,
      monthly,
      dataSource: 'SBP EasyData API - BOP BPM6 Summary (SBP Gross Reserves)',
      lastUpdated: today(),
      dataCoverage: monthly[0]?.date + ' to ' + monthly.at(-1)?.date,
    };
    await writeJson('reserves.json', result);
    logResult('Reserves', 'updated', `${monthly.length} monthly observations`);
  } catch (err) {
    console.error(`  ❌ ${err.message}`);
    logResult('Reserves', 'failed', err.message);
  }
}

async function updateMonetary(apiKey, options = {}) {
  const fetchData = options.fetchSeries || fetchSeriesRequired;
  console.log(`\n🏛️ Updating Monetary Sector data from ${options.officialFiles ? 'official SBP files' : 'SBP EasyData API'}...`);

  try {
    const existing = await readJson('monetary.json');
    const result = {
      ...existing,
      ...acquisitionMetadata('SBP EasyData API - Monetary & Financial Sector', options),
      lastUpdated: today(),
    };

    for (const [id, s] of Object.entries(MONETARY_SERIES)) {
      const rows = await fetchData(s.key, apiKey, fiveYearsAgo(), today());
      requireSourceUnit(rows, /_yoy$/.test(id) ? 'percent' : 'PKR million');
      const data = retainHistory(existing[id]?.data || [], monthlyApiRows(rows, { weekly: true }).map(row => ({ ...row, value: round2(row.value) })));
      result[id] = {
        name: s.name, seriesKey: s.key, aggregation: 'last-calendar-observation-in-month',
        ...(options.officialFiles && /_yoy$/.test(id) ? { methodology: 'Growth over exactly 52 weeks (364 days), calculated from the two archived weekly stock cells; not fiscal-year-to-date growth.' } : {}),
        data,
      };
      console.log(`    ${s.name}: ${data.length} monthly observations`);
    }

    await writeJson('monetary.json', result);
    logResult('Monetary', 'updated', `${Object.keys(MONETARY_SERIES).length} series`);
  } catch (err) {
    console.error(`  ❌ ${err.message}`);
    logResult('Monetary', 'failed', err.message);
  }
}

async function updateFdiMonthly(apiKey, options = {}) {
  const fetchData = options.fetchSeries || fetchSeriesRequired;
  console.log(`\n💰 Updating monthly FDI from ${options.officialFiles ? 'official SBP files' : 'SBP EasyData API'}...`);

  try {
    const existing = await readJson('fdi.json');
    if (await isDatasetHeld('fdi', existing)) {
      logResult('FDI Monthly', 'skipped', 'withheld pending the recorded two-person review');
      return;
    }
    const seriesData = {};

    for (const [field, s] of Object.entries(FDI_MONTHLY_SERIES)) {
      const rows = await fetchData(s.key, apiKey, fiveYearsAgo(), today());
      requireSourceUnit(rows, 'US$ million');
      seriesData[field] = rows;
      console.log(`    ${s.name}: ${seriesData[field].length} monthly observations`);
    }

    const incoming = mergeApiFields(seriesData, ['net_fdi', 'equity', 'debt']);
    const monthly = retainFieldHistory(existing.monthly || [], incoming, ['net_fdi', 'equity', 'debt']);
    const reconciliation = [];
    for (const row of monthly) {
      if ([row.net_fdi, row.equity, row.debt].every(value => typeof value === 'number')) {
        reconciliation.push({ date: row.date, ...assertReconciled('BOP FDI net = equity + debt', row.net_fdi, [row.equity, row.debt], { tolerance: 1 }) });
      } else {
        reconciliation.push({ date: row.date, check: 'BOP FDI net = equity + debt', result: 'not-comparable', reason: 'missing-components' });
      }
    }
    const { reconcileBopObservations } = await import('./parse-sbp-excel.mjs');
    reconciliation.push(...await reconcileBopObservations(incoming, [['net_fdi', /^Direct Investment in Pakistan$/i, 'BOP-net-FDI-in-Pakistan']]));
    const monthlyDataCoverage = monthly.length ? `${monthly[0].date} – ${monthly.at(-1).date}` : null;
    const coverageParts = [
      monthly.at(-1)?.date ? `monthly through ${monthly.at(-1).date}` : null,
      existing.sectorPeriod ? `sector ${existing.sectorPeriod}` : null,
      existing.countryPeriod ? `country ${existing.countryPeriod}` : null,
      existing.fytdComparison
        ? `summary ${existing.fytdComparison.current.label} ${existing.fytdComparison.period}`
        : null,
    ].filter(Boolean);

    const monthlyComparison = fdiMonthlyComparison(monthly, existing.monthlyComparison);

    await writeJson('fdi.json', {
      ...existing,
      monthly,
      monthlyReconciliation: reconciliation,
      monthlyComparison,
      sourceMode: options.officialFiles ? 'official-files' : 'api',
      monthlyDataSource: options.officialFiles ? 'SBP downloadable BOP BPM6 table' : 'SBP EasyData API - BOP BPM6',
      monthlySeries: FDI_MONTHLY_SERIES,
      monthlyDataCoverage,
      lastUpdated: today(),
      dataCoverage: coverageParts.join('; ') || existing.dataCoverage,
    });
    logResult('FDI Monthly', 'updated', `${monthly.length} monthly observations`);
  } catch (err) {
    console.error(`  ❌ ${err.message}`);
    logResult('FDI Monthly', 'failed', err.message);
  }
}

async function updateKpiSummary(apiKey) {
  console.log('\n📊 Updating KPI Summary (remittances only)...');

  try {
    const existing = await readJson('kpi-summary.json');
    const indicators = existing.indicators || existing;
    const indicatorList = Array.isArray(indicators) ? indicators : [];

    const remitTotal = monthlyApiRows(requireSourceUnit(await fetchSeriesRequired(SERIES.remittances_total, apiKey, fiveYearsAgo(), today()), 'US$ million'));

    // Only update remittances KPI — other KPIs kept as-is (manual update)
    const kpi = indicatorList.find(i => i.id === 'remittances');
    if (kpi) {
      const latest = getValue(remitTotal.at(-1));
      const prev = getValue(remitTotal.at(-2));
      const change = latest === null || prev === null ? null : (latest - prev) / 1000;
      kpi.value = latest === null ? null : Math.round((latest / 1000) * 10) / 10;
      kpi.change = change === null ? null : Math.round(change * 10) / 10;
      kpi.period = toYearMonth(getDate(remitTotal.at(-1)));
      const improving = change > 0;
      kpi.trend = change === null ? 'unavailable' : Math.abs(change) < 0.5 ? 'stable' : improving ? 'up' : 'down';
      kpi.status = remitTotal.at(-1).status;
      kpi.evidence = { ...remitTotal.at(-1).evidence, scale: 0.001, sourceUnit: 'US$ million', unit: 'US$ billion' };
    }

    const result = Array.isArray(existing) ? indicatorList : { ...existing, indicators: indicatorList, lastUpdated: today() };
    if (!Array.isArray(existing)) result.lastUpdated = today();
    await writeJson('kpi-summary.json', result);
    logResult('KPI Summary', 'updated', 'remittances KPI');
  } catch (err) {
    console.error(`  ❌ ${err.message}`);
    logResult('KPI Summary', 'failed', err.message);
  }
}

// ─── Guided Manual Entry ───

async function manualUpdate() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  console.log('\n📝 Guided Manual Data Entry');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('This helps you add new monthly data points to files');
  console.log('that cannot be fully automated via API.\n');

  const sections = [
    { name: 'Inflation (categories)', file: 'inflation.json', source: 'PBS: https://www.pbs.gov.pk/price-statistics' },
    { name: 'Trade (commodity breakdowns)', file: 'trade.json', source: 'PBS: https://www.pbs.gov.pk/content/external-trade-statistics' },
    { name: 'Fiscal (GDP, deficit, debt)', file: 'fiscal.json', source: 'MoF: https://www.finance.gov.pk' },
    { name: 'FDI (sector/country breakdown)', file: 'fdi.json', source: 'BoI: https://invest.gov.pk' },
    { name: 'Services (IT categories)', file: 'services.json', source: 'PSEB: https://pseb.org.pk' },
  ];

  for (const section of sections) {
    const answer = await askQuestion(rl, `\nUpdate ${section.name}? (y/n) `);
    if (answer.toLowerCase() !== 'y') {
      console.log(`  ⏭  Skipping ${section.name}`);
      continue;
    }

    console.log(`\n  📋 Source: ${section.source}`);
    console.log(`  📁 File: public/data/${section.file}`);

    if (section.file === 'fiscal.json') {
      await manualFiscalEntry(rl);
    } else if (section.file === 'inflation.json') {
      await manualInflationCategories(rl);
    } else {
      console.log(`  💡 Open the file in your editor and add new entries.`);
      console.log(`     The JSON structure is self-documenting — follow the existing pattern.`);
      await askQuestion(rl, `  Press Enter when done...`);
    }
  }

  rl.close();
}

async function manualFiscalEntry(rl) {
  console.log('\n  Add a new fiscal year entry:');
  const year = await askQuestion(rl, '  Fiscal Year (e.g. FY2027): ');
  if (!year) return;

  const gdpGrowth = sourceNumber(await askQuestion(rl, '  GDP Growth Rate (%): '));
  const gdpSize = sourceNumber(await askQuestion(rl, '  GDP Size (USD billions): '));
  const deficit = sourceNumber(await askQuestion(rl, '  Fiscal Deficit (% of GDP, enter as negative e.g. -6.5): '));
  const debtToGdp = sourceNumber(await askQuestion(rl, '  Debt-to-GDP Ratio (%): '));

  if (!gdpSize) {
    console.log('  ⏭  Skipping — no data entered');
    return;
  }

  try {
    const data = await readJson('fiscal.json');
    const existing = data.annual || data;
    const arr = Array.isArray(existing) ? existing : [];

    // Remove existing entry for same year if present
    const filtered = arr.filter(e => e.year !== year);
    filtered.push({ year, gdpGrowth, gdpSize, fiscalDeficit: deficit, debtToGdp });
    filtered.sort((a, b) => a.year.localeCompare(b.year));

    const output = Array.isArray(data) ? filtered : { ...data, annual: filtered };
    await writeJson('fiscal.json', output);
    console.log(`  ✅ Added ${year} fiscal data`);
  } catch (err) {
    console.error(`  ❌ ${err.message}`);
  }
}

async function manualInflationCategories(rl) {
  console.log('\n  Update inflation category breakdown (latest month):');
  const data = await readJson('inflation.json');
  const categories = data.categories || [];

  if (categories.length === 0) {
    console.log('  No existing categories found. Add them manually to the JSON file.');
    return;
  }

  console.log('  Current categories:');
  for (const cat of categories) {
    console.log(`    ${cat.category}: ${cat.rate}%`);
  }

  const update = await askQuestion(rl, '\n  Enter new rates? (y/n) ');
  if (update.toLowerCase() !== 'y') return;

  for (const cat of categories) {
    const newRate = await askQuestion(rl, `  ${cat.category} rate (% YoY, current: ${cat.rate}): `);
    if (newRate) cat.rate = sourceNumber(newRate);
  }

  await writeJson('inflation.json', data);
  console.log('  ✅ Inflation categories updated');
}

// ─── Main ───

async function main() {
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║  🇵🇰 Pakistan Economic Dashboard — Data Updater   ║');
  console.log('╚══════════════════════════════════════════════════╝');

  const args = process.argv.slice(2);
  const isManual = args.includes('--manual');
  const sectionFilter = args.find((a, i) => args[i - 1] === '--section');
  const officialFiles = args.includes('--official-files');
  const month = args[args.indexOf('--month') + 1];
  if (args.includes('--month') && (!officialFiles || !month || month.startsWith('--'))) throw new Error('--month requires --official-files and a YYYY-MM value');

  if (isManual) {
    throw new Error('Unverifiable guided manual ingestion is disabled. Use an official source artifact and an explicit parser.');
  }

  const apiKey = officialFiles ? null : getApiKey();
  const options = { officialFiles };
  if (officialFiles) {
    const { createOfficialFileSource } = await import('./update-official-files.mjs');
    options.fetchSeries = createOfficialFileSource({ month: args.includes('--month') ? month : undefined });
  }

  if (!officialFiles && !apiKey) {
    console.log(`
⚠️  No SBP API key found.

To use this script, get a free API key from SBP EasyData:

  1. Register at https://easydata.sbp.org.pk
  2. Go to My Account → API Key → Generate
  3. Create a .env file in the project root:

     SBP_API_KEY=your_api_key_here

  Or pass directly:  SBP_API_KEY=your_key npm run update-data

  Guided manual entry is disabled: every new observation requires an official source artifact.
`);
    process.exit(1);
  }

  console.log(officialFiles ? '\nUsing official downloadable files; SBP EasyData API is not called.' : '\n🔑 SBP API credentials loaded');
  console.log(`📅 Range: ${fiveYearsAgo()} → ${today()}`);
  if (sectionFilter) console.log(`🎯 Section: ${sectionFilter}`);

  const updaters = {
    remittances: updateRemittances,
    inflation: updateInflation,
    // Reserves handled by parse-sbp-excel.mjs (forex.pdf has weekly + banks + total)
    monetary: updateMonetary,
    fdi: updateFdiMonthly,
    publicFinance: updatePublicFinance,
    // KPI regenerated by parse-sbp-excel.mjs --kpi-only (after all data is fresh)
  };

  if (sectionFilter) {
    const fn = updaters[sectionFilter];
    if (!fn) {
      console.error(`\n❌ Unknown section: "${sectionFilter}". Available: ${Object.keys(updaters).join(', ')}`);
      process.exit(1);
    }
    await fn(apiKey, options);
  } else {
    // Run all updaters
    for (const [, fn] of Object.entries(updaters)) {
      await fn(apiKey, options);
    }
  }

  // ─── Summary ───
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log('║                  Update Summary                  ║');
  console.log('╚══════════════════════════════════════════════════╝');

  if (results.updated.length > 0) {
    console.log(`\n  ✅ Updated (${results.updated.length}):`);
    for (const r of results.updated) console.log(`     • ${r}`);
  }
  if (results.skipped.length > 0) {
    console.log(`\n  ⏭  Skipped (${results.skipped.length}):`);
    for (const r of results.skipped) console.log(`     • ${r}`);
  }
  if (results.failed.length > 0) {
    console.log(`\n  ❌ Failed (${results.failed.length}):`);
    for (const r of results.failed) console.log(`     • ${r}`);
  }

  console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  📝 The following data is updated from Excel/PDF files
     (via parse-sbp-excel.mjs / npm run update):

     • Reserves (forex.pdf)    → weekly, SBP + banks + total
     • Exchange Rates          → IBF_Arch.xls
     • Trade (imports/exports) → exp_import_BOP.xls
     • FDI (sector/country)    → Foreign_Dir.xls, Netinflow.xls
     • IT/Services exports     → ExportsImports-Goods.pdf + dt.xls (EBOPS)
     • Fiscal (GDP growth)     → GDP_table.xlsx

  🚀 To redeploy after updates:

     npm run deploy

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

  if (results.failed.length > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

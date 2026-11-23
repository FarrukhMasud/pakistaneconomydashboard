import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';
import { parsePdfTextItems } from './pdf-text.mjs';
import { captureSourceArtifact, recordSourceFailure } from './lib/source-evidence.mjs';
import {
  calendarDate, calendarMonthLabel, fiscalMonth, sourceNumber, sourceEvidence,
  excelCell, uniqueObservations, assertReconciled,
} from './lib/ingestion-validation.mjs';
import { parseFiscalYear, publicationStatus, forwardFill } from './lib/sheet-utils.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REMIT = 'TS_GP_BOP_WR_M.';
const CPI = 'TS_GP_PT_CPI_M.';
const M2 = 'TS_GP_BAM_M2_W.';
const PF = 'TS_GP_PF_SPF_Y.';
const FDI = 'TS_GP_BOP_BPM6SUM_M.';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function one(values, label) {
  if (values.length !== 1) throw new Error(`${label}: expected exactly one match, found ${values.length}`);
  return values[0];
}

function monthEnd(month) {
  calendarDate(month, { monthly: true });
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

function observation(date, value, unit, evidence, marker = '') {
  return {
    date, observationDate: date, value, unit, evidence,
    status: publicationStatus(marker), sourceStatus: marker || null,
    comments: null, missingReason: value === null ? 'source-unavailable' : null,
  };
}

function sheet(workbook, name) {
  return XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: null, range: 0 });
}

function cell(rows, name, receipt, row, column, scale = 1) {
  const rawValue = rows[row]?.[column] ?? null;
  const value = sourceNumber(rawValue);
  return {
    value: value * scale,
    evidence: sourceEvidence(receipt, {
      sheet: name, row: row + 1, column: column + 1, cell: `${excelCell(column)}${row + 1}`,
    }, { rawValue, ...(scale !== 1 ? { scale } : {}) }),
  };
}

function rowIndex(rows, pattern, width = 3) {
  return one(rows.flatMap((row, i) => row.slice(0, width).some(value => pattern.test(String(value ?? '').trim())) ? [i] : []), String(pattern));
}

function dateColumns(row) {
  return row.flatMap((raw, column) => {
    if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
      const date = XLSX.SSF.parse_date_code(raw);
      if (!date) throw new Error('Invalid Excel observation date');
      return [{ column, date: calendarDate(`${date.y}-${String(date.m).padStart(2, '0')}-${String(date.d).padStart(2, '0')}`), marker: '' }];
    }
    if (typeof raw === 'string' && /^[A-Za-z]{3,9}[- ]\d{2,4}(?:[RP]|\s*\([RP]\))?$/i.test(raw.trim())) {
      const marker = raw.trim().match(/([RP])\)?$/i)?.[1] || '';
      return [{ column, date: monthEnd(calendarMonthLabel(raw.trim().replace(/[RP]$/i, ''))), marker }];
    }
    if (/^FY\s*\d{2,4}(?:\s*\([RP]\))?$/i.test(String(raw ?? '').trim()) && parseFiscalYear(raw)) return [];
    if (raw !== null && raw !== undefined && String(raw).trim() && !['Country', 'Components'].includes(String(raw).trim())) {
      throw new Error(`Unrecognised source date header: ${raw}`);
    }
    return [];
  });
}

function latestTable(workbook, label, unit) {
  const tables = [];
  for (const name of workbook.SheetNames) {
    const rows = sheet(workbook, name);
    const headers = rows.flatMap((row, i) => row.some(value => String(value ?? '').trim() === label) ? [i] : []);
    if (!headers.length) continue;
    const header = one(headers, `${name} ${label} header`);
    if (!unit.test(rows.slice(0, header).flat().join(' '))) throw new Error(`${name}: unexpected source unit`);
    const columns = dateColumns(rows[header]);
    uniqueObservations(columns);
    if (!columns.length) throw new Error(`${name}: no dated source columns`);
    tables.push({ name, rows, columns, latest: columns.map(item => item.date).sort().at(-1) });
  }
  if (!tables.length) throw new Error(`No official ${label} table found`);
  const latest = tables.map(table => table.latest).sort().at(-1);
  return one(tables.filter(table => table.latest === latest), `latest ${label} table`);
}

export function parseRemittanceFile(workbook, receipt) {
  const { rows, name, columns, latest } = latestTable(workbook, 'Country', /Million US Dollars/i);
  const column = one(columns.filter(item => item.date === latest), 'latest remittance month');
  const fields = [
    ['WR0010', /^Total$/i], ['WR0020', /^USA$/i], ['WR0030', /^U\.K\.$/i],
    ['WR0040', /^Saudi Arabia$/i], ['WR0050', /^U\.A\.E\.$/i],
    ['WR0100', /^Other GCC Countries$/i], ['WR0150', /^EU Countries$/i],
  ];
  return Object.fromEntries(fields.map(([key, pattern]) => {
    const parsed = cell(rows, name, receipt, rowIndex(rows, pattern), column.column);
    return [REMIT + key, [observation(latest, parsed.value, 'US$ million', parsed.evidence, column.marker)]];
  }));
}

export function parseMonetaryFile(workbook, receipt, reserve = false) {
  const { rows, name, columns, latest } = latestTable(workbook, 'Components', /Stocks in Million Rupees/i);
  const byDate = new Map(columns.map(column => [column.date, column]));
  const months = [...new Set(columns.map(column => column.date.slice(0, 7)))].sort().slice(-2);
  const selected = months.map(month => [...columns].filter(column => column.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date)).at(-1));
  const fields = reserve ? [['TS_GP_BAM_RM_W.R000050', /^Reserve Money \(RM\)$/i]] : [
    [M2 + 'M000070', /^Broad Money \(M2\) \(A\+B\+C\)$/i, 'M000500'],
    [M2 + 'M000340', /^a\.\s*Credit to Private Sector\*?$/i, 'M000480'],
    [M2 + 'M000030', /^Total Deposits with Banks\d*$/i, 'M000490'],
    [M2 + 'M000080', /^Net Foreign Assets of the Banking System$/i],
    [M2 + 'M000150', /^a\.\s*Borrowings for Budgetary Support\d*$/i],
  ];
  if (!latest) throw new Error('Monetary archive has no current observation');
  const output = {};
  for (const [key, pattern, growthKey] of fields) {
    const row = rowIndex(rows, pattern);
    output[key] = selected.map(column => {
      const parsed = cell(rows, name, receipt, row, column.column);
      return observation(column.date, parsed.value, 'PKR million', parsed.evidence, column.marker);
    });
    if (growthKey) {
      output[M2 + growthKey] = selected.map(column => {
        const priorDate = new Date(Date.parse(`${column.date}T00:00:00Z`) - 364 * 86400000).toISOString().slice(0, 10);
        const priorColumn = byDate.get(priorDate);
        if (!priorColumn) throw new Error(`${key}: missing exact 52-week comparison at ${priorDate}`);
        const current = cell(rows, name, receipt, row, column.column);
        const prior = cell(rows, name, receipt, row, priorColumn.column);
        if (prior.value <= 0) throw new Error(`${key}: non-positive 52-week comparison`);
        return observation(column.date, (current.value / prior.value - 1) * 100, 'percent', {
          derivation: '52-week growth: (current / prior - 1) * 100',
          inputs: [current.evidence, prior.evidence],
        }, column.marker);
      });
    }
  }
  return output;
}

function pdfRows(items) {
  const rows = [];
  for (const item of [...items].filter(item => item.text.trim()).sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)) {
    const previous = rows.at(-1);
    if (previous?.page === item.page && Math.abs(previous.y - item.y) < 0.06) previous.items.push(item);
    else rows.push({ page: item.page, y: item.y, items: [item] });
  }
  return rows.map(row => ({ ...row, items: row.items.sort((a, b) => a.x - b.x), text: row.items.map(item => item.text.trim()).join(' ').replace(/\s+/g, ' ') }));
}

function pdfCell(item, receipt, scale = 1) {
  const value = sourceNumber(item.text);
  return {
    value: value * scale,
    evidence: sourceEvidence(receipt, { page: item.page, x: item.x, y: item.y }, { rawValue: item.text, ...(scale !== 1 ? { scale } : {}) }),
  };
}

export function parseInflationFile(items, receipt, month) {
  const rows = pdfRows(items);
  const title = one(rows.filter(row => /Table\s*7\s*\.\s*6\s*:\s*Inflation/i.test(row.text)
    && rows.some(section => section.page === row.page && /^Year\s*-\s*on\s*-\s*Year$/i.test(section.text))), 'inflation data table');
  const table = rows.filter(row => row.page === title.page && row.y > title.y);
  const start = one(table.filter(row => /^Year\s*-\s*on\s*-\s*Year$/i.test(row.text)), 'YoY section');
  const end = one(table.filter(row => /^12\s*-\s*Month Moving Average$/i.test(row.text)), 'moving-average section');
  const header = one(table.filter(row => row.y < start.y && /^National Urban Rural Urban Rural Urban Rural Urban Rural Urban Rural$/.test(row.text)), 'inflation geography headers');
  const groups = table.filter(row => row.y < start.y).map(row => row.text).join(' ').replace(/\s*-\s*/g, '-');
  if (!/CPI WPI/.test(groups) || !/SPI\*\*/.test(groups) || !/General Food Non-food/.test(groups)) throw new Error('Inflation measure headers changed');
  const matches = table.filter(row => row.y > start.y && row.y < end.y && /^[A-Za-z]{3}\s*-\s*\d{2}\b/.test(row.text))
    .filter(row => calendarMonthLabel(row.text.match(/^([A-Za-z]{3})\s*-\s*(\d{2})\b/)[0].replace(/\s/g, '')) === month);
  const row = one(matches, `YoY observations for ${month}`);
  const values = row.items.filter(item => item.x >= header.items[0].x);
  if (values.length !== 15) throw new Error('Inflation row must contain exactly 15 unsplit numeric cells');
  const fields = [['P00011516', 0], ['P00021516', 1], ['P00031516', 2], ['P00041516', 3], ['P00051516', 4], ['P00061516', 5], ['P00071516', 6], ['P00081516', 7], ['P00111516', 10]];
  return Object.fromEntries(fields.map(([key, column]) => {
    const parsed = pdfCell(values[column], receipt);
    return [CPI + key, [observation(monthEnd(month), parsed.value, 'percent', parsed.evidence)]];
  }));
}

export function parsePublicFinanceFile(items, receipt) {
  const rows = pdfRows(items);
  const title = one(rows.filter(row => /Consolidated Fiscal Operations \(Federal & Provincial\)/i.test(row.text)), 'consolidated finance table');
  const table = rows.filter(row => row.page === title.page);
  if (!table.some(row => /\(Billion Rupees\)/i.test(row.text))) throw new Error('Public finance source is not in billion rupees');
  const header = one(table.filter(row => /^Items(?: FY\d{2})+$/.test(row.text)), 'annual fiscal headers');
  const years = header.items.filter(item => /^FY\d{2}$/.test(item.text.trim())).map(item => parseFiscalYear(item.text));
  if (!years.length || years.some((year, i) => i && year <= years[i - 1])) throw new Error('Invalid fiscal year sequence');
  const values = pattern => {
    const row = one(table.filter(row => pattern.test(row.text)), String(pattern));
    const minimumX = (header.items[0].x + header.items[1].x) / 2;
    const cells = row.items.filter(item => item.x > minimumX && /^[\d(+-]/.test(item.text.trim()));
    if (cells.length !== years.length) throw new Error('Fiscal values do not match annual columns');
    return cells.map(item => pdfCell(item, receipt, 1000));
  };
  const fields = [
    ['SPF370000', /^Overall Budget Balance \(A-B\)/i], ['SPF450000', /^Primary Balance\b/i],
    ['SPF010000', /^A\. Total Revenue\b/i], ['SPF050000', /^\(1\) Tax Revenue\b/i],
    ['SPF090000', /^\(2\) Non-tax Revenue\b/i], ['SPF130000', /^B\. Total Expenditure\b/i],
    ['SPF170000', /^1\. Current expenditure\b/i], ['SPF250000', /^2 \(a\)\. Development Expenditure & net Lending\b/i],
  ];
  const output = Object.fromEntries(fields.map(([key, pattern]) => {
    const parsed = values(pattern).at(-1);
    return [PF + key, [observation(`${years.at(-1)}-06-30`, parsed.value, 'PKR million', parsed.evidence)]];
  }));
  const value = key => output[PF + key][0].value;
  assertReconciled('Fiscal revenue = tax + non-tax', value('SPF010000'), [value('SPF050000'), value('SPF090000')], { tolerance: 200 });
  assertReconciled('Fiscal expenditure = current + development and net lending', value('SPF130000'), [value('SPF170000'), value('SPF250000')], { tolerance: 200 });
  assertReconciled('Fiscal balance includes statistical discrepancy', value('SPF370000'), [value('SPF010000'), -value('SPF130000'), -values(/^2 \(b\)\. Statistical Discrepancy\b/i).at(-1).value], { tolerance: 200 });
  assertReconciled('Primary balance = fiscal balance + mark-up', value('SPF450000'), [value('SPF370000'), values(/^Of which: Mark-up Payments\b/i).at(-1).value], { tolerance: 200 });
  return output;
}

export function parseBopFdiFile(workbook, receipt) {
  const name = one(workbook.SheetNames.filter(name => /^BPM6_Summary$/.test(name)), 'BOP summary sheet');
  const rows = sheet(workbook, name);
  const header = rowIndex(rows, /^Items$/i, 1);
  if (!/Million US\$/.test(rows.slice(0, header).flat().join(' '))) throw new Error('BOP source unit changed');
  const periods = forwardFill(rows[header]);
  const columns = periods.flatMap((period, column) => /^[A-Za-z]{3}$/.test(period) && parseFiscalYear(rows[header + 1]?.[column])
    ? [{ column, date: monthEnd(fiscalMonth(period, parseFiscalYear(rows[header + 1][column]))), marker: rows[header + 1][column] }] : []);
  const latest = columns.map(column => column.date).sort().at(-1);
  const column = one(columns.filter(column => column.date === latest), 'latest BOP month');
  const net = rowIndex(rows, /^Direct Investment in Pakistan$/i, 1);
  if (!/^Equity and Investment Fund Shares/.test(rows[net + 1]?.[0]) || rows[net + 2]?.[0] !== 'Debt Instruments') throw new Error('BOP FDI component rows changed');
  const output = Object.fromEntries(['P00330', 'P00340', 'P00350'].map((key, index) => {
    const parsed = cell(rows, name, receipt, net + index, column.column);
    return [FDI + key, [observation(latest, parsed.value, 'US$ million', parsed.evidence, column.marker)]];
  }));
  assertReconciled('BOP FDI net = equity + debt', output[FDI + 'P00330'][0].value, [output[FDI + 'P00340'][0].value, output[FDI + 'P00350'][0].value], { tolerance: 1 });
  return output;
}

export function createOfficialFileSource({ month, fetchImpl = fetch, capture = captureSourceArtifact, failure = recordSourceFailure } = {}) {
  if (!month) {
    const now = new Date();
    month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  }
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Official file month must use YYYY-MM');
  calendarDate(month, { monthly: true });
  if (month >= new Date().toISOString().slice(0, 7)) throw new Error('Official file month must be a completed calendar month');
  const [year, number] = month.split('-');
  const urls = {
    'Homeremit_Arch.xlsx': 'https://www.sbp.org.pk/assets/document/Homeremit_Arch.xlsx',
    'BroadMoney_M2_Arch.xls': 'https://www.sbp.org.pk/assets/document/BroadMoney_M2_Arch.xls',
    'ReserveMoney_Arch.xls': 'https://www.sbp.org.pk/assets/document/ReserveMoney_Arch.xls',
    'Inflation_Monitor.pdf': `https://www.sbp.org.pk/assets/document/publications/Inflation_Monitor_-_${MONTHS[Number(number) - 1]}_${year}.pdf`,
    'MSB_SEP_2026_Chap10.pdf': 'https://www.sbp.org.pk/assets/documents/bulletin/MSB_SEP_2026_Chap10.pdf',
    'Balancepayment_BPM6.xls': 'https://www.sbp.org.pk/assets/document/Balancepayment_BPM6.xls',
  };
  const pending = new Map();
  async function load(key, parse) {
    if (!pending.has(key)) pending.set(key, (async () => {
      try {
        const response = await fetchImpl(urls[key], { signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = Buffer.from(await response.arrayBuffer());
        const signature = key.endsWith('.pdf') ? body.subarray(0, 5).toString('ascii') === '%PDF-'
          : key.endsWith('.xlsx') ? body.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
            : body.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
        if (!signature) throw new Error('Unexpected document signature (possibly an HTML error page)');
        const receipt = await capture({ sourceKey: key, sourceUrl: urls[key], responseUrl: response.url || urls[key], body, filename: key, contentType: response.headers.get('content-type'), parser: 'update-official-files.mjs' });
        const source = key.endsWith('.pdf') ? await parsePdfTextItems(resolve(root, 'public', 'source-evidence', basename(receipt.path))) : XLSX.read(body, { type: 'buffer' });
        return parse(source, receipt);
      } catch (error) {
        await failure(key, `Official file ingestion failed: ${error.message}`);
        throw new Error(`${key}: ${error.message}`, { cause: error });
      }
    })());
    return pending.get(key);
  }
  return async seriesKey => {
    let rows;
    if (seriesKey.startsWith(REMIT)) rows = await load('Homeremit_Arch.xlsx', parseRemittanceFile);
    else if (seriesKey.startsWith(CPI)) rows = await load('Inflation_Monitor.pdf', (items, receipt) => parseInflationFile(items, receipt, month));
    else if (seriesKey.startsWith(M2)) rows = await load('BroadMoney_M2_Arch.xls', parseMonetaryFile);
    else if (seriesKey === 'TS_GP_BAM_RM_W.R000050') rows = await load('ReserveMoney_Arch.xls', (workbook, receipt) => parseMonetaryFile(workbook, receipt, true));
    else if (seriesKey.startsWith(PF)) rows = await load('MSB_SEP_2026_Chap10.pdf', parsePublicFinanceFile);
    else if (seriesKey.startsWith(FDI)) rows = await load('Balancepayment_BPM6.xls', parseBopFdiFile);
    if (!rows?.[seriesKey]?.length) throw new Error(`No official file mapping for ${seriesKey}`);
    return rows[seriesKey];
  };
}

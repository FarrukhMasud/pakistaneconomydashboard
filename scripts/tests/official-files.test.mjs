import test from 'node:test';
import assert from 'node:assert/strict';
import XLSX from 'xlsx';
import {
  parseRemittanceFile, parseMonetaryFile, parseInflationFile,
  parsePublicFinanceFile, parseBopFdiFile, createOfficialFileSource,
} from '../update-official-files.mjs';
import { getDatasetFreshness, DATASETS } from '../data-catalog.mjs';
import { sourceNumber } from '../lib/ingestion-validation.mjs';
import { calculateEvidence } from '../lib/native-evidence.mjs';

const receipt = key => ({ artifactId: 'fixture', sourceKey: key, retrievedAt: '2026-11-23' });
const workbook = (rows, name = 'Table') => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return book;
};
const remittanceRows = () => [
  [null, 'Country-wise Workers Remittances'], [null, '(Million US Dollars)'],
  [null, 'Country', null, 'September-26', 'Oct-26R'],
  [null, 'Total', null, 90, 100], [null, 1, 'USA', 1, 0],
  [null, 2, 'U.K.', 2, 3], [null, 3, 'Saudi Arabia', 3, 4],
  [null, 4, 'U.A.E.', 4, 5], [null, 5, 'Other GCC Countries', 5, 6],
  [null, 6, 'EU Countries', 6, 7],
];

test('remittance files use the latest dated sheet, exact cells, source status and real zero', () => {
  const book = workbook(remittanceRows());
  book.Sheets.Table.F3 = { t: 's', v: 'FY27' };
  book.Sheets.Table.F4 = { t: 'n', v: 9999 };
  book.Sheets.Table['!ref'] = 'A1:F10';
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(remittanceRows().map(row => row.map(value => value === 'Oct-26R' ? 'Aug-26' : value))), 'Older');
  const result = parseRemittanceFile(book, receipt('Homeremit_Arch.xlsx'));
  const total = result['TS_GP_BOP_WR_M.WR0010'][0];
  assert.equal(total.value, 100);
  assert.equal(total.date, '2026-10-31');
  assert.equal(total.status, 'revised');
  assert.equal(total.evidence.locator.cell, 'E4');
  assert.equal(result['TS_GP_BOP_WR_M.WR0020'][0].value, 0);
  const bad = remittanceRows();
  bad[2][4] = 'Oct-26junk';
  assert.throws(() => parseRemittanceFile(workbook(bad), receipt('file')), /source date header/);
  bad[2][4] = 'Sep-26';
  assert.throws(() => parseRemittanceFile(workbook(bad), receipt('file')), /Duplicate/);
});

test('monetary files select last calendar samples and bind growth to the exact 52-week prior stock', () => {
  const serial = date => Date.parse(`${date}T00:00:00Z`) / 86400000 + 25569;
  const rows = [[], [null, '(Stocks in Million Rupees)'],
    [null, 'Components', null, ...['2025-10-31', '2025-11-14', '2026-10-23', '2026-10-30', '2026-11-13'].map(serial)],
    [null, 'Broad Money (M2) (A+B+C)', null, 100, 100, 105, 110, 120],
    [null, 'a. Credit to Private Sector*', null, 10, 10, 10, 11, 12],
    [null, 'Total Deposits with Banks1', null, 20, 20, 21, 22, 24],
    [null, 'Net Foreign Assets of the Banking System', null, 5, 5, 5, 5, 6],
    [null, 'a. Borrowings for Budgetary Support3', null, 10, 10, 10, 10, 10],
  ];
  const output = parseMonetaryFile(workbook(rows), receipt('BroadMoney_M2_Arch.xls'));
  const growth = output['TS_GP_BAM_M2_W.M000500'].at(-1);
  assert.deepEqual(output['TS_GP_BAM_M2_W.M000070'].map(row => row.date), ['2026-10-30', '2026-11-13']);
  assert.ok(Math.abs(growth.value - 20) < 1e-10);
  assert.equal(growth.evidence.inputs[1].locator.cell, 'E4');
  assert.equal(calculateEvidence(growth.evidence.derivation, [120, 100]), growth.value);
  assert.throws(() => calculateEvidence(growth.evidence.derivation, [120, 0]), /positive prior/);
  rows[2][4] = serial('2025-11-13');
  assert.throws(() => parseMonetaryFile(workbook(rows), receipt('file')), /missing exact 52-week/);
});

const pdfLine = (page, y, cells) => cells.map(([x, text]) => ({ page, y, x, text }));
function inflationItems() {
  return [
    ...pdfLine(1, 1, [[1, 'Table 7.6: Inflation (CPI, WPI, SPI, Core)']]),
    ...pdfLine(2, 1, [[1, 'Table 7.6: Inflation (CPI, WPI, SPI, Core)']]),
    ...pdfLine(2, 2, [[6, 'CPI'], [18, 'WPI'], [26, 'Core Inflation']]),
    ...pdfLine(2, 3, [[6, 'General'], [12, 'Food'], [15, 'Non - food'], [24, 'SPI**']]),
    ...pdfLine(2, 4, ['National', 'Urban', 'Rural', 'Urban', 'Rural', 'Urban', 'Rural', 'Urban', 'Rural', 'Urban', 'Rural'].map((value, i) => [6 + i * 2, value])),
    ...pdfLine(2, 6, [[1, 'Year - on - Year']]),
    ...pdfLine(2, 7, [[1, 'Oct-26'], ...[9.6, 9.5, 9.8, 7.8, 7.1, 10.6, 12.3, 13.8, 5.8, 18.5, 11.7, 7.8, 7.1, 8.5, 8.9].map((value, i) => [6 + i * 2, String(value)])]),
    ...pdfLine(2, 8, [[1, '12 - Month Moving Average']]),
    ...pdfLine(2, 9, [[1, 'Oct-26'], [6, '99']]),
  ];
}

test('inflation PDF resolves YoY rather than MoM, averages or table-of-contents text', () => {
  const items = inflationItems();
  const result = parseInflationFile(items, receipt('Inflation_Monitor.pdf'), '2026-10');
  assert.equal(result['TS_GP_PT_CPI_M.P00011516'][0].value, 9.6);
  assert.equal(result['TS_GP_PT_CPI_M.P00111516'][0].value, 11.7);
  assert.deepEqual(result['TS_GP_PT_CPI_M.P00011516'][0].evidence.locator, { page: 2, x: 6, y: 7 });
  assert.throws(() => parseInflationFile(items, receipt('file'), '2026-09'), /expected exactly one/);
  assert.throws(() => parseInflationFile(items.filter(item => !(item.y === 7 && item.x === 6)), receipt('file'), '2026-10'), /15 unsplit/);
});

function fiscalItems() {
  const labels = [
    ['A. Total Revenue(1+2)', '19,773.9'], ['(1) Tax Revenue', '14,219.1'],
    ['(2) Non-tax Revenue', '5,554.9'], ['B. Total Expenditure (1+2)', '23,940.5'],
    ['1. Current expenditure', '20,686.2'], ['Of which: Mark-up Payments', '6,947.6'],
    ['2 (a). Development Expenditure & net Lending', '3,254.2'],
    ['2 (b). Statistical Discrepancy', '(853.1)'], ['Overall Budget Balance (A-B)', '(3,313.4)'],
    ['Primary Balance', '3,634.2'],
  ];
  return [
    ...pdfLine(1, 1, [[1, 'Consolidated Fiscal Operations (Federal & Provincial)']]),
    ...pdfLine(1, 2, [[1, '(Billion Rupees)']]),
    ...pdfLine(1, 3, [[1, 'Items'], [10, 'FY25'], [20, 'FY26']]),
    ...labels.flatMap(([label, value], i) => pdfLine(1, i + 4, [[1, label], [10, '1.0'], [20, value]])),
  ];
}

test('annual public-finance PDF converts accounting negatives and billion rupees with reconciliations', () => {
  const items = fiscalItems();
  const result = parsePublicFinanceFile(items, receipt('MSB_SEP_2026_Chap10.pdf'));
  const balance = result['TS_GP_PF_SPF_Y.SPF370000'][0];
  assert.equal(balance.value, -3313400);
  assert.equal(balance.date, '2026-06-30');
  assert.equal(balance.evidence.scale, 1000);
  assert.equal(sourceNumber(balance.evidence.rawValue) * balance.evidence.scale, balance.value);
  for (const invalid of ['(1,23)', '(-1)', '(1.2', '1.2)']) assert.throws(() => sourceNumber(invalid), /Invalid numeric/);
  assert.throws(() => parsePublicFinanceFile(items.map(item => item.text === '19,773.9' ? { ...item, text: '30,000.0' } : item), receipt('file')), /reconciliation/);
});

test('BOP file chooses the latest single month, not cumulative or prior-year columns', () => {
  const rows = [['(Million US$)'], ['Items', 'Oct', 'Jul-Oct', null, 'Oct'],
    [null, 'FY26', 'FY26', 'FY27P', 'FY27P'],
    ['Direct Investment in Pakistan', 164, 764, 936, 216],
    ['Equity and Investment Fund Shares (including Reinvested Earnings)', 170, 827, 830, 181],
    ['Debt Instruments', -6, -63, 106, 35]];
  const result = parseBopFdiFile(workbook(rows, 'BPM6_Summary'), receipt('Balancepayment_BPM6.xls'));
  assert.equal(result['TS_GP_BOP_BPM6SUM_M.P00330'][0].value, 216);
  assert.equal(result['TS_GP_BOP_BPM6SUM_M.P00330'][0].status, 'provisional');
  rows[5][4] = 50;
  assert.throws(() => parseBopFdiFile(workbook(rows, 'BPM6_Summary'), receipt('file')), /reconciliation/);
});

test('official file fetching shares one download and rejects HTML without archiving it', async () => {
  let downloads = 0, captures = 0;
  const body = XLSX.write(workbook(remittanceRows()), { type: 'buffer', bookType: 'xlsx' });
  const fetchSeries = createOfficialFileSource({ month: '2026-10', fetchImpl: async () => { downloads++; return new Response(body); }, capture: async input => { captures++; return receipt(input.sourceKey); } });
  await Promise.all(['WR0010', 'WR0020'].map(key => fetchSeries(`TS_GP_BOP_WR_M.${key}`)));
  assert.equal(downloads, 1);
  assert.equal(captures, 1);
  let failed;
  const invalid = createOfficialFileSource({ month: '2026-10', fetchImpl: async () => new Response('<html>Blocked</html>'), capture: async () => { assert.fail('HTML must not be archived as Excel'); }, failure: async (...args) => { failed = args; } });
  await assert.rejects(invalid('TS_GP_BOP_WR_M.WR0010'), /document signature/);
  assert.equal(failed[0], 'Homeremit_Arch.xlsx');
});

test('file-mode source checks exclude historical failed API requests only when latest file evidence is complete', () => {
  const dataset = DATASETS.find(dataset => dataset.id === 'remittances');
  const data = { sourceMode: 'official-files', monthly: [
    { date: '2026-09', evidence: { total: receipt('TS_GP_BOP_WR_M.WR0010') } },
    { date: '2026-10', evidence: { total: receipt('Homeremit_Arch.xlsx') } },
  ] };
  const options = { now: new Date('2026-11-23'), checks: {
    'TS_GP_BOP_WR_M.WR0010': { status: 'failed' },
    'Homeremit_Arch.xlsx': { status: 'success', checkedAt: '2026-11-23' },
  } };
  assert.equal(getDatasetFreshness(dataset, data, options).sourceCheck, 'success');
  options.checks['Homeremit_Arch.xlsx'].status = 'failed';
  assert.equal(getDatasetFreshness(dataset, data, options).freshnessStatus, 'fetch-failed');
  data.monthly.at(-1).evidence.total = receipt('TS_GP_BOP_WR_M.WR0010');
  assert.throws(() => getDatasetFreshness(dataset, data, options), /not backed/);
});

import { periodEndDate, buildReleaseRow } from './lib/release-calendar.mjs';
import { officialDomain } from './lib/source-evidence.mjs';
import { officialFileSourceKeys } from './lib/dataset-validation.mjs';

export const LIVE_URL = 'https://economyofpakistan.com';

export const MAX_AGE_DAYS = {
  Weekly: 21,
  Monthly: 65,
  'Monthly (provisional)': 75,
  'Monthly/FYTD': 65,
  'Weekly/Monthly': 45,
  'Quarterly/Annual': 550,
  Annual: 550,
};

function observationAgeDays(value, now = new Date()) {
  const end = /^\d{4}$/.test(value || '') ? `${value}-12-31` : periodEndDate(value);
  if (!end) return null;
  const date = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor((now.getTime() - date.getTime()) / 86_400_000);
}

function explicitPublicationDate(data) {
  return data.publicationDate
    || data.sourcePublicationDate
    || data.publishedAt
    || null;
}

function verificationDate(data) {
  return data.verificationDate
    || data.lastChecked
    || data.lastVerified
    || null;
}

function fiscalPeriodEndDate(value) {
  const match = String(value || '').match(/jul(?:y)?[-–\s]+([a-z]+).*?fy\s*(\d{2,4})/i);
  if (!match) return null;

  const months = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
    jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  };
  const month = months[match[1].slice(0, 3).toLowerCase()];
  if (!month) return null;

  const rawFy = Number(match[2]);
  const fiscalYear = rawFy < 100 ? 2000 + rawFy : rawFy;
  const calendarYear = month >= 7 ? fiscalYear - 1 : fiscalYear;
  const end = new Date(Date.UTC(calendarYear, month, 0));
  return end.toISOString().slice(0, 10);
}

function fiscalYearEndDate(value) {
  const match = String(value || '').match(/fy\s*(\d{2,4})/i);
  if (!match) return null;
  const rawFy = Number(match[1]);
  const fiscalYear = rawFy < 100 ? 2000 + rawFy : rawFy;
  return `${fiscalYear}-06-30`;
}

function latestNumeric(series) {
  return [...(series?.data || [])].reverse().find(row => Number.isFinite(row.value)) || null;
}

export const DATASETS = [
  {
    id: 'reserves',
    sourceType: 'official-primary',
    label: 'Foreign Exchange Reserves',
    file: 'reserves.json',
    source: 'State Bank of Pakistan',
    sourceUrl: 'https://www.sbp.org.pk/assets/document/forex.pdf',
    sourceFile: 'forex.pdf',
    parser: 'parse-sbp-excel.mjs:updateReserves',
    cadence: 'Weekly',
    expectedLag: 'Usually published weekly; dashboard should advance after SBP updates forex.pdf.',
    critical: true,
    latest: data => data.weekly?.at(-1)?.date,
    observations: data => (data.weekly || []).map(row => row.date),
    releaseCalendarUrl: 'https://www.sbp.org.pk/ecodata/index2.asp',
  },
  {
    id: 'exchange-rates',
    sourceType: 'official-primary',
    label: 'Monthly Average Exchange Rates',
    file: 'exchange-rates.json',
    source: 'State Bank of Pakistan',
    sourceUrl: 'https://www.sbp.org.pk/assets/document/IBF_Arch.xls',
    sourceFile: 'IBF_Arch.xls',
    parser: 'parse-sbp-excel.mjs:updateExchangeRates',
    cadence: 'Monthly',
    expectedLag: 'Monthly archive usually updates after month-end. Daily/current SBP rates are not used in this monthly chart.',
    critical: true,
    latest: data => data.monthly?.at(-1)?.date,
    observations: data => (data.monthly || []).map(row => row.date),
    releaseCalendarUrl: 'https://www.sbp.org.pk/ecodata/index2.asp',
  },
  {
    id: 'remittances',
    fileSources: ['Homeremit_Arch.xlsx'],
    fileSourceUrl: 'https://www.sbp.org.pk/assets/document/Homeremit_Arch.xlsx',
    sourceType: 'official-primary',
    label: "Workers' Remittances",
    file: 'remittances.json',
    source: 'SBP EasyData API',
    sourceUrl: 'https://easydata.sbp.org.pk',
    apiSeries: ['TS_GP_BOP_WR_M.WR0010', 'TS_GP_BOP_WR_M.WR0020', 'TS_GP_BOP_WR_M.WR0030', 'TS_GP_BOP_WR_M.WR0040', 'TS_GP_BOP_WR_M.WR0050', 'TS_GP_BOP_WR_M.WR0100', 'TS_GP_BOP_WR_M.WR0150'],
    parser: 'update-data.mjs:updateRemittances',
    cadence: 'Monthly',
    expectedLag: 'Usually published monthly; April data is not expected until SBP releases the next workers remittance update.',
    critical: true,
    latest: data => data.monthly?.at(-1)?.date,
    observations: data => (data.monthly || []).map(row => row.date),
    releaseCalendarUrl: 'https://easydata.sbp.org.pk',
  },
  {
    id: 'trade',
    sourceType: 'official-primary',
    label: 'Trade in Goods',
    file: 'trade.json',
    source: 'State Bank of Pakistan',
    sourceUrl: 'https://www.sbp.org.pk/assets/document/exp_import_BOP_Arch.xls',
    sourceFile: 'exp_import_BOP_Arch.xls',
    parser: 'parse-sbp-excel.mjs:updateTrade',
    cadence: 'Monthly',
    expectedLag: 'Monthly BOP goods trade data.',
    critical: true,
    latest: data => data.monthly?.at(-1)?.date,
    observations: data => (data.monthly || []).map(row => row.date),
    releaseCalendarUrl: 'https://www.sbp.org.pk/ecodata/index2.asp',
  },
  {
    id: 'fdi',
    fileSources: ['Balancepayment_BPM6.xls', 'Netinflow.xls', 'NetinflowSummary.xls'],
    fileSourceUrl: 'https://www.sbp.org.pk/assets/document/Balancepayment_BPM6.xls',
    sourceType: 'official-primary',
    label: 'Foreign Direct Investment',
    file: 'fdi.json',
    source: 'State Bank of Pakistan',
    sourceUrl: 'https://archive.sbp.org.pk/ecodata/NetinflowSummary.xls',
    sourceFile: 'NetinflowSummary.xls',
    apiSeries: ['TS_GP_BOP_BPM6SUM_M.P00330', 'TS_GP_BOP_BPM6SUM_M.P00340', 'TS_GP_BOP_BPM6SUM_M.P00350'],
    parser: 'parse-sbp-excel.mjs:updateFdi + update-data.mjs:updateFdiMonthly',
    cadence: 'Monthly/FYTD',
    expectedLag: 'Monthly net FDI can lead the detailed sector, country, and FYTD workbooks.',
    critical: true,
    latest: data => data.monthly?.at(-1)?.date || data.sectorPeriod || data.fytdComparison?.current?.period || data.annual?.at(-1)?.year,
    latestDate: data => data.monthly?.at(-1)?.date
      || fiscalPeriodEndDate(data.sectorPeriod || `${data.fytdComparison?.period || ''} ${data.fytdComparison?.current?.label || ''}`),
    observations: data => (data.monthly || []).map(row => row.date),
    releaseCalendarUrl: 'https://www.sbp.org.pk/ecodata/index2.asp',
  },
  {
    id: 'services',
    sourceType: 'official-primary',
    label: 'IT & Services Trade',
    file: 'services.json',
    source: 'State Bank of Pakistan',
    sourceUrl: 'https://www.sbp.org.pk/assets/document/ExportsImports-Goods.pdf',
    sourceFile: 'ExportsImports-Goods.pdf',
    parser: 'parse-sbp-excel.mjs:updateServices + updateServicesHeadline',
    cadence: 'Monthly/FYTD',
    expectedLag: 'Headline IT and total-services data can lead the detailed EBOPS category and freelance breakdown.',
    critical: true,
    latest: data => data.itHeadline?.latestMonth || data.itMonthly?.latestMonth || data.dataCoverage,
    latestDate: data => data.itHeadline?.latestMonth
      || data.itMonthly?.latestMonth
      || fiscalPeriodEndDate(data.dataCoverage),
  },
  {
    id: 'inflation',
    fileSources: ['Inflation_Monitor.pdf'],
    fileSourceUrl: 'https://www.sbp.org.pk/our-operations/publications/inflation-monitor/369',
    sourceType: 'official-primary',
    label: 'Inflation',
    file: 'inflation.json',
    source: 'SBP EasyData API / PBS',
    sourceUrl: 'https://easydata.sbp.org.pk',
    apiSeries: ['TS_GP_PT_CPI_M.*'],
    parser: 'update-data.mjs:updateInflation',
    cadence: 'Monthly',
    expectedLag: 'Monthly CPI/WPI series sourced through SBP EasyData.',
    critical: true,
    latest: data => latestNumeric(data.national_cpi)?.date,
    observations: data => (data.national_cpi?.data || []).filter(row => Number.isFinite(row.value)).map(row => row.date),
    releaseCalendarUrl: 'https://www.pbs.gov.pk/advance-release-calendar',
  },
  {
    id: 'monetary',
    fileSources: ['BroadMoney_M2_Arch.xls', 'ReserveMoney_Arch.xls'],
    fileSourceUrl: 'https://www.sbp.org.pk/assets/document/BroadMoney_M2_Arch.xls',
    sourceType: 'official-primary',
    label: 'Monetary Sector',
    file: 'monetary.json',
    source: 'SBP EasyData API',
    sourceUrl: 'https://easydata.sbp.org.pk',
    apiSeries: ['TS_GP_BAM_M2_W.*', 'TS_GP_BAM_RM_W.*'],
    parser: 'update-data.mjs:updateMonetary',
    cadence: 'Weekly/Monthly',
    expectedLag: 'SBP monetary series include weekly/monthly observations depending on the indicator.',
    critical: true,
    latest: data => latestNumeric(data.m2)?.date || latestNumeric(data.reserve_money)?.date,
    observations: data => (data.m2?.data || data.reserve_money?.data || []).filter(row => Number.isFinite(row.value)).map(row => row.date),
    releaseCalendarUrl: 'https://easydata.sbp.org.pk',
  },
  {
    id: 'fiscal',
    fileSources: ['GDP_table.xlsx', 'MSB_SEP_2026_Chap10.pdf'],
    fileSourceUrl: 'https://www.sbp.org.pk/assets/documents/bulletin/MSB_SEP_2026_Chap10.pdf',
    sourceType: 'official-primary',
    label: 'Public Finance & GDP',
    file: 'fiscal.json',
    source: 'SBP EasyData API / SBP GDP table',
    sourceUrl: 'https://www.sbp.org.pk/assets/document/GDP_table.xlsx',
    sourceFile: 'GDP_table.xlsx',
    parser: 'parse-sbp-excel.mjs:updateGdpFiscal + update-data.mjs:updatePublicFinance',
    cadence: 'Quarterly/Annual',
    expectedLag: 'GDP/fiscal data is lower frequency than external-sector data.',
    critical: true,
    latest: data => [latestNumeric(data.publicFinance?.fiscal_balance)?.date, data.annual?.at(-1)?.year]
      .filter(Boolean).sort((a, b) => (fiscalYearEndDate(a) || a).localeCompare(fiscalYearEndDate(b) || b)).at(-1),
    latestDate: data => [latestNumeric(data.publicFinance?.fiscal_balance)?.date, data.annual?.at(-1)?.year]
      .filter(Boolean).map(value => fiscalYearEndDate(value) || value).sort().at(-1),
  },
  {
    id: 'fbr-tax',
    sourceType: 'official-primary',
    label: 'FBR Tax Collection',
    file: 'fbr-tax.json',
    source: 'Federal Board of Revenue (FBR)',
    sourceUrl: 'https://www.fbr.gov.pk',
    parser: 'manual-curation',
    cadence: 'Monthly (provisional)',
    expectedLag: 'FBR publishes provisional monthly net collection in a press release shortly after each month-end; figures are finalised later in the FBR Year Book.',
    critical: false,
    latest: data => data.fytd?.asOf || [...(data.monthly || [])].reverse().find(row => typeof row.net === 'number')?.date,
    observations: data => [
      ...(data.monthly || []).filter(row => typeof row.net === 'number').map(row => row.date),
      data.fytd?.asOf,
    ].filter(Boolean),
    published: explicitPublicationDate,
    releaseCalendarUrl: 'https://www.fbr.gov.pk',
  },
  {
    id: 'imf-tracker',
    sourceType: 'official-primary',
    label: 'IMF Program Tracker',
    file: 'imf-tracker.json',
    source: 'IMF / official program documents',
    sourceUrl: 'https://www.imf.org/en/Countries/PAK',
    parser: 'manual-curation',
    cadence: 'Event-driven',
    expectedLag: 'Update when IMF publishes Board decisions, press releases, staff reports, or official schedule changes.',
    critical: true,
    latest: data => data.observationDate
      || data.programScorecard?.asOf
      || [...(data.reviews || [])].reverse().find(review => review.status === 'completed')?.date,
    published: explicitPublicationDate,
    announcedNext: data => (data.upcomingDecision
      ? {
        date: data.upcomingDecision.date || null,
        dateText: data.upcomingDecision.dateText || null,
        note: [data.upcomingDecision.label, data.upcomingDecision.note].filter(Boolean).join(' — '),
      }
      : null),
    releaseCalendarUrl: 'https://www.imf.org/en/Countries/PAK',
  },
  {
    id: 'monetary-policy',
    sourceType: 'official-primary',
    label: 'SBP Policy Rate Tracker',
    file: 'monetary-policy.json',
    source: 'State Bank of Pakistan — Monetary Policy Committee',
    sourceUrl: 'https://www.sbp.org.pk/our-operations/monetary-policy',
    parser: 'manual-curation',
    cadence: 'Event-driven',
    expectedLag: 'Update after each SBP Monetary Policy Committee decision (roughly every 6 weeks).',
    critical: false,
    latest: data => data.observationDate || data.asOf,
    published: explicitPublicationDate,
    announcedNext: data => (data.nextMeeting
      ? {
        date: data.nextMeeting.date || null,
        dateText: data.nextMeeting.dateText || null,
        note: data.nextMeeting.note || null,
      }
      : null),
    releaseCalendarUrl: 'https://www.sbp.org.pk/m_policy/index.asp',
  },
  {
    id: 'circular-debt',
    sourceType: 'secondary-attributed',
    label: 'Power Circular Debt Tracker',
    file: 'circular-debt.json',
    source: 'Ministry of Energy / Power Division, IMF',
    sourceUrl: 'https://www.sbp.org.pk/assets/document/pakdebt.pdf',
    parser: 'manual-curation',
    cadence: 'Event-driven',
    expectedLag: 'Update when the Power Division / IMF publish new circular-debt figures (typically monthly/quarterly).',
    critical: false,
    latest: data => data.current?.asOf || data.observationDate,
  },
  {
    id: 'external-debt',
    sourceType: 'secondary-attributed',
    label: 'External Debt Repayment Tracker',
    file: 'external-debt.json',
    source: 'State Bank of Pakistan / IMF',
    sourceUrl: 'https://www.imf.org/en/Countries/PAK',
    parser: 'manual-curation',
    cadence: 'Event-driven',
    expectedLag: 'Update when SBP/MoF disclose revised external-debt servicing or stock figures.',
    critical: false,
    latest: data => data.observationDate || data.stock?.asOf,
    latestDate: data => data.observationDate || data.stock?.asOf,
    published: explicitPublicationDate,
  },
  {
    id: 'reserves-adequacy',
    sourceType: 'official-derived',
    label: 'Reserves Adequacy Tracker',
    file: 'reserves-adequacy.json',
    source: 'State Bank of Pakistan',
    sourceUrl: 'https://www.sbp.org.pk/assets/document/forex.pdf',
    parser: 'parse-sbp-excel.mjs:updateReservesAdequacyFromData',
    cadence: 'Weekly',
    expectedLag: 'Derived from the latest SBP weekly reserves and trailing 12 months of official SBP goods imports.',
    critical: false,
    latest: data => data.current?.asOf || data.observationDate,
  },
  {
    id: 'budget-federal',
    sourceType: 'official-primary',
    label: 'Federal Budget',
    file: 'budget-federal.json',
    source: 'Government of Pakistan, Finance Division — Budget in Brief',
    sourceUrl: 'https://www.finance.gov.pk',
    parser: 'manual-curation',
    cadence: 'Quarterly/Annual',
    expectedLag: 'Annual; the federal budget is presented each June for the July–June fiscal year. Update when the new budget is announced.',
    critical: false,
    latest: data => data.years?.[0]?.presented || data.lastUpdated,
  },
  {
    id: 'budget-provincial',
    sourceType: 'secondary-attributed',
    label: 'Provincial Budgets',
    file: 'budget-provincial.json',
    source: 'Provincial Finance Departments — Budget White Papers',
    sourceUrl: 'https://www.finance.gov.pk',
    parser: 'manual-curation',
    cadence: 'Quarterly/Annual',
    expectedLag: 'Annual; provincial budgets are presented each June for the July–June fiscal year. Update as each province announces.',
    critical: false,
    latest: data => data.lastUpdated,
  },
  {
    id: 'peer-comparison',
    sourceType: 'official-primary',
    label: 'Peer Economy Comparison',
    file: 'peer-comparison.json',
    source: 'World Bank Open Data API',
    sourceUrl: 'https://data.worldbank.org',
    parser: 'update-peer-comparison.mjs',
    cadence: 'Annual',
    expectedLag: 'World Bank WDI annual indicators update after national accounts and balance-of-payments releases; years can differ by country and indicator.',
    critical: false,
    latest: data => data.latestObservation || data.lastUpdated,
  },
  {
    id: 'economic-events',
    sourceType: 'official-primary',
    label: 'Official Economic Timeline',
    file: 'economic-events.json',
    source: 'IMF / SBP / Finance Division / NDMA',
    sourceUrl: 'https://www.imf.org/en/Countries/PAK',
    parser: 'manual-curation',
    cadence: 'Event-driven',
    expectedLag: 'Update when an official institution publishes a major macroeconomic event, program decision, survey, or policy decision.',
    critical: false,
    latest: data => data.latestObservation || data.events?.at(-1)?.date || data.lastUpdated,
  },
  {
    id: 'explainers',
    sourceType: 'official-primary',
    label: 'Learning Center Explainers',
    file: 'explainers.json',
    source: 'Official methodology pages',
    sourceUrl: 'https://www.sbp.org.pk/ecodata/index2.asp',
    parser: 'manual-curation',
    cadence: 'Event-driven',
    expectedLag: 'Update when dashboard terminology changes or official methodology pages change.',
    critical: false,
    latest: data => data.contentAsOf || data.lastUpdated,
  },
];

export const SOURCE_TIERS = {
  'official-primary': {
    label: 'Official primary',
    short: 'Official',
    tone: 'positive',
    description: 'Retrieved directly from an official institution. The source citation distinguishes the original issuer from an official institution redistributing its data.',
  },
  'official-derived': {
    label: 'Derived on this dashboard',
    short: 'Derived',
    tone: 'neutral',
    description: 'Computed here from official primary inputs. The formula is stated in the dataset’s methodology note.',
  },
  'secondary-attributed': {
    label: 'Secondary reporting',
    short: 'Press-sourced',
    tone: 'warning',
    description: 'Sourced from press reporting of official figures because no machine-readable official release exists yet. Treat as indicative until the issuing institution publishes.',
  },
};

function nestedSeries(dataset, data, now) {
  const results = [];
  const add = (id, label, observationDate, evidence, cadence = dataset.cadence, publicationStatus = 'not-stated') => {
    const age = observationAgeDays(observationDate, now);
    const limit = MAX_AGE_DAYS[cadence];
    results.push({
      id, label, observationDate: observationDate || null,
      verificationDate: evidence?.retrievedAt || null,
      sourceUrl: evidence?.sourceUrl || null,
      publicationStatus, evidence: evidence || null,
      status: !observationDate ? 'missing' : age != null && limit != null && age > limit ? 'overdue' : 'latest-available',
    });
  };
  const walk = (value, prefix = '') => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    for (const [key, item] of Object.entries(value)) {
      if (item && typeof item === 'object' && Array.isArray(item.data)) {
        const latest = [...item.data].filter(row => row.value != null).at(-1);
        add(`${prefix}${key}`, item.name || key, latest?.observationDate || latest?.date || fiscalYearEndDate(latest?.fy), latest?.evidence || item.evidence, dataset.cadence, latest?.status);
      } else if (key === 'publicFinance') walk(item, `${key}.`);
    }
  };
  walk(data);
  if (dataset.id === 'fiscal') {
    const latest = [...(data.annual || [])].reverse().find(row => Number.isFinite(row.gdpGrowth));
    add('gdp-growth', 'GDP growth', fiscalYearEndDate(latest?.year), latest?.evidence?.gdpGrowth, 'Annual', latest?.gdpGrowthStatus);
  }
  const fields = dataset.id === 'remittances'
    ? ['total', 'saudiArabia', 'uae', 'uk', 'usa', 'otherGcc', 'eu']
    : dataset.id === 'exchange-rates' ? ['USD', 'EUR', 'GBP', 'CNY'] : [];
  for (const field of fields) {
    const latest = [...(data.monthly || [])].reverse().find(row => Number.isFinite(row[field]));
    add(field, field, latest?.date, latest?.evidence?.[field] || latest?.evidence || null, 'Monthly', latest?.status);
  }
  if (data.itHeadline) add('it-headline', 'IT & Telecom headline', data.itHeadline.latestMonth, data.itHeadline.evidence, 'Monthly', data.itHeadline.status);
  if (data.itMonthly) add('it-detail', 'Detailed IT components', data.itMonthly.detailLatestMonth || data.itMonthly.latestMonth, data.itMonthly.evidence, 'Monthly');
  if (data.sectorPeriod) add('fdi-sectors', 'FDI sector breakdown', fiscalPeriodEndDate(data.sectorPeriod), data.sectorEvidence || data.sourceEvidence?.['Netinflow.xls'], 'Monthly');
  if (data.countryPeriod) add('country-breakdown', 'Country breakdown', fiscalPeriodEndDate(data.countryPeriod), data.countryEvidence || data.sourceEvidence?.['Netinflow.xls'], 'Monthly');
  if (data.exportCountryPeriod) add('export-countries', 'Export country breakdown', fiscalPeriodEndDate(data.exportCountryPeriod), data.sourceEvidence?.['Export_Receipts_by_all_Countries.xls'], 'Monthly');
  if (data.importCountryPeriod) add('import-countries', 'Import country breakdown', fiscalPeriodEndDate(data.importCountryPeriod), data.sourceEvidence?.['Import-Payments-by-All-Countries.xlsx'], 'Monthly');
  for (const indicator of data.indicators || []) {
    if (!Array.isArray(indicator.values)) continue;
    for (const row of indicator.values) add(`${indicator.id}.${row.countryCode}`, `${indicator.label}: ${row.countryName}`, row.year ? String(row.year) : null, row.evidence || indicator.evidence, 'Annual', row.status);
  }
  return results;
}

export function getDatasetFreshness(dataset, data, { now = new Date(), checks = {}, validation = null } = {}) {
  const publication = data.publication || { policy: 'official-only', status: 'published', reason: null };
  const withheld = publication.status === 'withheld';
  const latestObservation = withheld ? null : dataset.latest?.(data) || data.observationDate || null;
  const observationDate = withheld ? null : dataset.latestDate?.(data) || latestObservation;
  const publicationDate = dataset.published?.(data) || explicitPublicationDate(data);
  const maxAgeDays = MAX_AGE_DAYS[dataset.cadence];
  const observationAge = observationAgeDays(observationDate, now);
  const stale = maxAgeDays != null && observationAge != null && observationAge > maxAgeDays;
  const undated = maxAgeDays != null && observationAge == null;
  const reviewRequired = data.reviewRequired === true;
  // A data file may downgrade its own trust tier at runtime — the FBR dataset
  // does exactly this whenever the latest month is only available through press
  // reporting of provisional figures.
  const sourceType = withheld ? 'unavailable' : data.sourceType || data.fytd?.sourceType || dataset.sourceType || 'unverified';
  const evidence = data.evidence || data.sourceEvidence || data.publicationEvidence || null;
  const hasReceipt = value => {
    if (!value || typeof value !== 'object') return false;
    if (value.artifactId && /^[a-f0-9]{64}$/.test(value.sha256 || value.evidenceHash || '') && officialDomain(value.sourceUrl)) return true;
    return Object.values(value).some(hasReceipt);
  };
  const authenticity = withheld ? 'unavailable'
    : hasReceipt(evidence) && ['official-primary', 'official-derived'].includes(sourceType) ? sourceType : 'unverified';
  const fileSources = officialFileSourceKeys(dataset, data);
  const sourceKeys = new Set((fileSources || [dataset.sourceFile, ...(dataset.apiSeries || [])]).filter(Boolean)
    .flatMap(key => key.includes('*') ? Object.keys(checks).filter(candidate => candidate.startsWith(key.split('*')[0])) : [key]));
  const gatherEvidence = value => {
    if (!value || typeof value !== 'object') return;
    if (value.artifactId && value.sourceKey) sourceKeys.add(value.sourceKey);
    for (const item of Object.values(value)) gatherEvidence(item);
  };
  if (!fileSources) gatherEvidence(data);
  const keys = [...sourceKeys];
  const checkDates = keys.filter(key => checks[key]?.status === 'success').map(key => checks[key].checkedAt).filter(Boolean).sort();
  const verifiedAt = checkDates.at(-1) || verificationDate(data);
  const sourceFailed = keys.some(key => checks[key]?.status === 'failed');
  const release = buildReleaseRow({ dataset, data, freshness: { latestObservation, dashboardUpdated: data.lastUpdated, publicationDate }, now });
  const eventCheckAge = observationAgeDays(verifiedAt?.slice(0, 10), now);
  const eventCheckOverdue = dataset.cadence === 'Event-driven' && (eventCheckAge == null || eventCheckAge > 14);
  const freshnessStatus = withheld ? 'withheld' : sourceFailed ? 'fetch-failed'
    : !latestObservation ? 'missing'
    : stale || (release.status === 'overdue' && release.schedule === 'announced') || data.newerOfficialReleaseAvailable === true ? 'overdue'
    : undated || reviewRequired || eventCheckOverdue ? 'needs-review'
    : 'latest-available';
  const checkedValidation = withheld ? { status: 'pending', checkedAt: null, checks: [] }
    : validation || { status: 'pending', checkedAt: null, checks: [] };
  return {
    id: dataset.id,
    label: dataset.label,
    file: dataset.file,
    source: fileSources ? 'State Bank of Pakistan (official downloadable files)' : dataset.source,
    sourceUrl: fileSources ? dataset.fileSourceUrl : dataset.sourceUrl,
    sourceFile: fileSources?.[0] || dataset.sourceFile || null,
    sourceType,
    authenticity,
    publication,
    freshnessStatus,
    validation: checkedValidation,
    series: withheld ? [] : nestedSeries(dataset, data, now),
    evidence,
    expectedRelease: release.expectedRelease,
    releaseSchedule: release.schedule,
    releaseExpectation: release.status,
    sourceCheck: sourceFailed ? 'failed' : keys.length && keys.every(key => checks[key]?.status === 'success') ? 'success' : 'not-recorded',
    sourceLabel: data.sourceLabel || data.fytd?.sourceLabel || null,
    verifiedFrom: Array.isArray(data.verifiedFrom) ? data.verifiedFrom : null,
    apiSeries: fileSources ? null : dataset.apiSeries || null,
    parser: fileSources ? 'update-official-files.mjs' : dataset.parser,
    cadence: dataset.cadence,
    expectedLag: dataset.expectedLag,
    critical: dataset.critical,
    latestObservation,
    observationDate,
    publicationDate,
    verificationDate: verifiedAt,
    freshnessDate: observationDate !== latestObservation ? observationDate : null,
    dataCoverage: data.dataCoverage || null,
    dashboardUpdated: data.lastUpdated || null,
    reviewReason: data.reviewReason || null,
    status: withheld ? 'withheld' : freshnessStatus === 'latest-available' ? 'fresh' : 'needs-review',
  };
}

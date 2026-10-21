import { Bar } from 'react-chartjs-2';
import { useData } from '../hooks/useData';
import { COLORS, COLOR_LIST, formatCurrency, baseBarOptions } from '../utils/chartConfig';
import ChartCard from './ChartCard';
import SectionHeader from './SectionHeader';
import SummaryCard from './ui/SummaryCard';
import ExpandableTile from './ui/ExpandableTile';
import SeriesCoverageNote from './ui/SeriesCoverageNote';
import { LoadingCard, ErrorCard } from './ui/DataState';
import { pctChange, fmtUSD, buildYoYOverlay, formatMonthYear, deriveFiscalLabels, buildMonthlyComparisonFromSeries, preferNewerMonthlyComparison, isClosedFiscalPeriod } from '../utils/periodHelpers';
import { countryFlagPlugin, countryLabel } from '../utils/countryLabels';
import useI18n from '../i18n/useI18n';
import { fiscalYearEndDate } from '../utils/chartTimeRange';

export default function FdiSection() {
  const { t, tx } = useI18n();
  const { data, loading, error, retry, unavailable } = useData('fdi.json');

  if (loading) return <LoadingCard label="Loading FDI data…" />;
  if (error || !data) return <ErrorCard error={error} unavailable={unavailable} onRetry={retry} label="Could not load FDI data" />;

  const { annual = [], by_sector = [], by_country = [], fytdComparison, monthlyComparison: workbookMonthlyComparison, monthly = [], sectorPeriod, sectorPriorPeriod, lastUpdated: fdiLU } = data;

    // Latest full-year summary
    const latest = annual.at(-1);
    const prev = annual.length >= 2 ? annual[annual.length - 2] : null;
    const chg = pctChange(latest?.net_fdi, prev?.net_fdi);
    const fyLabels = deriveFiscalLabels(monthly.length ? monthly : null);

  // FYTD comparison
  const fytd = fytdComparison?.current ? fytdComparison : null;
  const comparison = preferNewerMonthlyComparison(
    workbookMonthlyComparison,
    buildMonthlyComparisonFromSeries(monthly, 'net_fdi'),
  );
  const monthlyComparison = comparison ? { ...comparison, current: comparison.current || {}, prior: comparison.prior || {} } : null;
  const fytdClosed = isClosedFiscalPeriod(fytd?.period);
  const fytdChg = fytd?.prior ? pctChange(fytd.current?.net_fdi, fytd.prior.net_fdi) : null;
  const latestMonthly = monthly.at(-1) || null;
  const latestMonthlyYear = latestMonthly ? Number(latestMonthly.date.slice(0, 4)) : null;
  const latestMonthlyMonth = latestMonthly?.date.slice(5, 7);
  const yearAgoMonthly = latestMonthly
    ? monthly.find((row) => row.date === `${latestMonthlyYear - 1}-${latestMonthlyMonth}`)
    : null;
  const latestMonthlyChg = yearAgoMonthly
    ? pctChange(latestMonthly.net_fdi, yearAgoMonthly.net_fdi)
    : null;
  const positiveCountries = by_country.filter((d) => d.amount > 0 && d.country !== 'Others');
  const positiveCountryTotal = positiveCountries.reduce((sum, d) => sum + d.amount, 0);
  const topCountry = positiveCountries.reduce((top, d) => (!top || d.amount > top.amount ? d : top), null);
  const topSector = by_sector.filter((d) => d.amount > 0).reduce((top, d) => (!top || d.amount > top.amount ? d : top), null);
  const countryOutflow = by_country.reduce((min, d) => (!min || d.amount < min.amount ? d : min), null);
  const sectorOutflow = by_sector.reduce((min, d) => (!min || d.amount < min.amount ? d : min), null);
  const concentrationShare = topCountry && positiveCountryTotal
    ? Math.round((topCountry.amount / positiveCountryTotal) * 100)
    : null;
  const fytdDelta = Number.isFinite(fytd?.current?.net_fdi) && Number.isFinite(fytd?.prior?.net_fdi) ? fytd.current.net_fdi - fytd.prior.net_fdi : null;

  // ── Chart 1: Annual Net FDI (full fiscal years only) ──
  const annualBarData = {
    labels: annual.map((d) => d.year),
    datasets: [{
      label: 'Net FDI (USD M)',
      valueField: 'net_fdi',
      data: annual.map((d) => d.net_fdi),
      backgroundColor: COLORS.teal,
      borderColor: COLORS.teal,
      borderWidth: 1,
      borderRadius: 4,
    }],
  };

  const annualBarOptions = {
    ...baseBarOptions,
    plugins: { ...baseBarOptions.plugins, legend: { display: false } },
    scales: {
      ...baseBarOptions.scales,
      y: { ...baseBarOptions.scales.y, title: { display: true, text: 'USD Millions', color: COLORS.text } },
    },
  };

  // ── Chart 1b: Latest monthly FDI comparison ──
  const monthlyBarData = monthlyComparison ? {
    labels: [
      `${monthlyComparison.month} ${monthlyComparison.prior.label}`,
      `${monthlyComparison.month} ${monthlyComparison.current.label}`,
    ],
    datasets: [
      {
        label: 'Net FDI',
        valueField: 'net_fdi',
        data: [monthlyComparison.prior.net_fdi, monthlyComparison.current.net_fdi],
        backgroundColor: [COLORS.blue, COLORS.teal],
        borderRadius: 4,
      },
      ...(monthlyComparison.prior.inflow != null || monthlyComparison.current.inflow != null ? [{
        label: 'Gross Inflow',
        valueField: 'inflow',
        data: [monthlyComparison.prior.inflow, monthlyComparison.current.inflow],
        backgroundColor: 'rgba(66, 165, 245, 0.35)',
        borderRadius: 4,
      }] : []),
      ...(monthlyComparison.prior.outflow != null || monthlyComparison.current.outflow != null ? [{
        label: 'Outflow',
        valueField: 'outflow',
        data: [monthlyComparison.prior.outflow, monthlyComparison.current.outflow],
        backgroundColor: 'rgba(239, 83, 80, 0.45)',
        borderRadius: 4,
      }] : []),
    ],
  } : null;

  const monthlyBarOptions = {
    ...baseBarOptions,
    plugins: {
      ...baseBarOptions.plugins,
      tooltip: {
        ...baseBarOptions.plugins?.tooltip,
        callbacks: { label: (ctx) => `${ctx.dataset.label}: ${Number.isFinite(ctx.raw) ? formatCurrency(ctx.raw * 1e6) : 'Unavailable'}` },
      },
    },
    scales: {
      ...baseBarOptions.scales,
      y: { ...baseBarOptions.scales.y, title: { display: true, text: 'USD Millions', color: COLORS.text } },
    },
  };

  // ── Chart 1c: Monthly net FDI time series ──
  const monthlyLabels = monthly.map((d) => formatMonthYear(d.date));
  const monthlyTickInterval = Math.max(1, Math.floor(monthlyLabels.length / 12));
  const monthlyTickCallback = (_val, idx) => (idx % monthlyTickInterval === 0 || idx === monthlyLabels.length - 1 ? monthlyLabels[idx] : '');
  const { priorData: monthlyPrior, priorLabel: monthlyPriorLabel } = buildYoYOverlay(monthly, 'net_fdi');
  const monthlyFdiData = monthly.length ? {
    labels: monthlyLabels,
    datasets: [
      {
        label: 'Net FDI',
        valueField: 'net_fdi',
        data: monthly.map((d) => d.net_fdi),
        backgroundColor: monthly.map((d) => d.net_fdi >= 0 ? COLORS.teal : COLORS.coral),
        borderColor: monthly.map((d) => d.net_fdi >= 0 ? COLORS.teal : COLORS.coral),
        borderWidth: 1,
        borderRadius: 3,
        order: 1,
      },
      {
        label: monthlyPriorLabel || 'Same month previous year',
        valueField: 'net_fdi',
        isComparison: true,
        data: monthlyPrior,
        type: 'line',
        borderColor: COLORS.amber,
        backgroundColor: COLORS.amber,
        borderWidth: 3,
        borderDash: [6, 3],
        pointRadius: 2,
        pointHoverRadius: 5,
        fill: false,
        spanGaps: true,
        order: -10,
      },
    ],
  } : null;

  const monthlyFdiOptions = {
    ...baseBarOptions,
    scales: {
      ...baseBarOptions.scales,
      x: { ...baseBarOptions.scales.x, ticks: { ...baseBarOptions.scales.x.ticks, callback: monthlyTickCallback } },
      y: {
        ...baseBarOptions.scales.y,
        beginAtZero: false,
        title: { display: true, text: 'USD Millions', color: COLORS.text },
      },
    },
    plugins: {
      ...baseBarOptions.plugins,
      tooltip: {
        ...baseBarOptions.plugins?.tooltip,
        callbacks: { label: (ctx) => `${ctx.dataset.label}: ${formatCurrency(ctx.raw * 1e6)}` },
      },
    },
  };

  // ── Chart 2: Inflow vs Outflow ──
  const flowYears = annual.filter(d => Number.isFinite(d.inflow) && Number.isFinite(d.outflow));
  const flowBarData = {
    labels: flowYears.map(d => d.year),
    datasets: [
      { label: 'Inflow', valueField: 'inflow', data: flowYears.map(d => d.inflow), backgroundColor: COLORS.teal, borderRadius: 4 },
      { label: 'Outflow', valueField: 'outflow', data: flowYears.map(d => d.outflow), backgroundColor: COLORS.coral, borderRadius: 4 },
    ],
  };

  const flowBarOptions = {
    ...baseBarOptions,
    plugins: { ...baseBarOptions.plugins },
    scales: {
      ...baseBarOptions.scales,
      y: { ...baseBarOptions.scales.y, title: { display: true, text: 'USD Millions', color: COLORS.text } },
    },
  };

  // ── Chart 3: FDI by Sector — diverging horizontal bar ──
  const sectorChartData = {
    labels: by_sector.map((d) => d.sector),
    datasets: [{
      label: sectorPeriod || 'Current FYTD',
      data: by_sector.map((d) => d.amount),
      backgroundColor: by_sector.map((d) => d.amount >= 0 ? COLORS.teal : COLORS.coral),
      borderRadius: 4,
    }],
  };
  if (by_sector.some(d => d.priorAmount != null)) {
    sectorChartData.datasets.push({
      label: sectorPriorPeriod || 'Prior FYTD',
      data: by_sector.map((d) => d.priorAmount ?? null),
      backgroundColor: by_sector.map((d) => d.priorAmount >= 0 ? 'rgba(45, 212, 191, 0.35)' : 'rgba(255, 107, 107, 0.35)'),
      borderRadius: 4,
    });
  }

  const sectorOptions = {
    ...baseBarOptions,
    indexAxis: 'y',
    plugins: {
      ...baseBarOptions.plugins,
      tooltip: {
        ...baseBarOptions.plugins?.tooltip,
        callbacks: {
          label: (ctx) => {
            const val = ctx.raw;
            const prefix = val < 0 ? 'Disinvestment' : 'Net FDI';
            return `${ctx.dataset.label} — ${prefix}: ${formatCurrency(Math.abs(val) * 1e6)}`;
          },
        },
      },
    },
    scales: {
      x: { ...baseBarOptions.scales.y, title: { display: true, text: 'USD Millions (negative = disinvestment)', color: COLORS.text } },
      y: {
        ...baseBarOptions.scales.x,
        grid: { display: false },
        ticks: { ...baseBarOptions.scales.x.ticks, padding: 24 },
      },
    },
  };

  // ── Chart 4: FDI by Country — diverging horizontal bar ──
  const countryBarData = {
    labels: by_country.map((d) => countryLabel(d.country)),
    datasets: [{
      label: data.countryPeriod || 'Current FYTD',
      data: by_country.map((d) => d.amount),
      backgroundColor: by_country.map((d) => d.amount >= 0 ? COLOR_LIST[0] : COLORS.coral),
      borderRadius: 4,
    }],
  };
  if (by_country.some(d => d.priorAmount != null)) {
    countryBarData.datasets.push({
      label: data.countryPriorPeriod || 'Prior FYTD',
      data: by_country.map((d) => d.priorAmount ?? null),
      backgroundColor: by_country.map((d) => d.priorAmount >= 0 ? 'rgba(45, 212, 191, 0.35)' : 'rgba(255, 107, 107, 0.35)'),
      borderRadius: 4,
    });
  }

  const countryBarOptions = {
    ...baseBarOptions,
    indexAxis: 'y',
    plugins: {
      ...baseBarOptions.plugins,
      tooltip: {
        ...baseBarOptions.plugins?.tooltip,
        callbacks: { label: (ctx) => `${ctx.dataset.label}: ${formatCurrency(ctx.raw * 1e6)}` },
      },
    },
    scales: {
      x: { ...baseBarOptions.scales.y, title: { display: true, text: 'USD Millions', color: COLORS.text } },
      y: {
        ...baseBarOptions.scales.x,
        grid: { display: false },
        ticks: { ...baseBarOptions.scales.x.ticks, autoSkip: false, padding: 24 },
      },
    },
  };

  return (
    <section className="fade-in">
      <SectionHeader
        title="Foreign Direct Investment"
        datasetId="fdi"
        description="FDI measures long-term international investment into Pakistan. Unlike portfolio flows, FDI involves lasting ownership interest (≥10% stake) — bringing capital, technology transfer, and jobs. CPEC-era power and infrastructure projects drove FDI to $2.8B (FY2018), but declining since. Key concerns include high concentration in a few source countries, disinvestment in some sectors, and limited diversification beyond power and energy."
        sourceLinks={[
          { label: 'Board of Investment', url: 'https://invest.gov.pk' },
          { label: 'SBP FDI Data', url: 'https://www.sbp.org.pk/ecodata/index2.asp' },
        ]}
      />

      <SeriesCoverageNote
        items={[
          { label: tx('Monthly net FDI'), period: formatMonthYear(latestMonthly?.date), source: 'SBP EasyData' },
          { label: tx('Sector breakdown'), period: sectorPeriod, source: 'SBP detailed workbook' },
          { label: tx('Country breakdown'), period: data.countryPeriod, source: 'SBP detailed workbook' },
        ]}
      />

      <div className="summary-pair">
        {latest && <SummaryCard
          title={`${latest.year}${latest.status ? ` (${latest.status[0].toUpperCase()})` : ''} — Annual FDI`}
          accent={COLORS.teal}
          items={[
            { label: 'Net FDI', value: fmtUSD(latest.net_fdi), sub: chg.pct != null ? `${chg.pct > 0 ? '+' : ''}${chg.pct}% vs ${prev.year}` : '', direction: chg.direction, sentiment: chg.direction === 'up' ? 'positive' : chg.direction === 'down' ? 'negative' : 'neutral', color: COLORS.teal },
            ...(Number.isFinite(latest.inflow) ? [{ label: 'Gross Inflow', value: fmtUSD(latest.inflow), color: COLORS.blue }] : []),
            ...(Number.isFinite(latest.outflow) ? [{ label: 'Outflow', value: fmtUSD(latest.outflow), color: COLORS.coral }] : []),
          ]}
          footnote={`Source: SBP / Board of Investment${latest.status === 'revised' ? ' · Revised figures' : ''}`}
        />}
        {fytd && (
          <SummaryCard
            title={`${fytd.current.label} (${fytd.period}) — ${fytdClosed ? 'Full year' : 'Fiscal YTD'}`}
            accent={COLORS.blue}
            items={[
              { label: 'Net FDI', value: fmtUSD(fytd.current.net_fdi), sub: fytdChg?.pct != null ? `${fytdChg.pct > 0 ? '+' : ''}${fytdChg.pct}% vs ${fytd.prior.label}` : '', direction: fytdChg?.direction || 'unavailable', sentiment: fytdChg?.direction === 'up' ? 'positive' : fytdChg?.direction === 'down' ? 'negative' : 'neutral', color: COLORS.teal },
              ...(Number.isFinite(fytd.current.inflow) ? [{ label: 'Gross Inflow', value: fmtUSD(fytd.current.inflow), color: COLORS.blue }] : []),
              ...(Number.isFinite(fytd.current.outflow) ? [{ label: 'Outflow', value: fmtUSD(fytd.current.outflow), color: COLORS.coral }] : []),
            ]}
            footnote={`Detailed SBP summary is currently through ${fytd.period}; monthly net FDI is available through ${formatMonthYear(latestMonthly?.date)}. ${Number.isFinite(fytd.prior?.net_fdi) ? `Prior: ${fytd.prior.label} ${fytd.period} $${Math.round(fytd.prior.net_fdi)}M` : t('trust.changeUnavailable', 'Comparison unavailable')}`}
          />
        )}
      </div>

      <div className="insight-grid fdi-insights">
        {latestMonthly && (
          <ExpandableTile
            className="insight-card insight-card--hero"
            title="Latest monthly FDI"
            subtitle={formatMonthYear(latestMonthly.date)}
            details={(
              <div className="tile-detail-list">
                <div className="tile-detail-row"><span>{tx("Net FDI")}</span><strong>{fmtUSD(latestMonthly.net_fdi)}</strong></div>
                <div className="tile-detail-row"><span>{tx("Equity & reinvested earnings")}</span><strong>{fmtUSD(latestMonthly.equity)}</strong></div>
                <div className="tile-detail-row"><span>{tx("Debt instruments")}</span><strong>{fmtUSD(latestMonthly.debt)}</strong></div>
                {yearAgoMonthly && <div className="tile-detail-row"><span>{tx("Same month last year")}</span><strong>{fmtUSD(yearAgoMonthly.net_fdi)}</strong></div>}
              </div>
            )}
          >
            <span className="insight-kicker">Latest monthly FDI</span>
            <strong>{fmtUSD(latestMonthly.net_fdi)}</strong>
            <p>
              {formatMonthYear(latestMonthly.date)}
              {latestMonthlyChg?.pct != null
                ? `, ${latestMonthlyChg.pct >= 0 ? '+' : ''}${latestMonthlyChg.pct}% vs a year ago`
                : ''}
            </p>
          </ExpandableTile>
        )}
        {fytd && (
          <ExpandableTile
            className="insight-card"
            title="Latest SBP FDI pulse"
            subtitle={`${fytd.current.label} ${fytd.period}`}
            details={(
              <div className="tile-detail-list">
                <div className="tile-detail-row"><span>{tx("Net FDI")}</span><strong>{fmtUSD(fytd.current.net_fdi)}</strong></div>
                <div className="tile-detail-row"><span>{tx("Gross inflow")}</span><strong>{fmtUSD(fytd.current.inflow)}</strong></div>
                <div className="tile-detail-row"><span>{tx("Outflow")}</span><strong>{fmtUSD(fytd.current.outflow)}</strong></div>
                {fytdDelta != null && <div className="tile-detail-row"><span>{tx("YoY change")}</span><strong>{fytdDelta >= 0 ? '+' : ''}{fmtUSD(fytdDelta)} ({fytdChg?.pct >= 0 ? '+' : ''}{fytdChg?.pct}%)</strong></div>}
              </div>
            )}
          >
            <span className="insight-kicker">Latest SBP FDI pulse</span>
            <strong>{fmtUSD(fytd.current.net_fdi)}</strong>
            <p>
              {fytd.current.label} {fytd.period} net FDI
              {fytdDelta != null && fytdChg?.pct != null
                ? `, ${fytdDelta >= 0 ? '+' : ''}${fmtUSD(fytdDelta)} (${fytdChg.pct >= 0 ? '+' : ''}${fytdChg.pct}%) vs ${fytd.prior.label}`
                : ''}
            </p>
          </ExpandableTile>
        )}
        {topSector && (
          <ExpandableTile
            className="insight-card"
            title="Strongest FDI sector"
            subtitle={sectorPeriod}
            details={(
              <div className="tile-detail-list">
                <div className="tile-detail-row"><span>{tx("Sector")}</span><strong>{topSector.sector}</strong></div>
                <div className="tile-detail-row"><span>{tx("Net FDI")}</span><strong>{fmtUSD(topSector.amount)}</strong></div>
                <div className="tile-detail-row"><span>{tx("Inflow")}</span><strong>{fmtUSD(topSector.inflow)}</strong></div>
                <div className="tile-detail-row"><span>{tx("Outflow")}</span><strong>{fmtUSD(topSector.outflow)}</strong></div>
              </div>
            )}
          >
            <span className="insight-kicker">{tx("Strongest sector")}</span>
            <strong>{topSector.sector}</strong>
            <p>{fmtUSD(topSector.amount)} net inflow in {sectorPeriod}</p>
          </ExpandableTile>
        )}
        {topCountry && (
          <ExpandableTile
            className="insight-card"
            title="Top FDI source country"
            subtitle={data.countryPeriod}
            details={(
              <div className="tile-detail-list">
                <div className="tile-detail-row"><span>{tx("Country")}</span><strong>{countryLabel(topCountry.country)}</strong></div>
                <div className="tile-detail-row"><span>{tx("Net FDI")}</span><strong>{fmtUSD(topCountry.amount)}</strong></div>
                {concentrationShare != null && <div className="tile-detail-row"><span>{tx("Share of named positive inflows")}</span><strong>{concentrationShare}%</strong></div>}
                {topCountry.priorAmount != null && <div className="tile-detail-row"><span>{tx("Prior period")}</span><strong>{fmtUSD(topCountry.priorAmount)}</strong></div>}
              </div>
            )}
          >
            <span className="insight-kicker">{tx("Top source country")}</span>
            <strong>{countryLabel(topCountry.country)}</strong>
            <p>
              {fmtUSD(topCountry.amount)} net inflow
              {concentrationShare != null ? ` (${concentrationShare}% of positive named-country inflows)` : ''}
            </p>
          </ExpandableTile>
        )}
        {(countryOutflow?.amount < 0 || sectorOutflow?.amount < 0) && (
          <ExpandableTile
            className="insight-card insight-card--risk"
            title="FDI disinvestment watchlist"
            subtitle={sectorPeriod}
            details={(
              <div className="tile-detail-list">
                {countryOutflow?.amount < 0 && <div className="tile-detail-row"><span>{tx("Largest country outflow")}</span><strong>{countryLabel(countryOutflow.country)} {fmtUSD(countryOutflow.amount)}</strong></div>}
                {sectorOutflow?.amount < 0 && <div className="tile-detail-row"><span>{tx("Largest sector outflow")}</span><strong>{sectorOutflow.sector} {fmtUSD(sectorOutflow.amount)}</strong></div>}
              </div>
            )}
          >
            <span className="insight-kicker">{tx("Watchlist")}</span>
            <strong>{tx("Disinvestment pockets")}</strong>
            <p>
              {countryOutflow?.amount < 0 ? `${countryLabel(countryOutflow.country)} ${fmtUSD(countryOutflow.amount)}` : ''}
              {countryOutflow?.amount < 0 && sectorOutflow?.amount < 0 ? ' · ' : ''}
              {sectorOutflow?.amount < 0 ? `${sectorOutflow.sector} ${fmtUSD(sectorOutflow.amount)}` : ''}
            </p>
          </ExpandableTile>
        )}
      </div>

      <div className="section-grid">
        <ChartCard
          title="Annual Net FDI"
          observationDates={annual.map((row) => fiscalYearEndDate(row.year))}
          description="Annual net FDI in USD millions by completed fiscal year."
          noteKey="fdi.annualContext"
          source="SBP / Board of Investment"
          dataSource="SBP"
          lastUpdated={fdiLU}
          dataCoverage={latest ? `${annual[0]?.year} – ${latest.year}` : undefined}
        >
          <div className="chart-container">
            <Bar data={annualBarData} options={annualBarOptions} />
          </div>
        </ChartCard>
        {monthlyFdiData ? (
          <ChartCard
            title="Monthly Net FDI"
            observationDates={monthly.map((row) => row.date)}
            description="Monthly net direct investment in Pakistan from SBP BPM6 data. Bars above zero show net inflows; bars below zero indicate disinvestment. The amber dashed line compares each month with the same month in the previous year."
            source="SBP EasyData API"
            dataSource={data.monthlyDataSource || 'SBP'}
            lastUpdated={fdiLU}
            dataCoverage={`${monthly[0]?.date} – ${monthly.at(-1)?.date}`}
          >
            <div className="chart-container">
              <Bar data={monthlyFdiData} options={monthlyFdiOptions} />
            </div>
            {latestMonthly && latestMonthlyChg?.pct != null && (
              <p className="chart-inline-note">
                Latest month: {formatMonthYear(latestMonthly.date)} net FDI was {fmtUSD(latestMonthly.net_fdi)}, {latestMonthlyChg.pct >= 0 ? '+' : ''}{latestMonthlyChg.pct}% vs {formatMonthYear(yearAgoMonthly.date)}.
              </p>
            )}
          </ChartCard>
        ) : monthlyComparison && (
          <ChartCard
            title="Latest Monthly FDI"
            description={`${monthlyComparison.month} FDI in Pakistan compared with the same month in the prior fiscal year. This is the latest monthly SBP snapshot; the ${fyLabels?.fyLabel || monthlyComparison.current?.label || 'current FY'} annual figure is not final until that fiscal year closes.`}
            source="SBP"
            dataSource="SBP"
            lastUpdated={fdiLU}
            dataCoverage={`${monthlyComparison.month} ${monthlyComparison.current.label || 'Period not stated'}`}
            evidenceRows={[monthlyComparison.current, monthlyComparison.prior]}
          >
            <div className="chart-container">
              <Bar data={monthlyBarData} options={monthlyBarOptions} />
            </div>
          </ChartCard>
        )}
        <ChartCard
          title="FDI Inflow vs Outflow"
          observationDates={flowYears.map((row) => fiscalYearEndDate(row.year))}
          description="Gross FDI inflows (new capital entering) versus outflows (disinvestment, profit repatriation). Net FDI = Inflow − Outflow. High outflow years indicate existing investors extracting profits rather than reinvesting — a concern for long-term capital formation."
          source="SBP"
          dataSource="SBP"
          lastUpdated={fdiLU}
          dataCoverage={flowYears.length ? `${flowYears[0].year} – ${flowYears[flowYears.length - 1].year}` : ''}
        >
          <div className="chart-container">
            <Bar data={flowBarData} options={flowBarOptions} />
          </div>
        </ChartCard>
      </div>

      <div className="section-grid" style={{ marginTop: '1.5rem' }}>
        <ChartCard
          title="FDI by Sector"
          description={`Sector-level FDI for ${sectorPeriod || 'current FYTD'}${sectorPriorPeriod ? ` compared with ${sectorPriorPeriod}` : ''}. Negative values indicate net disinvestment (outflow > inflow).${topSector ? ` ${topSector.sector} leads with ${fmtUSD(topSector.amount)} net inflow.` : ''}`}
          source="SBP / Board of Investment"
          dataSource="SBP"
          lastUpdated={fdiLU}
          dataCoverage={sectorPeriod}
          provenanceKeys={['fdi.fytd.current']}
        >
          <div className="chart-container">
            <Bar data={sectorChartData} options={sectorOptions} />
          </div>
        </ChartCard>
        <ChartCard
          title="FDI by Country"
          description={`Source countries of FDI for ${data.countryPeriod || 'current FYTD'}${data.countryPriorPeriod ? ` vs ${data.countryPriorPeriod}` : ''}. Negative values indicate net capital outflow.${topCountry ? ` ${countryLabel(topCountry.country)} is the largest source at ${fmtUSD(topCountry.amount)}${concentrationShare ? ` (${concentrationShare}% of all positive inflows)` : ''}.` : ''}`}
          source="SBP / Board of Investment"
          dataSource="SBP"
          lastUpdated={fdiLU}
          dataCoverage={data.countryPeriod}
        >
          <div className="chart-container">
            <Bar data={countryBarData} options={countryBarOptions} plugins={[countryFlagPlugin(by_country.map((d) => d.country), 'fdi-countries')]} />
          </div>
        </ChartCard>
      </div>
    </section>
  );
}

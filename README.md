# 🇵🇰 Pakistan Economic Dashboard

An interactive web dashboard visualising Pakistan's key economic
indicators using **official-source data only** from the State Bank
of Pakistan (SBP), Pakistan Bureau of Statistics (PBS), and Ministry of
Finance, IMF, and World Bank. Unsupported or unreviewed figures are withheld,
not replaced with press reports, estimates, or zeros.

**Live:** [https://economyofpakistan.com/](https://economyofpakistan.com/)

## Dashboard Sections

| Section              | Key Metrics                                    | Source              |
| -------------------- | ---------------------------------------------- | ------------------- |
| **Overview**         | Briefing sentence, what-moved strip, unique KPI cards (incl. trade, current account, debt) | All data files      |
| **Trade**            | Monthly imports/exports, top 15 countries       | SBP Excel           |
| **Country Trends**   | Per-partner exports, imports & remittance corridors with MoM/YoY momentum & FYTD | SBP Excel + EasyData API |
| **Foreign Reserves** | Weekly SBP + bank reserves, import cover        | SBP forex.pdf       |
| **Exchange Rate**    | PKR vs USD/EUR/GBP/CNY monthly averages         | SBP Excel           |
| **Remittances**      | Monthly remittances, source country breakdown   | SBP EasyData API    |
| **FDI**              | Net FDI by sector & country, FYTD comparison    | SBP Excel           |
| **IT & Services**    | Services exports (EBOPS), IT sub-sectors, **monthly IT & freelance exports** | SBP Excel           |
| **Inflation**        | National/Urban/Rural CPI, Food, SPI, WPI        | SBP EasyData API    |
| **Monetary**         | M2, private credit, deposits, NFA               | SBP EasyData API    |
| **Public Finance**   | GDP growth, fiscal balance, revenue/expenditure | SBP API + Excel     |
| **FBR Tax**          | Evidenced monthly net tax collection + tax-head breakdown | Official FBR tables/releases only |
| **Federal Budget**   | Outlay, revenue, deficit, spending mix + Good/Bad/Ugly commentary | Finance Division (Budget in Brief) |
| **Provincial Budgets** | Punjab/Sindh/KP/Balochistan outlay, ADP, transfers + commentary | Provincial Finance Depts |

Navigation is grouped into **Overview**, **External Sector**, **Prices & Money**,
**Public Finance & Budget**, and **Insights & Learning**, each drilling down to its
sub-sections. Routes are path-based (`/group/section`) with hash fallback, so every
section is a shareable deep link.

### Finding and interpreting figures

- **Latest economic picture:** the overview briefing dates each observation
  individually. A dashboard check date is not a claim that every source has
  published new figures. Authenticity, freshness, and calculation validation are
  shown separately; withheld or partial datasets explain what is unavailable.
- **Brief / Analyst:** Brief prioritizes headline figures and charts. Analyst
  opens supporting context by default. Periods, comparison bases, and source
  confidence remain available in both modes, including on mobile.
- **Browse and search:** browse sections by topic, or search using English or
  Urdu economic terms. Indicator results can link directly to a relevant chart.
  Mobile view settings include language, theme, and detail level.
- **Watchlist:** pin an indicator, switch between all indicators and your saved
  watchlist, and undo a pin change. Pins stay on this device; no account is needed.
- **Charts:** chronological series support 1Y / 3Y / 5Y / All windows relative to
  the latest available observation, with the selection retained in shared links.
  Category charts and fiscal-year overlays retain their appropriate comparison
  periods rather than treating categories as calendar dates. Data tables and CSV
  exports use the displayed observations and focused series.
- **Data & sources:** chart actions expose tabular data, downloads, and source
  details without requiring Analyst view. Chart names and summaries complement
  the accessible data table; separate links and buttons keep navigation,
  details, and pinning keyboard-accessible.

## Accuracy & Traceability

Accuracy is the product. The following guarantees are enforced by code, not by
convention:

| Guarantee | How it is enforced |
| --------- | ------------------ |
| **No positional guessing in parsers** | Every column, row and fiscal year in `parse-sbp-excel.mjs` is resolved by *label* through `scripts/lib/sheet-utils.mjs` / `sbp-resolvers.mjs`. When a workbook layout changes, the parser throws `SheetParseError` instead of silently publishing the wrong column. |
| **Every headline figure is citable** | `public/data/provenance.json` binds the value, period, unit and exact locator to archived official evidence and its actual acquisition timestamp. Missing source statuses are `not-stated`, never silently promoted to final. |
| **No hand-typed narrative numbers** | Every numeric claim in prose is computed by `scripts/generate-editorial-notes.mjs` from the same JSON the chart renders, so a sentence can never contradict the chart beneath it. |
| **Restatements are visible** | `scripts/lib/data-writer.mjs` diffs each write; changed historical values are appended to `public/data/revisions.json`. `lastUpdated` only advances when numbers actually change (`lastChecked` records the run). |
| **Dates have explicit meanings** | Freshness metadata separates the economic `observationDate`, source `publicationDate`, dashboard `verificationDate`, and `dashboardUpdated` timestamp. Staleness is calculated from the observation only. |
| **Refreshes are previewed and gated** | Source changes, suspicious reporting-date jumps, and material unexplained movements/restatements block publication until two distinct reviewers record a content-bound approval. Suppression of unsupported observations is recorded separately. |
| **Official-only publication** | Policy checks reject secondary figures and withhold manually curated content without official evidence and independent review. A mixed dataset cannot borrow an official badge for unsupported subcomponents. |
| **Reproducible source snapshots** | `source-artifacts.json` records origin and final URL, SHA-256, acquisition time and exact parser/environment snapshots. Immutable files live in `public/source-evidence/`; corruption or credential-bearing evidence URLs fail checks. |
| **Missing never means zero** | Required values, real calendar dates, fiscal periods, units, API schemas and observation order are checked. Missing optional observations remain null and are displayed as unavailable. |
| **Failed checks stay visible** | API acquisition failures are recorded against their exact series, without credentials. Retained observations do not acquire a successful-check badge; critical failed source checks block publication. Calculation checks expose actual per-audit outcomes, independently of source freshness. |
| **Reconciliation invariants** | `npm run audit:sanity` re-derives totals (trade balance, services credit/debit, reserves components, remittance corridors, fiscal series) and fails the build on any mismatch, plus cross-checks KPI ↔ provenance ↔ editorial notes. |
| **Parser regression tests** | `npm test` runs golden-file tests over the real workbook layouts, including fiscal-year rollover cases that previously produced wrong FDI figures. |
| **Projected dates are labelled** | `release-calendar.json` marks each expectation as *announced by the source* or *estimated from observed publication history*, and prints the derivation on every row. |
| **Checks cannot be skipped by deployment** | `npm run build` runs parser tests, sanity/reconciliation, official-source/evidence, anomaly-review, critical freshness, and release-hash checks before Vite builds. A stale quality report does not certify changed data. |
| **Production content is verified** | `release-manifest.json` hashes every data, API, evidence, RSS and sitemap asset. `npm run verify:live` compares every published byte hash and the release identity, not just dates. |

These checks establish traceability and defined consistency invariants, not a
guarantee that an issuing institution never revises or makes an error. Official
estimates, provisional observations and budget targets retain their stated status.

## Tech Stack

- **Frontend:** React 19 + Vite 5 + Chart.js 4
- **Routing:** Path-based deep links (`/group/section`, hash fallback) with per-section share links; unknown paths show a not-found page instead of silently rewriting to Overview
- **Loading:** Route-based code splitting (`React.lazy`) plus pinned `vendor-react` / `vendor-charts` chunks; insight briefing vs deep-dive bundles are separate so Briefing does not pull every scorecard
- **Navigation:** `Ctrl`/`Cmd`+`K` (or `/`) command palette that searches all sections/indicators; pin KPIs to a local watchlist
- **Accessibility:** Skip-to-content link, focusable `<main>`, `aria-live` section announcements, focus-trapped chart and tile modals, keyboard-discoverable chart data tables
- **Hosting:** Cloudflare Workers static assets (auto-build & deploy on push). Deploys inject `VITE_DATA_VERSION` from the git SHA so clients bust cached JSON after publish.
- **Data:** JSON files in `public/data/`, updated from SBP sources. PWA shell shows a “New data available — refresh” toast when the service worker or data stamp changes.
- **Data Trust:** Generated source manifest + freshness audit + per-figure provenance + revision log
- **Open data:** Static JSON/CSV API under `public/api/v1/` (no key, no rate limit)
- **Languages:** English + اردو (Urdu) with RTL layout; figures stay in English as published
- **Tests:** `node --test` golden-file parser, data-writer, release-calendar and i18n suites
- **SEO:** per-route titles/descriptions/canonicals (prerendered HTML + JSON-LD `WebPage`), a crawlable no-JS fallback on every path, `public/robots.txt`, a full `public/sitemap.xml` (`npm run generate:sitemap`), and a 1200×630 PNG Open Graph image (`public/og-image.png`)
- **RSS:** `public/feed.xml` (`npm run generate:rss`) publishes headline KPI figures and changes, not mere freshness flags
- **Share & embed:** section menu copies a deep link, shares to X/LinkedIn/WhatsApp, or copies an iframe snippet (`?embed=1` hides chrome)
- **Analytics:** cookieless Plausible pageviews on `economyofpakistan.com`; Microsoft Clarity remains consent-gated
- **Theme:** Light / Dark / System (auto)

---

## Bilingual Interface (English / اردو)

Translation uses two complementary layers, both under `src/i18n/`:

| Layer | File | Keyed by | Used for |
| ----- | ---- | -------- | -------- |
| Keyed dictionary | `en.js` / `ur.js` | stable ids (`nav.section.trade`) | chrome that has no natural English "source string": nav, status words, control labels |
| String dictionary | `strings-ur.js` | the exact English source string | section titles, chart titles, descriptions, tile labels — components just call `tx('Trade Overview')` |

Navigation, chart-control, and watchlist messages are paired in `ux.js` and
merged into the keyed English/Urdu dictionaries. Regression tests check that
literal keys are registered in both languages and interpolation placeholders
are preserved.

`tx()` normalises curly vs straight apostrophes and whitespace before lookup, and
returns the English input unchanged when there is no translation, so an
untranslated string degrades to readable English rather than to a raw key.

**What deliberately stays in English:** figures, chart series names, axis units,
period labels, institution names and provenance strings. A number on screen must
read exactly as the issuing institution published it — translating a data label
risks changing what the number means. The UI states this explicitly whenever a
non-English language is active.

`npm test` enforces the contract: every translatable prop literal and every
inline `tx('…')` literal must have an Urdu string, no dictionary key may be a
verbatim copy of its English source, and stale keys that no longer appear in
`src/` fail the build.

Adding UI text: write it in English as usual, wrap it in `tx('…')` (shared
primitives such as `SectionHeader`, `ChartCard`, `SummaryCard` and
`ExpandableTile` already do this for their props), then run `npm test` — the
i18n suite prints exactly which strings still need an entry in `strings-ur.js`.
Note that `strings-ur.js` uses CRLF line endings; scripted edits must preserve
them.

---

## Getting Started

### Prerequisites

- **Node.js** ≥ 18 (tested with 22.x)
- **SBP EasyData API key** (for API-sourced data — free registration)

### Install & Run Locally

```bash
# Install dependencies
npm install

# Start dev server
npm run dev
# → http://localhost:5173/
```

### Build for Production

```bash
npm run build
# → Output in dist/
```

---

## Data Sources

Only evidenced official publications and explicitly documented calculations from
official inputs are eligible for publication. When a primary document, exact
figure support or required manual review is missing, the affected value is
unavailable. There are **no synthetic or fabricated** data points.

### SBP Excel/PDF Files (parsed by `parse-sbp-excel.mjs`)

These files are auto-downloaded by `npm run update`:

- **exp_import_BOP_Arch.xls** → `trade.json` — <https://www.sbp.org.pk/assets/document/exp_import_BOP_Arch.xls>
- **Foreign_Dir.xls** → `fdi.json` (by sector) — <https://archive.sbp.org.pk/ecodata/Foreign_Dir.xls>
- **Netinflow.xls** → `fdi.json` (by country) — <https://www.sbp.org.pk/assets/document/Netinflow.xls>
- **NetinflowSummary.xls** → `fdi.json` (annual) — <https://archive.sbp.org.pk/ecodata/NetinflowSummary.xls>
- **GDP_table.xlsx** → `fiscal.json` (GDP growth) — <https://www.sbp.org.pk/assets/document/GDP_table.xlsx>
- **Balancepayment_BPM6.xls** → BOP summary — <https://www.sbp.org.pk/assets/document/Balancepayment_BPM6.xls>
- **IBF_Arch.xls** → `exchange-rates.json` — <https://www.sbp.org.pk/assets/document/IBF_Arch.xls>
- **dt.xls** → `services.json` (EBOPS) — <https://archive.sbp.org.pk/ecodata/dt.xls>
- **Export_Receipts_by_all_Countries.xls** → `trade.json` — <https://archive.sbp.org.pk/ecodata/Export_Receipts_by_all_Countries.xls>
- **Import-Payments-by-All-Countries.xlsx** → `trade.json` — <https://archive.sbp.org.pk/ecodata/Import-Payments-by-All-Countries.xlsx>
- **forex.pdf** → `reserves.json` (weekly reserves) — <https://www.sbp.org.pk/assets/document/forex.pdf>

### SBP EasyData API (fetched by `update-data.mjs`)

| Dataset              | API Series                  | Produces             |
| -------------------- | --------------------------- | -------------------- |
| Workers' Remittances | `TS_GP_BOP_WR_M.*` (7 ser.) | `remittances.json`   |
| Inflation (CPI/WPI)  | `TS_GP_PT_CPI_M.*` (9 ser.) | `inflation.json`     |
| Monetary Sector      | `TS_GP_BAM_M2_W.*` (9 ser.) | `monetary.json`      |
| Public Finance       | `TS_GP_PF_SPF_Y.*` (8 ser.) | `fiscal.json`        |

**API Registration:**
<https://easydata.sbp.org.pk> → My Account → API Key → Generate

### Manually-curated official data

Some datasets have no machine-readable feed and are curated by hand from
official sources, with every figure carrying a source URL and verification
date (mirroring the IMF tracker pattern):

| File              | Content                                          | Primary source                         |
| ----------------- | ------------------------------------------------ | -------------------------------------- |
| `fbr-tax.json`    | Monthly net tax collection + tax-head breakdown  | Archived official FBR tables/releases |
| `indicators.json` | At-a-glance rates/markets/fiscal-stress snapshot | SBP, Finance Division (Economic Survey), PSX, OGRA, Power Division |
| `imf-tracker.json`| IMF EFF program review schedule & disbursements   | IMF press releases                      |
| `budget-federal.json` | Reviewed federal budget estimates and targets, when available | Finance Division "Budget in Brief" itself |
| `budget-provincial.json` | Reviewed provincial budget estimates and targets, when available | Provincial Finance Department White Papers themselves |

> **Budget data:** budget estimates are not actual spending or receipts. They must
> be supported directly by the official budget document and independently reviewed.
> Unverified figures and associated numeric commentary are withheld.

FBR monthly figures and the four-way breakdown (Direct/Income Tax, Sales Tax,
FED, Customs) for the latest completed fiscal year are taken verbatim from
FBR's official *"Month-wise / Tax-wise Net Collection"* table. Current-year
figures are published only with direct official evidence and required review;
secondary reports are not eligible. `indicators.json`
holds point-in-time snapshots (policy rate, KSE-100, current account, public
debt, circular debt, petrol price), each dated and linked to its source.

### KPI Summary

`kpi-summary.json` is **auto-generated** from all the above data
files by `generateKpiFromData()` — it is never manually edited.
This runs as the final step after all parsers and API updates
complete, ensuring all KPIs (including FBR FYTD collection) reflect
the latest data. The `policy-rate` and `fbr-tax` KPIs are carried
from the curated files above.

---

## Updating Data

### Full Update (recommended)

Downloads fresh Excel files from SBP, parses them, fetches API data, and regenerates KPIs:

```bash
# Set your SBP API key (one-time setup)
echo SBP_API_KEY=your_key_here > .env

# Run the full pipeline
npm run update
```

This runs these steps:

1. **Download and archive** — Fetches official Excel/PDF files and records immutable acquisition evidence
2. **Excel Parse** — `parse-sbp-excel.mjs` processes files → JSON
3. **API Update** — `update-data.mjs` fetches remittances,
   inflation, monetary, public finance
4. **FBR Update** — `update-fbr.mjs` downloads & parses FBR's official
   month-wise/tax-wise PDF → refreshes closed-FY rows in `fbr-tax.json`
5. **Official-only policy** — suppresses unsupported/manual-unreviewed content; keeps evidenced automated observations
6. **KPI Regeneration** — rebuilds KPI summary from publishable data
6. **Source/Freshness Metadata** — generates `source-manifest.json`,
   `data-freshness.json` and `release-calendar.json`
6b. **Editorial claims** — `generate-editorial-notes.mjs` recomputes every
   narrative number from the refreshed data
6c. **Update preview** — `generate-update-preview.mjs` compares refreshed data with `HEAD`
7. **Quality and freshness checks** — validates schemas, calculation identities, official publication policy, archives, and critical observation/source freshness
8. **Checked metadata and API** — generates `data-quality.json`, checked freshness metadata and `public/api/v1/*.json|.csv`
9. **Release manifest and publication gate** — hashes every data/API/evidence/feed asset and runs parser, source, freshness and anomaly checks
10. **Git Commit & Push** — commits data changes to GitHub. **Cloudflare
   then auto-builds and deploys the site on push** (no separate upload step).

Use `npm run update:local` to skip the git commit & push (and therefore
the Cloudflare auto-deploy).

#### Temporary refresh without the SBP API

When EasyData is unavailable, explicitly select official downloadable files:

```bash
npm run update:local -- --official-files --month 2026-10
```

No SBP API key or EasyData request is used in this mode. `--month` selects the
Inflation Monitor issue (defaults to the previous completed calendar month).
Remittances and monetary aggregates use the latest dated Excel tables linked
from SBP's Economic Data page; monthly FDI uses the BOP workbook. Public finance
uses the September 2026 Statistical Bulletin's consolidated annual table,
currently through FY26, converting billion rupees to the canonical million.
That bulletin URL must be reviewed before using file mode for a later annual release.

File mode updates the latest printed monthly/annual period, plus the latest two
monetary months; it retains earlier observations with their original evidence.
Monetary growth is explicitly calculated from stocks exactly 52 weeks (364 days)
apart, not from fiscal-year-to-date flows in the summary PDF. Every new figure
retains its immutable file and exact Excel cell or PDF coordinates; calculations
retain both inputs. Missing dates, changed layouts, inconsistent totals and
unsuccessful downloads stop publication. Existing review holds still apply.

Freshness checks follow the configured file sources only after verifying that
the latest series are backed by those files. Earlier API failures remain in the
acquisition ledger; they are not rewritten as successful API checks. All normal
tests, evidence audits, anomaly reviews and release gates still run. Run
`npm run ci:audit` before committing and pushing. Omit `--official-files` to
return to normal API-based refreshes once EasyData is working again.

> **FBR monthly data:** `update-fbr.mjs` auto-refreshes the *closed* fiscal
> year from FBR's official PDF (exact, internally validated — the parsed
> monthly nets must sum to the printed full-year total or the file is left
> unchanged). The **current** fiscal year's provisional months and the `fytd`
> block require direct official numeric evidence and two independent manual
> reviews. If these are absent, the current-year headline is unavailable.
> When FBR
> publishes a new month-wise PDF, add its URL to `FBR_MONTHWISE_SOURCES` in
> `scripts/update-fbr.mjs`.
>
> **Snapshot indicators (`indicators.json`):** policy rate, KSE-100, current
> account, public debt, circular debt and petrol price are point-in-time
> official figures curated by hand — refresh them when a new MPC decision,
> Economic Survey, or OGRA notification lands, updating each `asOf` date.

### Partial Updates

```bash
# Only API data (remittances, inflation, monetary, public finance)
npm run update-data

# Only refresh FBR tax collection from the official FBR PDF
npm run update-fbr
node scripts/update-fbr.mjs --skip-download   # reparse an already-downloaded PDF

# Only parse existing Excel files (skip download)
node scripts/update-all.mjs --skip-download

# Only regenerate KPIs from existing data files
node scripts/parse-sbp-excel.mjs --kpi-only

# Generate source manifest, freshness metadata and release calendar
npm run generate:freshness

# Recompute the sourced narrative claims shown under section headers
npm run generate:notes

# Generate quality checks, then regenerate checked metadata and API
npm run generate:quality
npm run generate:freshness
npm run generate:api
npm run generate:preview
npm run generate:release

# Run the parser / data-writer / release-calendar / i18n test suites
npm test

# Audit local data freshness against official source metadata
npm run audit:data

# Run local deployment gates: data sanity, freshness audit, lint, build
npm run ci:audit

# Verify the complete live release against local content hashes
npm run verify:live

# Update a specific API section
npm run update-data -- --section remittances
npm run update-data -- --section inflation
npm run update-data -- --section monetary
npm run update-data -- --section publicFinance
```

### Update Frequency

Recommended schedule:

- **Weekly:** Run `npm run update` to capture reserves, monetary
  updates, and newly released monthly tables as soon as available.
- **Monthly:** Expect trade, remittances, exchange-rate monthly
  averages, inflation, FDI, and services data to advance after SBP/PBS
  publish the next monthly releases.
- The pipeline is idempotent — safe to run anytime.

After each update, run:

```bash
npm run audit:sanity
npm run audit:data
npm run verify:live
```

The live dashboard also includes a **Data Freshness & Source Audit**
panel in the Overview tab, generated from `public/data/data-freshness.json`.

Run `npm run ci:audit` before pushing. The build itself enforces tests,
sanity/reconciliation, official-source policy, evidence integrity, update review,
critical freshness and content hashes. Build checks use recorded acquisition
evidence and do not silently fall back to unverifiable live-page date scraping.

### Publication and review workflow

Use `npm run update:local` while changing ingestion code. The automatic updater
will not commit/push data while pipeline or frontend code differs from `HEAD`;
commit reviewed code separately before using automatic publishing.
Full refreshes hold `.data-update.lock` to prevent concurrent pipeline writes.
If a process is interrupted and leaves that file behind, confirm its recorded
process has stopped before removing that specific stale lock.

Incomplete historical source receipts are retained unchanged in an explicit
quarantine, not upgraded into fabricated parser snapshots. A new official capture
is required before they can certify a figure. Native numeric fields are replayed
from exact archived Excel cells, PDF coordinates, or API observation locators;
documented derived calculations are replayed from all their inputs.

The trade country breakdown is withheld when the official country-table BOP
total contradicts the same-period main BOP archive. Supported monthly trade
totals remain available. Unarchived services/FDI history and reserve-adequacy
estimates, IMF targets and narrative assumptions are likewise not carried forward.

First archived verification of previously untraceable legacy values is recorded
as `initial-verification`, not an issuer restatement. Advancing a weekly sample
within a monthly bucket is a new underlying observation. Evidence-backed
historical restatements remain subject to the material-change review gate.
To repair an unpublished ledger after an extraction bug, explicitly run
`node scripts/rebuild-unpublished-revisions.mjs`: it preserves every committed
entry and reconstructs only the pending changes against `HEAD`.

To publish independently verified datasets while another dataset has material
historical revisions awaiting review, run
`node scripts/prepare-partial-release.mjs <dataset-id>` against the complete
blocked preview. This preserves the full proposed dataset and original preview
in `.github/data-reviews/<dataset-id>.json`, outside the public dashboard/API,
and replaces the canonical dataset with an explicit unavailable notice.
Rebuild the unpublished revision ledger and regenerate KPIs, editorial notes,
freshness, preview, RSS, quality, API and release manifest before publishing.
Committed revision history is retained; the held revisions remain in the review
snapshot, not the published-change ledger.

The publication gate checks these holds on every build. Restoring a held dataset
requires two real reviewers' approval of its preserved full preview and an exact
match to the bound proposed observations and evidence. A later refresh cannot
silently reintroduce the held figures as new observations. Keep the review
snapshot until the approved dataset has been restored; do not delete it to
bypass review.

For manually curated observations, follow the evidence and approval contract in
`scripts/lib/publication-policy.mjs`: archive the actual primary release, provide
exact figure locators and transformations, and obtain two distinct reviewer
approvals bound to its content and evidence hashes. Do not add invented approvals
just to make a build pass. Unsupported content remains explicitly withheld.

If `audit:preview` reports a source change, suspicious date jump or material
restatement, investigate the complete `update-preview.json`. A review ledger may
be added at `public/data/publication-reviews.json`:

```json
{
  "schemaVersion": 1,
  "approvals": [
    {
      "previewHash": "<hash printed by audit:preview>",
      "approvedAt": "<actual ISO-8601 approval timestamp>",
      "reason": "<documented explanation and exact official evidence>",
      "reviewers": ["<first real reviewer>", "<second real reviewer>"]
    }
  ]
}
```

These are declarative human sign-offs recorded in version control, not
cryptographic identity verification. They become invalid if the checked preview,
dataset content or bound source evidence changes. No approval is generated
automatically.

After any intentional generated-file edit, rerun quality/metadata/API/feed/preview
generation and `generate:release`; a mismatched manifest blocks the build.
After deployment, `npm run verify:live` checks every manifest-listed asset and
rejects old releases, partial cache rollouts and changed values with unchanged dates.
`.gitattributes` disables line-ending conversion for published assets and source
snapshots, preserving the exact bytes when a Windows refresh is built on Linux.

---

## Deployment (Cloudflare Workers)

The dashboard is hosted on **Cloudflare Workers static assets**, connected to this GitHub repo.
**Every push to `main` triggers an automatic build (`npm run build`) and deploy** —
so refreshing data (`npm run update`, which commits & pushes) ships the site with
no separate upload step.

- Build command: `npm run build` · Output directory: `dist`
- Deploy command: `npx wrangler deploy`
- `wrangler.jsonc` enables Workers' native single-page-application fallback
- Node version pinned via `.nvmrc` (Node 22; Vite 6 requires Node ≥ 18)
- `public/_headers` keeps `index.html` and `/data/*` `no-store` (always-fresh data)
  as well as API/feed/release metadata, and caches hashed assets and immutable
  source evidence. Archived HTML is served as an inert download, never executable
  same-origin content.

### Refresh data + auto-deploy (one command)

```bash
npm run update
```

This fetches fresh data, regenerates KPIs/freshness, commits and pushes to GitHub;
Cloudflare then builds and deploys automatically. Use `--no-deploy` to skip
the commit & push (and therefore the auto-deploy).

### Continuous integration

`.github/workflows/dashboard-ci.yml` runs the complete checked production build
and lint (`npm run ci:audit`) on every push and pull request, and stores the release
manifest as a CI artifact. Cloudflare's independent `npm run build` executes the
same publication gate, so a failed GitHub check is not the sole deployment safeguard.
Deployment itself is handled by Cloudflare's own build on push —
no deploy credentials are stored in the repo.

Live: <https://economyofpakistan.com/>

---

## Project Structure

```text
pak-eco/
├── public/
│   └── data/                  # JSON data files (auto-generated)
│       ├── trade.json         # Monthly imports/exports + country breakdown
│       ├── fdi.json           # FDI by sector, country, annual
│       ├── fiscal.json        # GDP growth + public finance
│       ├── exchange-rates.json # PKR vs USD/EUR/GBP/CNY
│       ├── reserves.json      # Weekly SBP + bank reserves
│       ├── services.json      # IT & services exports (EBOPS)
│       ├── remittances.json   # Monthly remittances + source countries
│       ├── inflation.json     # CPI/SPI/WPI series
│       ├── monetary.json      # M2, credit, deposits, NFA
│       ├── fbr-tax.json       # Monthly FBR net collection + tax-head breakdown
│       ├── budget-federal.json # Federal budget + Good/Bad/Ugly commentary (curated)
│       ├── budget-provincial.json # Provincial budgets + commentary (curated)
│       ├── indicators.json    # At-a-glance rates/markets/fiscal-stress snapshot
│       ├── imf-tracker.json   # IMF EFF program tracker (curated)
│       ├── kpi-summary.json   # Headline KPIs (auto-derived)
│       ├── provenance.json    # Per-figure source document, sheet, cell, period
│       ├── editorial-notes.json # Narrative claims computed from the data
│       ├── revisions.json     # Log of restated historical values
│       ├── release-calendar.json # Announced/estimated next-release windows
│       ├── source-manifest.json # Source URLs, cadence, parser metadata
│       ├── data-freshness.json # Observation/publication/verification dates and status
│       └── update-preview.json # Pre-commit changes and review flags
├── public/api/                # Static JSON/CSV API (generated)
│   ├── index.json             # Endpoint index with trust tier + latest period
│   └── v1/*.json|.csv         # One endpoint per dataset + metadata endpoints
├── src/
│   ├── App.jsx                # Main app with hash routing + theme/language toggles
│   ├── index.css              # Styles (light/dark theme via CSS variables)
│   ├── i18n/                  # en/ur key dictionaries, strings-ur string map, provider, useI18n hook
│   ├── components/            # One component per dashboard section
│   │   ├── KpiCards.jsx       # Overview KPI cards
│   │   ├── TradeSection.jsx
│   │   ├── ReservesSection.jsx
│   │   ├── ExchangeRateSection.jsx
│   │   ├── RemittancesSection.jsx
│   │   ├── FdiSection.jsx
│   │   ├── ServicesSection.jsx
│   │   ├── InflationSection.jsx
│   │   ├── MonetarySection.jsx
│   │   ├── FiscalSection.jsx
│   │   ├── FbrTaxSection.jsx  # Monthly FBR tax collection
│   │   ├── SnapshotPanel.jsx  # At-a-glance indicators (Overview)
│   │   ├── CiteFigure.jsx     # Per-figure provenance popover
│   │   ├── EditorialNote.jsx  # Renders a computed narrative claim
│   │   ├── SourceBadge.jsx    # Trust-tier badge
│   │   ├── ReleaseCalendarSection.jsx # Next-release expectations
│   │   ├── DataApiSection.jsx # Download & API documentation
│   │   ├── CommandPalette.jsx # Ctrl/Cmd+K jump-to-section search
│   │   ├── LanguageToggle.jsx # EN / اردو switch
│   │   └── ChartCard.jsx      # Reusable chart wrapper (+ CSV export)
│   ├── hooks/
│   │   ├── useData.js         # Data loading hook
│   │   └── useHashRoute.js    # Deep-link routing
│   └── utils/
│       ├── download.js        # Chart → CSV export
│       └── periodHelpers.js   # CY/FY period derivation from data
├── scripts/
│   ├── update-all.mjs         # Master orchestrator
│   ├── parse-sbp-excel.mjs    # Excel/PDF → JSON parser
│   ├── update-data.mjs        # SBP EasyData API fetcher
│   ├── data-catalog.mjs       # Dataset/source catalog (trust tiers, cadence)
│   ├── generate-data-freshness.mjs # Builds source/freshness/release-calendar JSON
│   ├── generate-editorial-notes.mjs # Computes narrative claims from data
│   ├── generate-api.mjs       # Publishes the static JSON/CSV API
│   ├── audit-sanity.mjs       # Reconciliation + provenance invariants
│   ├── audit-data.mjs         # Local data freshness audit
│   ├── verify-live.mjs        # Live site vs local JSON verification
│   ├── lib/                   # sheet-utils, sbp-resolvers, data-writer,
│   │                          # provenance-store, source-docs, release-calendar,
│   │                          # i18n-scan (translation coverage scanner)
│   ├── tests/                 # node --test suites
│   └── sbp-raw/               # Downloaded Excel/PDF files (gitignored)
├── package.json
├── vite.config.js
└── eslint.config.js
```

---

## Data Pipeline Architecture

```text
SBP Website (Excel/PDF)          SBP EasyData API
        │                               │
        ▼                               ▼
  parse-sbp-excel.mjs            update-data.mjs
        │                               │
        ├── trade.json                   ├── remittances.json
        ├── fdi.json                     ├── inflation.json
        ├── fiscal.json (GDP) ◄──merge── ├── fiscal.json (publicFinance)
        ├── exchange-rates.json          └── monetary.json
        ├── reserves.json
        └── services.json
                    │
                    ▼
        parse-sbp-excel.mjs --kpi-only
                    │
                    ▼
            kpi-summary.json
            (derived from ALL above)
                    │
                    ▼
        generate-data-freshness.mjs
                    │
                    ▼
 source-manifest.json + data-freshness.json + release-calendar.json
                    │
                    ▼
        generate-editorial-notes.mjs → editorial-notes.json
                    │
                    ▼
        generate-api.mjs → public/api/index.json + /api/v1/*
```

Every write goes through `scripts/lib/data-writer.mjs`, which diffs the new
content against the published file, appends any restated historical value to
`revisions.json`, and only advances `lastUpdated` when a number actually
changed.

## Open Data API

Everything the dashboard renders is published as static files, so there is no
key, quota or scraping required:

- `https://economyofpakistan.com/api/index.json` — endpoint index with each
  dataset's source, trust tier, cadence and latest observation
- `https://economyofpakistan.com/api/v1/<dataset>.json` — the full dataset
- `https://economyofpakistan.com/api/v1/<dataset>.csv` — the primary series as CSV
- `https://economyofpakistan.com/api/v1/provenance.json`,
  `data-freshness.json`, `release-calendar.json`, `revisions.json`,
  `editorial-notes.json` — the traceability metadata

Individual charts also expose a **CSV** button that exports exactly the series
drawn on screen. Please attribute the underlying issuing institution (SBP, PBS,
FBR, Finance Division) rather than this dashboard.

**Single source of truth:** Each JSON data file is written by
exactly one script (except `fiscal.json` which merges GDP from
Excel and publicFinance from API). `kpi-summary.json` is always
regenerated last from all canonical data files.

---

## Pakistan Fiscal Year

Pakistan's fiscal year runs **July 1 – June 30**. FY2026 = July 2025 – June 2026. FYTD (Fiscal Year to Date) figures typically cover Jul–Mar or Jul–Feb depending on the latest available data.

## License

Published data is supported directly by the State Bank of Pakistan, Pakistan
Bureau of Statistics, Ministry of Finance, and other official institutions.
Unsupported and secondary-report-only figures are withheld.

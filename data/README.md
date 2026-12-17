# Data

```
data/raw/          unmodified source payloads, exactly as downloaded
  worldbank/       <ISO3>_<series>.json  one World Bank v2 API response per country and series
                   WDIfootnote_extract.csv            FILTERED EXTRACT of WDIfootnote.csv (see below)
                   WDIfootnote_extract.manifest.json  where the extract came from and how it was filtered
  ameco/           ameco<N>.zip        AMECO bulk archive of chapter N (contains AMECO<N>.TXT; all countries):
                                       N = 2, 3, 6, 7, 13, 16, 18
                   AMECO<N>.TXT        extracted from ameco<N>.zip, byte-for-byte; refreshed with it
  ksh/             mun0191.csv         KSH STADAT table 20.1.1.63, CSV export (ISO-8859-2)
                   mun0191.html        the table's web page, kept for its "last updated" date
  magyarkozlony/    MK_<year>_<issue>.pdf  Magyar Közlöny issues cited by data/manual/cabinets.csv
  wikipedia/       <article>.rev<id>.json  hu.wikipedia API responses (wikitext) pinned to a revision
  eurostat/        <dataset>.json      one Eurostat JSON-stat response per dataset (V4 only, filtered server-side)
  parlgov/         view_cabinet.csv    ParlGov cabinets and parties, all countries, unmodified
                   view_cabinet.manifest.json  where it came from: URL, retrieval date, size, SHA-256
data/manual/       hand-maintained, reviewed by hand; not produced by any script
  cabinets.csv                         Hungarian cabinets in office since 1990, with formation-date provenance
  peer_groups.csv                      peer group membership (V4)
  reconstructed.csv                    input values flagged as reconstructed
  derived_series.csv                   series the source computes from others (for note inheritance)
  source_notes.csv                     notes a source shows only on its web page, attached at ingest
  parlgov_cabinet_map.csv              our cabinets -> ParlGov cabinets (party composition)
  cabinet_parties_manual.csv           party records ParlGov lacks, and hand corrections to ParlGov
  party_display_names.csv              ParlGov party codes -> names shown on the site
data/processed/    normalised records
  <ISO3>/<source>.json                 worldbank.json, ameco.json and eurostat.json for HUN, CZE, POL, SVK; ksh.json for HUN
  HUN/cabinet_years.json               days in office per cabinet per year (from data/manual/cabinets.csv)
  HUN/parlgov_cabinets.json            Hungary's ParlGov cabinets and governing parties
  computed/growth_vs_peers.json        GDP per capita growth versus the peer-group average
  computed/growth_vs_peers.<indicator>.<series>.json  the same statistic for other indicators/series
  computed/growth_vs_peers.index.json  which file holds which (indicator, source, series); the default series
  computed/level_vs_peers.<indicator>.<series>.json  level index versus the peer-group average (peers = 100)
  computed/level_vs_peers.index.json   the same index for the level files
  computed/cabinet_summary_vs_peers.json  provisional average vs V4 per Hungarian cabinet (GDP)
  computed/cabinet_summary_vs_peers.<indicator>.<series>.json  the same for the other growth statistics
  computed/cabinet_summary_level_vs_peers.<indicator>.<series>.json  entry and exit level index per cabinet
  computed/diff_vs_peers.<indicator>.<series>.json  level gap versus the peer-group average, in pp (percentage indicators)
  computed/diff_vs_peers.index.json    the same index for the level-gap files
  computed/change.<indicator>.<series>.json  a series' own year-on-year change, no comparison (inflation, exchange rate)
  computed/change.index.json           which file holds which
  computed/cabinet_summary_diff_vs_peers.<indicator>.<series>.json  day-weighted average gap per cabinet
  computed/cabinet_register.json       per cabinet: dates, days, formation citation, governing parties
```

Regenerate with `npm run ingest` (or `npm run ingest:worldbank` / `ingest:ameco` / `ingest:eurostat` / `ingest:ksh`).
World Bank footnotes are refreshed separately with `npm run fetch:wdi-footnotes`, followed by
`npm run ingest:worldbank`.
Each script replaces its own raw files and its own processed files and touches nothing else.

The World Bank, AMECO and Eurostat ingests take ISO3 country codes as arguments and default to the V4
(HUN, CZE, POL, SVK): `npm run ingest:worldbank -- CZE POL` ingests only those two. They write
one processed file per country. World Bank raw files are also per country. AMECO has one raw
archive covering all countries, which is shared. The KSH ingest is Hungary-only, since KSH is
a national source.

Every country's series is ingested exactly as the source provides it. In particular, the World
Bank's pre-1993 values for Czechia and Slovakia (GDP per capita from 1990; fertility and life
expectancy from 1960) are kept. The World Bank publishes no note on how they were constructed.
Flagging them is left to the computed layer.

## Processed files

There is one file per (country, source), and each file is written by exactly one ingest
script. Two sources can therefore supply the same indicator without one overwriting the
other, and re-running an ingest replaces its whole file, so no stale records are left behind.
Consumers should read the source files (`processed/<ISO3>/{worldbank,ameco,ksh}.json`) and
concatenate them. `cabinet_years.json` sits in the same directory but is not a record file (see
below).

Each file is a JSON array of records sorted by indicator, source, source_series and year.

## Record schema

| Field | Type | Meaning |
|---|---|---|
| `country` | string | ISO 3166-1 alpha-3 code, e.g. `HUN`. |
| `indicator` | string | Our stable indicator key: `gdp_pc_ppp`, `gdp_ppp`, `population`, `tfr`, `life_expectancy`, `real_compensation_per_employee`, `gross_earnings_monthly`, `real_earnings_index_yoy`, `cpi_yoy`, `health_exp_*` (see below), `gg_net_lending_gdp`, `gg_gross_debt_gdp`, `gg_revenue_gdp`, `gg_expenditure_gdp`, `gfcf_gdp`, `hicp_index`, `eur_exchange_rate`; and the Eurostat indicators `unemployment_rate`, `employment_rate`, `aic_pc_pps_eu`, `gdp_pc_pps_eu`, `gini`, `arope`. |
| `year` | integer | Calendar year of the observation. |
| `value` | number | Value as published. Missing source values (null / `NA`) produce no record; there are no zero placeholders. |
| `source` | string | Providing body: `worldbank`, `ameco`, `ksh`, `eurostat`. |
| `source_series` | string | The source's own series code, e.g. `NY.GDP.PCAP.PP.KD`, `HUN.3.1.0.0.RWCDC`. KSH publishes no per-column codes, so KSH records use the table identifier (`20.1.1.63`). |
| `unit` | string | Human-readable unit. When the source's unit field is empty (World Bank), it comes from the trailing parenthetical of the series name, which is the only place the base year appears. A World Bank series whose name has no parenthetical (`SP.POP.TOTL`, "Population, total") has its unit stated in `WB_SERIES` instead (`people`); the ingest fails if a series has both. |
| `vintage` | string | The source's own last-updated date (YYYY-MM-DD). World Bank: the response header's `lastupdated`. AMECO: the modification date of the chapter's `AMECO<N>.TXT` inside its archive (chapters are published on different days, so vintages differ between chapters). KSH: the "Utolsó frissítés" (last updated) date stated on the table's web page. |
| `forecast` | boolean | `true` for projections rather than outturns. Only AMECO sets this; see below. |
| `notes` | array, optional | Source footnotes on this observation. It is present only when there is at least one; records without footnotes have no `notes` field (never an empty array). Each entry is `{ "text": <the footnote verbatim>, "codes": [...] }`. World Bank notes come from its footnote file; KSH notes come from `data/manual/source_notes.csv` (see there); AMECO records carry none. |

**Uniqueness key:** (`country`, `indicator`, `year`, `source`, `source_series`).
`source_series` is part of the key because one indicator can have several series from one
source. `real_compensation_per_employee` has two AMECO series, and both are kept. Nothing in this layer
collapses, averages or picks between series.

## Series

### World Bank (World Development Indicators, API v2)

| Series | Indicator | Measures | Unit |
|---|---|---|---|
| `NY.GDP.PCAP.PP.KD` | `gdp_pc_ppp` | GDP per capita at purchasing power parity, constant prices | `constant 2021 international $` |
| `NY.GDP.MKTP.PP.KD` | `gdp_ppp` | GDP at purchasing power parity, constant prices | `constant 2021 international $` |
| `SP.POP.TOTL` | `population` | Total population: all residents regardless of legal status or citizenship (midyear) | `people` (stated in `WB_SERIES`; the name gives none) |
| `SP.DYN.TFRT.IN` | `tfr` | Total fertility rate: children a woman would bear at current age-specific fertility rates | `births per woman` |
| `SP.DYN.LE00.IN` | `life_expectancy` | Life expectancy at birth, both sexes | `years` |
| `SH.XPD.CHEX.GD.ZS` | `health_exp_current_gdp` | Current health expenditure, all financing sources | `% of GDP` |
| `SH.XPD.GHED.GD.ZS` | `health_exp_gov_gdp` | Domestic general government health expenditure (incl. compulsory social health insurance) | `% of GDP` |
| `SH.XPD.PVTD.CH.ZS` | `health_exp_private_share` | Domestic private health expenditure (voluntary insurance, out-of-pocket, NPISH, enterprises) | `% of current health expenditure` |
| `SH.XPD.OOPC.CH.ZS` | `health_exp_oop_share` | Out-of-pocket expenditure (part of private) | `% of current health expenditure` |
| `SH.XPD.GHED.GE.ZS` | `health_exp_gov_share_of_gge` | Domestic general government health expenditure | `% of general government expenditure` |
| `SH.XPD.GHED.PP.CD` | `health_exp_gov_pc_ppp` | Domestic general government health expenditure per capita | `current international $` |
| `SE.XPD.TOTL.GD.ZS` | `edu_exp_gdp` | General government expenditure on education (current, capital and transfers) | `% of GDP` |
| `SM.POP.NETM` | `net_migration` | Net migration: immigrants minus emigrants over the year (UN Population Division estimate); negative = net emigration | `people` (stated in `WB_SERIES`; the name gives none) |
| *derived* `SM.POP.NETM.PER1000` | `net_migration_per_1000` | `SM.POP.NETM / SP.POP.TOTL × 1000` for the same country and year (see below) | `per 1,000 population` |
| `GOV_WGI_CC.EST` | `wgi_corruption` | Control of Corruption, governance estimate | `approx. -2.5 to +2.5` (from the name) |
| `GOV_WGI_RL.EST` | `wgi_rule_of_law` | Rule of Law, governance estimate | `approx. -2.5 to +2.5` |
| `GOV_WGI_GE.EST` | `wgi_gov_effectiveness` | Government Effectiveness, governance estimate | `approx. -2.5 to +2.5` |
| `GOV_WGI_VA.EST` | `wgi_voice` | Voice and Accountability, governance estimate | `approx. -2.5 to +2.5` |
| `GOV_WGI_RQ.EST` | `wgi_reg_quality` | Regulatory Quality, governance estimate | `approx. -2.5 to +2.5` |
| `GOV_WGI_PV.EST` | `wgi_pol_stability` | Political Stability and Absence of Violence/Terrorism, governance estimate | `approx. -2.5 to +2.5` |

**Health expenditure.** The six `SH.XPD.*` series are the WHO Global Health Expenditure
Database (System of Health Accounts 2011), republished in WDI. They start in 2000; the most
recent year can differ between series. Current health expenditure excludes capital spending.
It is financed by government (including compulsory insurance; in Hungary NEAK), domestic private
sources and external sources: `health_exp_gov_gdp` and `health_exp_private_share` are two
parts of `health_exp_current_gdp`, and external financing is the small remainder (a build check
holds them together; see `diff_vs_peers`). Eurostat's COFOG "health" (government spending by
function) is a different, wider measure (it includes capital spending and excludes private
spending) and is not mixed in. The per capita series is in current, not constant, international
dollars, so it is compared with peers within each year (level index), never across years.

**Education expenditure.** `SE.XPD.TOTL.GD.ZS` is from the UNESCO Institute for Statistics,
republished in WDI. Years: Hungary 1970–2023, the others 1991/92–2023, with gaps (1997 is missing
for Czechia, Hungary and Poland; 1998 for Slovakia; 1994 for Poland). The statistic against peers therefore runs from 1992,
with 1994 and 1997–1998 missing. Czechia's 2015 value (5.72, against 3.9 in 2014 and 3.8 in 2017) is a spike in the source,
left as published. The companion series `SE.XPD.TOTL.GB.ZS` (% of
government expenditure) was **not ingested**: the source carries 0.0 for 1981–1995 (Hungary) and
1991–1995 (the others) with the footnote "Should be treated as NIL", i.e. placeholders, not
measurements, and ingesting them would produce false gaps.

**Net migration.** `SM.POP.NETM` is an absolute number of people, UN Population Division
estimates, not counts of border crossings (the UN derives them from population change and natural
increase; the latest years are model-based), 1960–2025 for every V4 country. For comparison across countries of very
different size it is also given per 1,000 population. `net_migration_per_1000` is **derived at
ingest** by `ingest-worldbank.ts` (`netMigrationPer1000`): `SM.POP.NETM / SP.POP.TOTL × 1000` for
the same country and year, one record per year where both exist (it fails if the two inputs have
different vintages). It is stored as an ordinary `worldbank` record, with
`source_series = SM.POP.NETM.PER1000` and the notes of both inputs; it is not a number the World
Bank publishes. The site only displays it.

**Worldwide Governance Indicators (WGI).** The six `EST` series are the Kaufmann–Kraay
governance estimates, a separate World Bank source (source 3, not WDI). The API accepts them
only under ids with the prefix `GOV_WGI_` (`CC.EST` alone returns "indicator not found"), through
the same country/indicator URL as the WDI series, so the ingest needed no special call. The unit is
taken from the series name, "approx. -2.5 to +2.5": standard-normal units, 0 = the world average
across countries, higher = better governance. Years: 1996, 1998, 2000 and 2002–2025 (27 per country);
**1997, 1999 and 2001 were never published** and are absent (no interpolation). The vintage is
2026-09-25 (WDI series: 2026-12-16). The WDI footnote file does not cover WGI, so these series
carry no `notes` (`hasFootnotes: false` in `WB_SERIES` keeps them out of the footnote extract and
its coverage check). WGI estimates carry margins of error (the source publishes standard errors,
not ingested here), and small year-to-year differences, or small gaps between countries, are
often within them; they are indicators of perception, not measurements.

**Footnotes (`notes`).** The World Bank publishes per-year footnotes, such as a break in series
or an estimated value. A break in series means values before and after it are not directly
comparable, so the data keeps that information instead of dropping it at ingest.

- *Source.* The footnote API endpoint returns "Data not found", so footnotes come from
  `WDIfootnote.csv` in the full WDI bulk download
  (`https://databank.worldbank.org/data/download/WDI_CSV.zip`). That file is read with HTTP
  range requests, fetching only this member.
- *The raw file is a filtered extract.* The full download (≈283 MB) and even
  `WDIfootnote.csv` alone (≈77 MB, ~846,000 rows) are too large to commit.
  `data/raw/worldbank/WDIfootnote_extract.csv` keeps the original header and every record for
  our countries (HUN, CZE, POL, SVK) and our footnote-bearing series (`FOOTNOTE_SERIES`: every WDI series in `WB_SERIES`, not the WGI), each copied byte for byte from the
  original in original order. Records are split quote-aware, since some descriptions in the
  file contain line breaks.
- *Manifest.* `WDIfootnote_extract.manifest.json` records the source URL, retrieval date, the
  archive's size, `Last-Modified` and ETag, and the original `WDIfootnote.csv`'s size, SHA-256,
  CRC-32 and date. It also records the filter applied and the number of rows kept.
- *Codes.* Each footnote text is split into sentences. A sentence that is exactly "Break in
  series.", "Estimated." or "Preliminary." (ignoring case) gets `break_in_series`,
  `estimated` or `preliminary`. A sentence beginning with "Estimated" or "Extrapolated" is an
  estimate and also gets `estimated`, e.g. "Estimated by the government." or "Extrapolated
  assuming the same growth rate as previous 6 months." (Polish population, 2018–2020 and
  2025). Any other sentence adds `other`; no current footnote does. A footnote can carry
  several codes, e.g. "Estimated. Preliminary." gets `["estimated", "preliminary"]`. The text
  is always kept verbatim.
- The ingest fails if the extract does not cover every country and series it ingests, so a
  missing note cannot be mistaken for "no footnote". It prints any footnote it could not
  attach because the year has no value.
- *Propagated to computed statistics.* Every statistic versus peers inherits the note codes of
  the input values it used, as `notes_inherited` (see
  [Computed statistics](#computed-statistics-dataprocessedcomputed)). For a derived series
  (see [`derived_series.csv`](#derived_seriescsv-series-the-source-derives-from-others)), that
  includes the notes on its inputs.
- *Build check.* Hungary `tfr` 2012 must carry a `break_in_series` note. Provenance: the
  diagnostic's reading of `WDIfootnote.csv`; not independently verified by hand.

**Consistency check.** For every country and year where all three exist, `gdp_ppp /
population` must match `gdp_pc_ppp` within 0.5%. This is an identity between the World Bank's
own series, not a hand-supplied value. With the 2026-07-13 vintage it held in all 144
country-years (1990–2025) to about 6 × 10⁻¹³ %, so the per-capita series is GDP divided by
population. The December 2026 refresh (2026-12-16) briefly left GDP per capita behind population, with a
deviation of −0.41% (Hungary 2022); the re-ingest of 2026-12-17 (adding education, net migration
and governance) refreshed GDP and GDP per capita to the 2026-12-16 update as well, and the
identity again holds to about 6 × 10⁻¹³ %. That re-ingest revised GDP per capita values:
Hungary 2022 (40,610.97 to 40,445.22) and 2025, Czechia 2025, Poland 2024 and 2025 (also GDP),
Slovakia 2025; no other value moved by more than floating-point noise, only the vintage of the
GDP series changed (2026-11-11 to 2026-12-16).

### AMECO (European Commission, DG ECFIN)

One bulk archive per chapter (`https://ec.europa.eu/economy_finance/db_indicators/ameco/documents/ameco<N>.zip`),
all countries. `npm run ingest:ameco` downloads each used chapter once (seven small requests);
`npm run ingest:ameco -- --download=2,3,6,13,16,18` downloads only those chapters and reads the
others (here chapter 7) from the raw files already on disk. The processed file is always written
from all chapters.

| Series | Indicator | Measures | Unit | Chapter / vintage |
|---|---|---|---|---|
| `HUN.3.1.0.0.RWCDC` | `real_compensation_per_employee` | Real compensation per employee, total economy, deflated by the private consumption deflator | `National currency: 2020 = 100` (index) | 7 / 2026-06-02 |
| `HUN.3.1.0.0.RWCDV` | `real_compensation_per_employee` | Real compensation per employee, total economy, deflated by the GDP deflator | `National currency: 2020 = 100` (index) | 7 / 2026-06-02 |
| `HUN.1.0.319.0.UBLG` | `gg_net_lending_gdp` | General government net lending (+) / net borrowing (−), ESA 2010 | `Percentage of GDP at current prices (excessive deficit procedure)` | 16 / 2026-11-27 |
| `HUN.1.0.319.0.UDGG` | `gg_gross_debt_gdp` | General government consolidated gross debt (Maastricht, ESA 2010 based), year-end | same | 18 / 2026-11-24 |
| `HUN.1.0.319.0.URTG` | `gg_revenue_gdp` | Total revenue, general government, ESA 2010 | same | 16 / 2026-11-27 |
| `HUN.1.0.319.0.UUTG` | `gg_expenditure_gdp` | Total expenditure, general government, ESA 2010 | same | 16 / 2026-11-27 |
| `HUN.1.0.0.0.UIGT_UVGD` | `gfcf_gdp` | Gross fixed capital formation, total economy, as % of GDP (**derived**, see below) | `Percentage of GDP at current prices (derived: ...)` | 3 and 6 / 2026-11-24 |
| `HUN.1.0.0.0.ZCPIH` | `hicp_index` | Harmonised index of consumer prices, all items, annual average | `2025 = 100` (index) | 2 / 2026-11-24 |
| `HUN.1.0.99.0.XNE` | `eur_exchange_rate` | National currency units per euro, annual average | `Annual average, 1 ECU/EUR = ... units of national currency` | 13 / 2026-11-24 |

Years: public finance 1995–2028 for all four; investment rate 1990–2028 (HU 1970, PL 1980);
HICP from 1995 (HU, CZ), 1996 (PL), 1997 (SK); exchange rate from 1980 (HU, PL), 1990 (CZ), 1993
(SK). Last actual year 2025; 2026 onward are Commission forecasts (see below).

**Choices.** The "319" unit variant is the percentage of GDP at current prices; the same code
exists in national currency and EUR variants. UBLG (ESA 2010) rather than UBLGE (excessive deficit
procedure notification) for net lending, and UDGG rather than UDGGL (linked series): in the V4
they are identical to the last digit in 1995–2025 (UBLG and UBLGE differ only in Slovakia's
2026–2027 forecasts, by 0.0001). **HICP rather than the national CPI (ZCPIN):** the HICP has one
definition across countries, so the V4 inflation rates are comparable, while ZCPIN follows each
national statistical office's own basket; the cost is a shorter history (from 1995–1997, against
1960–1991 for ZCPIN). The bulk files publish the HICP only as an index (rebased to 2025 = 100
in this vintage, which does not affect rates), so inflation is computed from it (see
`change.hicp_index.ZCPIH.json` and `growth_vs_peers.hicp_index.ZCPIH.json` below).

**One derived series.** AMECO's bulk files carry no investment-to-GDP ratio, so the ingest
computes `gfcf_gdp` as UIGT (gross fixed capital formation at current prices, total economy,
chapter 3) / UVGD (GDP at current prices, chapter 6) × 100 for each country and year in which
both exist, always in the same national currency unit (the ingest fails if the two units
differ, so Slovakia's koruna-to-euro switch cancels). The record carries the later of the two
chapters' vintages (both 2026-11-24 now). This is the only place an ingest computes a value.
`source_series` is `<ISO3>.1.0.0.0.UIGT_UVGD`.

**Exchange rate.** Units of national currency per euro: HUF 309.95, CZK 27.28 and PLN 4.18 in
2015. Slovakia's series is 1 from 2009 (the euro) and, before that, in AMECO's "euro-koruna"
units (1.038 in 2008, not koruna per euro), so it is not comparable with the others. The series
is shown for Hungary only and has no peer statistic: different currencies make a gap or an
index meaningless, and a growth difference of an exchange rate has no sensible reading. Its
year-on-year change is published as an own-change file instead.

**Data caveats.** Revenue and expenditure include EU transfers. A one-off item can move a
single year (Hungary's 1995 net lending is −8.6 % of GDP). No V4 country or year is missing
within the years above through 2025. HICP years before a country joined the EU are as AMECO
publishes them; the source gives no per-value notes, so none are attached.

**Not directly comparable to the KSH earnings series.** AMECO compensation includes employer
social contributions, and KSH gross earnings do not. When the employer contribution rate
changes, the two series move apart; this is notable in 2017–2018. The deflators also differ:
AMECO uses the private consumption deflator (RWCDC) or the GDP deflator (RWCDV), while KSH
uses the consumer price index.

**Forecasts:** AMECO publishes the current year onwards as Commission forecasts. A record is
flagged `forecast: true` when `year >= year(vintage)`. With the 2026 vintages, 2026 and
onward are forecasts (public finance and exchange rate to 2028, compensation to 2027) and 2025 is the last actual year.
A build check requires that no computed statistic uses a year from 2026 onward.

### KSH (Hungarian Central Statistical Office), STADAT 20.1.1.63 "Reálkeresetek alakulása"

Source page: https://www.ksh.hu/stadat_files/mun/hu/mun0191.html. The CSV export is
`mun0191.csv` in the same directory. It is semicolon-separated, ISO-8859-2, CRLF, with a space
as the thousands separator and a decimal comma. The whole table is ingested,
from 1992 onwards.

| Column (as published) | Indicator | Measures | Unit |
|---|---|---|---|
| Teljes munkaidőben foglalkoztatottak átlagkeresete, bruttó, Ft/fő/hó | `gross_earnings_monthly` | Average gross monthly earnings of full-time employees | `HUF per person per month` |
| Reálkereseti index, bruttó, előző év = 100,0% | `real_earnings_index_yoy` | Real gross earnings index: gross earnings growth deflated by the CPI | `Index, previous year = 100 (year-on-year, not a level index)` |
| Fogyasztóiár-index, előző év = 100,0% | `cpi_yoy` | Consumer price index | `Index, previous year = 100 (year-on-year, not a level index)` |

The two index series are **year-on-year** indices: each value is relative to the previous
year = 100. They are a different kind of quantity from a level index such as AMECO's
2020 = 100. They are stored exactly as published and are not chained into a level index here.

**Breaks in series, from KSH's footnotes on the page (footnote "a", on the earnings columns):**

- From 2019 the data covers all employers. Earlier years cover only enterprises with at least
  5 employees, all budgetary institutions, and non-profits significant for employment.
  Comparability across 2019 is limited.
- From 2019 net earnings are computed taking tax allowances into account. This affects the
  net columns, which are not ingested, and is recorded here for completeness.
- The page draws a comparability line ("data separated by a line have limited
  comparability") on the gross and net *level* columns above 2018 **and** above 2019. That
  puts breaks between 2017/2018 and between 2018/2019, not only at 2019. The CSV export
  carries no break markers, so `data/manual/source_notes.csv` supplies them: the
  `gross_earnings_monthly` records for 2018 and 2019 carry a `break_in_series` note whose
  text is the page's legend verbatim ("A vonallal elválasztott adatok összehasonlíthatósága
  korlátozott."). The net column is not ingested.
- Footnote "b" (only amounts paid out of wage costs) defines the real earnings index; it is
  not an event in any year, so it is not attached to records. The site shows it in the real
  earnings column's tooltip.

Footnote "b", on the real earnings index columns: the index covers only amounts paid out of
wage costs ("Csak a bérköltség terhére kifizetett összegeket tartalmazza").

Source of the earnings data, per KSH: the institutional labour statistics data collection
system (intézményi munkaügy-statisztikai adatgyűjtési rendszer).

### Eurostat (dissemination API, JSON-stat 2.0)

`npm run ingest:eurostat` makes one request per dataset, strictly one at a time with a pause
between them, filtered server-side to the V4 (`geo` HU, CZ, PL, SK; mapped to ISO3) and to the
dimensions below, with the shared retry/backoff (`fetchOk`). The raw responses are saved
unmodified as `data/raw/eurostat/<dataset>.json`. The **vintage** is the dataset's own `updated`
date (one per response, so the four countries always share it). `source_series` is the dataset
code (`prc_ppp_ind_1.A01` / `.GDP` where one response holds two series). Nothing is forecast.
Requests are in `scripts/lib/eurostat.ts` (`EUROSTAT_REQUESTS`); Eurostat's series and dimension
codes were checked against live responses.

| Series | Indicator | Filter | Unit | Years (V4) |
|---|---|---|---|---|
| `une_rt_a` | `unemployment_rate` | age Y15-74, sex T, unit PC_ACT | % of labour force, aged 15-74 | 2009–2025 |
| `une_rt_a_h` | `unemployment_rate` | the same | the same | 1997–2020 (HU, SK), 1998–2020 (CZ, PL) |
| `lfsi_emp_a` | `employment_rate` | age Y20-64, sex T, indic_em EMP_LFS, unit PC_POP | % of population, aged 20-64 | 2009–2025 |
| `lfsi_emp_a_h` | `employment_rate` | the same | the same | 1997/98–2020 |
| `prc_ppp_ind_1.A01` | `aic_pc_pps_eu` | indic_ppp VI_PPS_EU27_2020_HAB, ppp_cat18 A01 | Index, EU27 (2020) = 100: actual individual consumption per capita, PPS | 1995–2025 |
| `prc_ppp_ind_1.GDP` | `gdp_pc_pps_eu` | the same, ppp_cat18 GDP | Index, EU27 (2020) = 100: GDP per capita, PPS | 1995–2025 |
| `ilc_di12` | `gini` | age TOTAL, statinfo GINI_HND | Gini coefficient of equivalised disposable income, points (0–100) | 2005–2025 |
| `ilc_peps01n` | `arope` | age TOTAL, sex T, unit PC | % of persons, all ages (2030 definition) | 2015–2025 |
| `ilc_peps01` | `arope` | the same | % of persons, all ages (Europe 2020 definition) | 2005–2020 |

**Two series per rate, never spliced.** Eurostat holds the Labour Force Survey rates in two
datasets: the current one (`une_rt_a`, `lfsi_emp_a`; for the V4 from 2009, after the revision
under the 2021 survey regulation) and the history (`*_h`, 1992–2020, the previous methodology).
They overlap in 2009–2020 with different values (Hungary 2009 unemployment 9.7 % current, 10.0 %
earlier), so they are two series of one indicator, as AMECO's RWCDC and RWCDV are; the current
one is the default. The same holds for AROPE: `ilc_peps01n` is the definition of the EU's 2030
target (material and social deprivation, low work intensity up to age 64), back-calculated to
2015; `ilc_peps01` is the Europe 2020 definition and stops in 2020. They overlap in 2015–2020
with different values (Hungary 2015: 28.2 vs 30.6 %). The longer, consistent history is the
Europe 2020 series (2005–2020); the current definition is the default because it is the one
Eurostat continues.

**Survey year and income year.** Gini and AROPE come from EU-SILC. The year Eurostat gives is the
survey year; the incomes behind it refer to the previous calendar year. The data keep Eurostat's
year; the site states this, and the lag-1 ("t+1") cabinet column is the one that lines up the
income year with the year in office.

**Whole numbers.** The consumption and GDP indices (EU27 2020 = 100) are published as integers.
Values are stored as published; the level index versus peers built on them inherits that rounding.

**Status flags become notes.** Eurostat's `status` flags are kept: each flagged value gets one
note whose `text` is Eurostat's own label for the flag from the response (`break in time series`,
`estimated`, `provisional`, `break in time series, estimated`), with codes `break_in_series` (b),
`estimated` (e), `preliminary` (p), and `other` for any flag letter without a named code (none
occurs). So the breaks Eurostat flags (e.g. Hungary 2019 AROPE and Gini, Poland 2011 LFS) travel
into the computed statistics as inherited notes exactly like World Bank footnotes. They come
with the API, so nothing is added to `source_notes.csv`.

## Hand-maintained data (`data/manual/`)

Files here are written and reviewed by hand. No ingest script produces or overwrites them.
Each row cites the source it came from, and that source is saved unmodified under `data/raw/`.

### `cabinets.csv`: Hungarian cabinets since 1990

One row per cabinet. It holds formation dates only. End dates are **not** stored; they are
derived later from the next cabinet's formation date.

**Boundary rule**

- A cabinet starts on the day it is formed, which is the day its ministers are appointed, not
  the day parliament elects the prime minister. This follows the Hungarian constitution: the
  government is formed by the appointment of the ministers.
- A cabinet ends on the day before the next cabinet is formed. Days between a new PM's
  election and the new cabinet's formation belong to the outgoing cabinet, which serves as a
  caretaker in that interval.
- The current cabinet has an open end.
- Scope: every cabinet in office on or after 1990-01-01. No cabinet is attributed to any day
  before 1990-01-01.

Infobox end dates on Wikipedia (e.g. 2026-05-13 for the Ötödik Orbán-kormány) are ignored,
because end dates come from the rule above.

**Source tiers.** For each cabinet the tiers are tried in this order, and `tier` records which
one supplied `formation_date`:

| Tier | Source | Citation columns |
|---|---|---|
| `official` | Magyar Közlöny: the President's decision (KE határozat) appointing the cabinet's ministers. The formation date is the decision's stated effective date ("… hatállyal"), not its signing date. | `decision_number`, `kozlony_issue`, `kozlony_issue_date`, `effective_date_stated`, `signed_date`, `quote` (the effective-date phrase, verbatim) |
| `stated` | A Wikipedia sentence that explicitly states the ministers' appointment or swearing-in date. | `wp_article`, `wp_revid`, `quote` |
| `derived` | **Inference.** The most common "Hivatal kezdete" (start of office) date among the ministers in the Wikipedia members table, excluding the PM row. | `wp_article`, `wp_revid`, `derived_share` (ministers sharing that date / ministers listed) |

Every row also has `raw_file` (the saved copy in `data/raw/`), `source_url`, `retrieved`
(retrieval date) and free-text `notes`. ParlGov's `start_date` is never used as a fallback.

The online Magyar Közlöny archive (magyarkozlony.hu) starts with 1998 issue no. 1. Cabinets
formed before 1998 therefore cannot reach the `official` tier.

**`effective_date_basis`** is set on every `official` row and left empty on `stated` and
`derived` rows:

- `stated`: the KE decision states an effective date ("… hatállyal"); `formation_date` is that
  date.
- `signing`: the decision states no effective date, so the appointment takes effect on
  signing. `formation_date` is the signing date, which is also the date in the decision number
  and the issue date. This applies to 2006, 2009 and 2010.

**English names** are for display on the site; no computed file uses them.
- `display_name_en`: the compact form, the PM's surname plus a Roman numeral when the PM led more
  than one cabinet, with diacritics kept (`Horn`, `Orbán V`, `Gyurcsány II`).
- `full_name_en`: the full form (`Horn Government`, `Fifth Orbán Government`).

**`cabinet_note`** is free text describing the cabinet itself. It is currently set only on
the Németh cabinet: `pre-election transitional cabinet`.

**The Németh cabinet (1988-11-24).** It was formed before 1990 and governed until the Antall
cabinet was formed. Its formation date is stored as-is. The day allocation clips it to start at
1990-01-01, so it is attributed 1990-01-01 to 1990-05-22 and nothing earlier. In 1988 the
ministers were elected by parliament rather than appointed, so the formation rule's wording
does not strictly apply to this cabinet; because it is clipped to 1990-01-01, this has no
effect on the allocation.

**No "Gyurcsány III" cabinet.** ParlGov lists a separate cabinet from 2008-05-02, when the SZDSZ
left the coalition. Under the rule above, a new cabinet requires a new appointment of the
ministers, and there was none in 2008. The coalition change will be handled as a time-varying
attribute (governing parties) of the Második Gyurcsány-kormány when ParlGov party composition
is added.

### `processed/HUN/cabinet_years.json`: days in office per year

Built by `npm run build:cabinet-years -- --as-of=YYYY-MM-DD` from `data/manual/cabinets.csv`.
The as-of date is the cut-off; without `--as-of` it defaults to today. The file is an object:
`as_of` (the cut-off used) and `records`. There is one record per (year, cabinet) for every
calendar year from 1990 to the as-of year:

| Field | Meaning |
|---|---|
| `country` | `HUN` |
| `year` | Calendar year |
| `cabinet_key`, `cabinet_name` | From `cabinets.csv` |
| `days` | Days in office within that year, counting both ends |
| `from`, `to` | The in-year span that was counted, both inclusive |
| `partial` | `true` when the as-of date cuts the year off before 31 December; that year is counted only through `as_of` |

End date of each cabinet = the day before the next cabinet's formation date. The last cabinet
is open-ended and runs through the as-of date. The script fails, and writes nothing, unless all of
these hold:
- every day from 1990-01-01 through the as-of date belongs to exactly one cabinet (no overlaps, no gaps);
- every complete year's days sum to the length of that year (365 or 366).

The same as-of date always produces a byte-identical file. The committed file uses
`as_of` 2026-09-23.

### `peer_groups.csv`: peer group membership

Hand-maintained. There is one row per (`peer_group`, `country`). The only group is `V4`: HUN,
CZE, POL, SVK. Membership is static; time-varying membership (members joining or leaving in a
given year) is deferred.

### `source_notes.csv`: notes a source shows but does not export

Hand-maintained. Each row attaches a note to one record, identified by (`country`,
`indicator`, `source`, `source_series`, `year`), for a note the source shows in a form the
ingest cannot read. `codes` holds space-separated note codes; `text` is the source's own
wording, verbatim; `evidence` says where the note is shown and cites the saved raw file.
The source's ingest attaches the rows for that source as `notes`, just like source footnotes,
and fails if a row matches no record. A build check requires every row to be on its processed
record.

| Record | Codes | Evidence |
|---|---|---|
| HUN `gross_earnings_monthly` `ksh` 2018 | `break_in_series` | KSH STADAT 20.1.1.63 page (https://www.ksh.hu/stadat_files/mun/hu/mun0191.html, saved as `data/raw/ksh/mun0191.html`): a comparability line above the 2018 row in the gross and net earnings level columns (a top border on those cells); the legend says data separated by a line have limited comparability |
| HUN `gross_earnings_monthly` `ksh` 2019 | `break_in_series` | The same, for the line above the 2019 row; from 2019 the data cover all employers (KSH footnote a) |

### `derived_series.csv`: series the source derives from others

Hand-maintained. Each row says that the source computes one indicator from two others for
the same country and year, as `numerator / denominator`, with a `justification`. The World Bank
footnotes only the inputs, not the derived series, so a note on an input also applies to the
derived value. Every computed statistic that uses a derived series therefore inherits the notes
of its inputs' records for the same country-year (and for the year before in growth
statistics), in `notes_inherited`, alongside the record's own notes. Those entries carry
`via`, the input indicator the note is on (e.g. `"via": "population"`), so a note is never
attributed to the derived series itself. It changes no values.

| indicator | source | numerator | denominator | justification |
|---|---|---|---|---|
| `gdp_pc_ppp` | `worldbank` | `gdp_ppp` | `population` | The consistency check found GDP / population equal to GDP per capita within 6.11 × 10⁻¹³ % in all 144 V4 country-years (1990–2025, vintage 2026-07-13). Since population moved to the 2026-12-16 update ahead of GDP, five country-years deviate (largest: Hungary 2022, −0.41%). |

Each input indicator must have exactly one series from the source, or the computation fails.
In practice this brings the population footnotes (breaks in series; Polish estimates for
2018–2020 and 2025) into the GDP per capita growth and level statistics.

### `reconstructed.csv`: reconstructed input values

Hand-maintained. Each row marks a range of years of one (`country`, `indicator`, `source`)
series as reconstructed, with a `reason`. These values are **kept**: computed statistics carry
a flag instead of excluding them.

| country | indicator | source | years | reason |
|---|---|---|---|---|
| CZE, SVK | `gdp_pc_ppp` | `worldbank` | 1990–1992 | pre-1993 values published separately by the World Bank for the Czechoslovak successor states; construction method undocumented |

Czech and Slovak fertility and life expectancy before 1993 are deliberately not listed; see
[`level_vs_peers*.json`](#level_vs_peersjson-level-index-versus-the-peer-average) for why.

### ParlGov (party composition of cabinets)

`npm run ingest:parlgov` downloads `view_cabinet.csv` from ParlGov's download page
(`https://www.parlgov.org/data/parlgov-development_csv-utf-8/view_cabinet.csv`, the
continuously updated development version; stable releases are published separately on Harvard
Dataverse). The raw file covers all countries and is saved unmodified, with a manifest (URL,
dataset, retrieval date, `Last-Modified`, ETag, size, SHA-256). Processing keeps Hungary only
and writes `processed/HUN/parlgov_cabinets.json`: per ParlGov cabinet, `cabinet_id`,
`cabinet_name`, `start_date`, and per governing party (`cabinet_party` = 1)
`party_name_short`, `party_name_english`, `seats` and `election_seats_total`. `left_right` is not
read. The file used here was last modified 2025-09-20 and has 13 Hungarian cabinets, Antall
(1990) to Orbán V (2022).

ParlGov dates a cabinet from the prime minister's election, and it starts a new cabinet when
the coalition changes. Our cabinets (`cabinets.csv`) start on the ministers' appointment and
change only with a new appointment, so the two are matched by hand (next section).

### `parlgov_cabinet_map.csv` and `cabinet_parties_manual.csv`: governing parties

Hand-maintained. `parlgov_cabinet_map.csv` gives every cabinet in `cabinets.csv` exactly one
`party_data` status:
- `parlgov`: one row per ParlGov cabinet, with `parlgov_cabinet_id`, its name as ParlGov spells it
  (checked against the extract), and the `segment_start` of that party composition. The first
  segment starts on our formation date (`segment_start_source` = `cabinets.csv`). A later segment
  starts on ParlGov's `start_date` (`parlgov`). Only Gyurcsány II has one: ParlGov's Gyurcsány III
  from 2008-05-02, when the SZDSZ left the coalition, which under our rule is not a new cabinet.
- `manual`: the parties are in `cabinet_parties_manual.csv`, with a source. Only Magyar (formed
  2026-05-13, after the ParlGov data): TISZA, 141 of 199 seats, from the infobox of the Hungarian
  Wikipedia article Magyar-kormány (revision 29354547; `source_tier` stated).
- `none`: no party data, with a `note` saying why. Only Németh: a pre-election transitional
  cabinet formed in 1988, before ParlGov's Hungarian coverage starts in 1990.

`cabinet_parties_manual.csv` rows have a `kind`. A `record` supplies the parties of a `manual`
cabinet. A `correction` replaces ParlGov's party list for one mapped ParlGov cabinet
(`parlgov_cabinet_id`), with a `note` saying why. The one correction is Orbán V (ParlGov 1670):
ParlGov records the Fidesz–KDNP alliance (`Fi+KDNP`) as governing with 0 seats, and Fidesz's
117 seats on an entry (`Fi-MPSz`) marked not in government. The correction regroups ParlGov's
own figures as Fidesz 117 and KDNP 18 of 199 (`source_tier` derived). A build check requires
every corrected party's seats and seat total to equal ParlGov's row for that party and cabinet in
the raw file.

`party_display_names.csv` maps ParlGov party codes to the names shown on the site: `Fi-MPSz` →
Fidesz, `SzDSz` → SZDSZ, `FKgP` → FKGP, and `none` (ministers with no party affiliation) →
non-party. Codes not listed are shown as they are. It is presentation only: processed and
computed files keep ParlGov's codes.

Every ParlGov Hungarian cabinet must be mapped exactly once, or the build fails. ParlGov start
dates that differ from ours are noted in the map (Orbán I, Gyurcsány I, Bajnai, Orbán III, IV
and V).

## Computed statistics (`data/processed/computed/`)

### `growth_vs_peers*.json`: growth versus the peer average

One statistic, computed for several (indicator, source, series) combinations. Every statistic
versus peers, growth and level alike, is defined once in `PEER_STATS`
(`scripts/lib/vs-peers.ts`), with a `type` of `growth_diff_pp` (this section) or `level_index`
(next section). All are built together by `npm run compute:vs-peers`. The two types share one
implementation of series selection, the peer set, the completeness rule, the vintage check, the
reconstructed flag and note inheritance.

| File | Indicator | Source | Series | Default |
|---|---|---|---|---|
| `growth_vs_peers.json` | `gdp_pc_ppp` | `worldbank` | `NY.GDP.PCAP.PP.KD` | yes |
| `growth_vs_peers.real_compensation_per_employee.RWCDC.json` | `real_compensation_per_employee` | `ameco` | `<ISO3>.3.1.0.0.RWCDC` (private consumption deflator) | yes |
| `growth_vs_peers.real_compensation_per_employee.RWCDV.json` | `real_compensation_per_employee` | `ameco` | `<ISO3>.3.1.0.0.RWCDV` (GDP deflator) | no |
| `growth_vs_peers.hicp_index.ZCPIH.json` | `hicp_index` | `ameco` | `<ISO3>.1.0.0.0.ZCPIH` (HICP): **inflation** vs peers, 1998–2025 | yes |

`growth_vs_peers.index.json` lists the same table in machine-readable form. It includes
`default`, marking the series to show first when an indicator has several (exactly one per
indicator). The GDP file keeps its original name.

**No mixing.** Within one comparison, the own value and every peer value come from the same
source **and the same series**. For AMECO, the series codes differ only in the country prefix
(`HUN.3.1.0.0.RWCDC`, `CZE.3.1.0.0.RWCDC`, …). RWCDC and RWCDV are therefore two separate
comparisons in two files, never averaged or combined. Series are selected by explicit code; the
computation never takes whatever records happen to exist.

Built from the processed files of the peer group's members, `peer_groups.csv` and
`reconstructed.csv`. There is one record per (country, year, peer group):

| Field | Meaning |
|---|---|
| `country`, `year`, `peer_group` | The country, the year, and the group it is compared with (`V4`) |
| `indicator`, `source` | As in the table above |
| `source_series` | The country's own series code, e.g. `NY.GDP.PCAP.PP.KD` or `HUN.3.1.0.0.RWCDC`. The peers use the same series for their own country. |
| `own_growth` | `(value[year] / value[year-1] - 1) * 100` |
| `peer_avg` | Unweighted mean of the **other** members' growth in the same year. A country is never part of its own peer average. |
| `diff_pp` | `own_growth - peer_avg`, in percentage points |
| `peers_used` | The members averaged in `peer_avg` |
| `flags` | `["reconstructed"]` if the country's own growth or any peer growth used touches a year listed in `reconstructed.csv` for this indicator and source (either year of a growth rate counts); otherwise `[]` |
| `notes_inherited` | Optional. The source note codes of every input value used (own and peers, both the year and the year before), as a list of `{ "country", "codes", "via"? }`, one entry per country and `via`, codes sorted. `via` names the input indicator the notes are on when it is not the statistic's own (e.g. `population` for GDP per capita, see `derived_series.csv`); it is omitted for notes on the statistic's own indicator. Absent (never empty) when no input carries a note. AMECO inputs carry no notes. |
| `vintage` | The source vintage of every input value used (all inputs must share one vintage, or the computation fails) |

Values are stored at full precision. Rules:
- A year is computed only if the country and **all** its peers have values for both the year
  and the year before. Otherwise it is skipped; no partial peer sets are used. The compute
  script prints the skipped years. GDP: 1990 for every country, since there is no 1989 value.
  HICP inflation: 1995–1997 (the Slovak HICP starts in 1997, so 1998 is the first year all
  four have this and the year before). Real compensation (both series): 1991–1995, because Hungary's and Slovakia's AMECO series
  start in 1995 (Czechia 1993, Poland 1991). The first computed year is 1996.
- A comparison fails if any member has no records for its named series.
- Only actual values are used (`forecast: false`). AMECO's 2026–2027 forecasts are therefore
  excluded; World Bank values are never forecasts.
- `reconstructed.csv` currently lists World Bank GDP only, so the AMECO comparisons carry no
  reconstructed flags. The flag is matched on (country, indicator, source), not assumed.

**Build check.** `npm run build` runs `scripts/check-computed.ts` after type-checking. It
recomputes every statistic in `PEER_STATS`, and both indexes, from the processed inputs. It fails
if any committed file differs from that result (a stale output). It also checks one known value: Hungary, 2015, V4 must give
`diff_pp` = −0.7439 (tolerance 0.0001). That value was computed by hand by the Strategist from
the four countries' `gdp_pc_ppp` values for 2014 and 2015 as stored in the processed files. It
checks the arithmetic, not the data; the input values are being checked separately against the
World Bank website.
A second known value covers real compensation: Hungary, 2015, V4, series RWCDC must give
`diff_pp` = −1.4421 (tolerance 0.0001). The Strategist computed it by hand from the four
countries' 2014 and 2015 RWCDC levels, reported verbatim from the processed AMECO files before
the check existed. It checks the arithmetic, not the data.

### `level_vs_peers*.json`: level index versus the peer average

Where a country stands relative to its peers, as opposed to which way it moved (growth). The
index for country c in year y is `value_c[y] / mean(value_p[y] for the other members p) * 100`:
100 means the unweighted average of the other members, and the country is never part of its own
average.

| File | Indicator | Source | Series | Years |
|---|---|---|---|---|
| `level_vs_peers.gdp_pc_ppp.NY.GDP.PCAP.PP.KD.json` | `gdp_pc_ppp` | `worldbank` | `NY.GDP.PCAP.PP.KD` | 1990–2025 |
| `level_vs_peers.tfr.SP.DYN.TFRT.IN.json` | `tfr` | `worldbank` | `SP.DYN.TFRT.IN` | 1960–2024 |
| `level_vs_peers.aic_pc_pps_eu.prc_ppp_ind_1.A01.json` | `aic_pc_pps_eu` | `eurostat` | `prc_ppp_ind_1.A01` | 1995–2025 |
| `level_vs_peers.life_expectancy.SP.DYN.LE00.IN.json` | `life_expectancy` | `worldbank` | `SP.DYN.LE00.IN` | 1960–2024 |
| `level_vs_peers.health_exp_gov_pc_ppp.SH.XPD.GHED.PP.CD.json` | `health_exp_gov_pc_ppp` | `worldbank` | `SH.XPD.GHED.PP.CD` | 2000–2023 |

`level_vs_peers.index.json` lists them with `type`, `default` and, as the growth index does,
`cabinet_summary_file`. The rules are those of the
growth statistics: one source and one series per comparison, selected by explicit code; actual
values only; a year is computed only if the country and **all** its peers have a value for it;
mixed vintages fail. One record per (country, year, peer group):

| Field | Meaning |
|---|---|
| `country`, `year`, `peer_group`, `indicator`, `source`, `source_series` | As for growth |
| `own_value` | The country's value in the year |
| `peer_avg` | Unweighted mean of the other members' values in the year |
| `index` | `own_value / peer_avg * 100` |
| `peers_used` | The members averaged in `peer_avg` |
| `flags` | `["reconstructed"]` if the country's or any peer's value for the year is listed in `reconstructed.csv`; otherwise `[]` |
| `notes_inherited` | Optional. The note codes of every input value used that year (own and peers), as a list of `{ "country", "codes", "via"? }`, as for growth. Absent (never empty) when none. Fertility inputs carry notes of their own (no `via`); GDP per capita inherits those of population and GDP (`via` set; see `derived_series.csv`). |
| `vintage` | The shared source vintage of every input |

**Czechia and Slovakia before 1993: demographic values are not flagged.** For these years the
World Bank's fertility and life expectancy values refer to the territory of today's successor
state. The World Bank cites the Czech and Slovak national statistical offices as their sources,
and Czechoslovakia collected vital statistics by constituent republic. They are therefore treated
as collected regional data, not reconstructions, and `reconstructed.csv` has no rows for them.
GDP is different: Czechoslovak national accounts were compiled at federal level, and the World
Bank does not document how the pre-1993 values were split between the successor states, so
Czech and Slovak GDP per capita for 1990–1992 is flagged. This treatment is a judgement, open to
revision.

**Build checks.** Hungary, 2015, V4 must give `index` = 88.05 for `gdp_pc_ppp`, 102.10 for
`tfr` and 97.47 for `life_expectancy` (tolerance 0.01 each). The Strategist computed them by
hand from the four countries' 2015 values: for GDP, as reported verbatim in an earlier report;
for fertility and life expectancy, as reported verbatim from the processed files before these
checks existed. They check the arithmetic, not the data. Every level file and its index must
also match a fresh computation. The 2025 Hungary `gdp_pc_ppp` record must inherit an
`estimated` code from Poland, which comes from Poland's 2025 population footnote
("Extrapolated assuming the same growth rate as previous 6 months.") via `derived_series.csv`.
Provenance: the footnote extract as reported in an earlier step; not independently verified.

### `cabinet_summary_vs_peers*.json`: provisional average vs V4, per cabinet

> **This is not the GAP statistic.** The cumulative GAP statistic is not yet specified. The
> "provisional average vs V4" is a descriptive placeholder, used so that the numbers can be
> looked at by cabinet before the real statistic is designed.

Built by `npm run compute:cabinet-summary`. There is one file per growth-vs-peers statistic in
`PEER_STATS` (level statistics get a different kind of summary; see the next section), all computed by the same code; each statistic's `cabinetSummaryFile` names its
output:

| File | From |
|---|---|
| `cabinet_summary_vs_peers.json` | GDP per capita (`growth_vs_peers.json`) |
| `cabinet_summary_vs_peers.real_compensation_per_employee.RWCDC.json` | real compensation, RWCDC |
| `cabinet_summary_vs_peers.real_compensation_per_employee.RWCDV.json` | real compensation, RWCDV |

`growth_vs_peers.index.json` also lists each statistic's `cabinet_summary_file`. Each summary is
built from `processed/HUN/cabinet_years.json` (days) and its statistic's file (Hungary's
`diff_pp` versus V4). The same rules apply to every statistic: day weighting, uncovered days
excluded from the denominator, 365-day qualification, and inherited reconstructed flags and
source notes. Since
real compensation starts in 1996, Németh, Antall and Boross have no covered days for it. For
each cabinet:

```
provisional average vs V4 = sum over years (days in office that year × diff_pp that year)
                            / sum of those days
```

A year with no `diff_pp` (1990, and anything after 2025) contributes nothing, and its days are
excluded from the denominator.

**Two attribution rules, shown side by side.** Neither is presented as correct:
- **Same year, "t" (lag 0):** days in office in year y are weighted by `diff_pp` of year y.
  This assumes a cabinet's record shows in the years it governed.
- **Following year, "t+1" (lag 1):** days in office in year y are weighted by `diff_pp` of year
  y+1. This assumes economic policy acts with a lag. Days whose y+1 has no `diff_pp`
  (currently 2025 onwards) are uncovered and excluded from the denominator.

For cabinets that changed around crisis years, the two rules give materially different numbers.

The file is an object, `as_of` (from `cabinet_years.json`) plus `records`. The top-level
average fields are lag 0; lag 1 is nested under `lag1`:

| Field | Meaning |
|---|---|
| `cabinet_key`, `cabinet_name`, `prime_minister`, `formation_date` | From `data/manual/cabinets.csv` |
| `end_date` | Day before the next cabinet's formation; `null` while in office |
| `peer_group` | `V4` |
| `source_series` | Hungary's series code for the statistic, e.g. `NY.GDP.PCAP.PP.KD` or `HUN.3.1.0.0.RWCDC` |
| `days_total` | Days in office from 1990-01-01 through `as_of` |
| `days_covered` | Days in years that have a `diff_pp`; only these are weighted |
| `provisional_avg_vs_v4` | The weighted average in pp, full precision; `null` if no day is covered (Németh, Magyar) |
| `years_used` | Years that contributed |
| `flags` | `["reconstructed"]` if any year used carries that flag |
| `notes_inherited` | Optional. The `notes_inherited` of every growth record whose `diff_pp` was used, merged per country and `via`, codes sorted; absent (never empty) when none |
| `qualified` | Lag 0: `days_covered` ≥ `QUALIFYING_DAYS` (365) |
| `lag1` | The same average under the t+1 rule: `lag` (1), `days_covered`, `provisional_avg_vs_v4`, `years_used` (years whose days were counted), `diff_years_used` (years whose `diff_pp` was used, i.e. `years_used` + 1), `flags` (flags of the `diff_pp` values actually used), `notes_inherited` (likewise, optional) and `qualified` |

**Qualification.** A short cabinet's average is dominated by one or two years, so it should
not be read on the same footing as a full term's. This works like baseball-reference's rate
stats, which need a minimum number of plate appearances before a player qualifies. Here an
average is `qualified` when its rule's `days_covered` is at least `QUALIFYING_DAYS` = 365, a
single named constant in `scripts/lib/qualification.ts`. Each rule has its own flag.
Unqualified averages are still computed and stored. The preview shows them in italics with a
‡ marker. As of 2026-09-23 the unqualified cabinets are Németh, Boross and Magyar under both
rules.

The average is descriptive, not causal: it shows how Hungary's growth compared with the other
V4 countries while a cabinet was in office, not what the cabinet caused.

**Build check.** `scripts/check-computed.ts` recomputes this file (from a fresh growth
computation) and fails if the committed file is stale. It also checks one known value: the
Bajnai cabinet must give −3.46 (tolerance 0.01). The Strategist computed that value by hand
from the two-decimal figures in the growth-vs-peers report (2009: 260 days, −3.79; 2010:
148 days, −2.89). It checks the day-weighting logic, not the underlying data. A second known
value checks the lag: Bajnai under lag 1 must give −2.15 (tolerance 0.01). The Strategist
computed it by hand from the same two-decimal figures (days in 2009: 260, weighted by the 2010
diff of −2.89; days in 2010: 148, weighted by the 2011 diff of −0.86). It checks the lag logic,
not the data. A third check asserts the exact sets of unqualified cabinets (lag 0 and lag 1:
Németh, Boross, Magyar). The Strategist derived them from the days-covered figures in the
two-lag report, not from any external artifact.

For real compensation, series RWCDC, there are three more checks: Bajnai lag 0 = −7.03, Bajnai
lag 1 = −3.55 (tolerance 0.01), and unqualified cabinets under both lags = exactly Németh,
Antall, Boross, Magyar. The Strategist computed them by hand from the two-decimal RWCDC
`diff_pp` values in the real-compensation report (2009: −7.66, 2010: −5.92, 2011: +0.62; Bajnai
days 260 in 2009 and 148 in 2010) and from the series' start year (1996). They check the
weighting, lag and qualification logic, not the data. Every summary file must also match a
fresh computation.

A known annotation checks note inheritance: the GDP summary for the Fifth Orbán cabinet, lag
0, must carry `POL` `estimated` via `population`. Provenance: it follows from the year-level
notes on Polish population for 2022–2025, the `diff_pp` years this summary uses; not
independently verified.

### `cabinet_summary_level_vs_peers*.json`: entry and exit index, per cabinet

A level has no meaningful day-weighted average, so the cabinet summary of a level statistic
asks a different question: where did Hungary stand when the cabinet took over, and where when it
handed over? Each statistic's `cabinetSummaryFile` in `PEER_STATS` names its output, and
`npm run compute:cabinet-summary` builds these together with the growth summaries. The summary
kind follows the statistic's `type`; cabinet terms, end dates and qualification are shared code.

| File | From |
|---|---|
| `cabinet_summary_level_vs_peers.gdp_pc_ppp.NY.GDP.PCAP.PP.KD.json` | GDP per capita level index |
| `cabinet_summary_level_vs_peers.tfr.SP.DYN.TFRT.IN.json` | fertility level index |
| `cabinet_summary_level_vs_peers.life_expectancy.SP.DYN.LE00.IN.json` | life expectancy level index |

**The majority-year rule.**
- Each calendar year belongs to the cabinet that was in office for the majority (more than half)
  of its days, according to `processed/HUN/cabinet_years.json`. For the current, partial year,
  only the days counted so far (through `as_of`) are used. **So the current year's majority depends
  on `as_of`**: as of 2026-09-23, 2026 belongs to the Magyar cabinet by 134 days to 132.
- If no cabinet holds a strict majority of a year's days (including a tie), the computation
  fails instead of picking one.
- Lag 0 ("t"): entry year = the year before the cabinet's first majority year; exit year = its
  last majority year.
- Lag 1 ("t+1"): entry year = the first majority year; exit year = the year after the last
  majority year.
- A cabinet with no majority year (Németh, whose only counted year is 1990) gets no values.
- `entry_index` and `exit_index` are Hungary's level index for those years. `change` =
  `exit_index − entry_index`, in index points. If only one of the two years has a value, that
  value is stored and `change` is left empty (`null`).

**Chaining.** Majority years are consecutive and each belongs to exactly one cabinet, so every
cabinet's entry year is the previous cabinet's exit year, under both lags. The changes therefore
sum to the change over the whole period: the last exit index minus the first entry index,
provided no cabinet between them lacks a change.

There are two records per cabinet, one for each lag:

| Field | Meaning |
|---|---|
| `cabinet_key` | As in `cabinets.csv` |
| `lag` | 0 or 1 |
| `majority_years` | The cabinet's majority years (empty if none) |
| `entry_year`, `entry_index` | See above; the year is `null` without majority years, the index `null` without a value |
| `exit_year`, `exit_index` | Likewise |
| `change` | `exit_index − entry_index`, or `null` unless both exist |
| `qualified` | The cabinet's total days in office since 1990-01-01 ≥ 365 (the same `QUALIFYING_DAYS` as above). Unqualified cabinets keep their values. |
| `flags` | Flags of the entry and exit years' level records |
| `notes_inherited` | Optional. Notes of the entry and exit years' level records, merged per country and `via`, codes sorted; absent (never empty) when none. |

The file is `{ "as_of": ..., "records": [...] }`, like the growth summaries.

**Build checks.** Every level summary must match a fresh computation. The lag-0 majority years,
entry year and exit year of every cabinet must match a table derived by hand by the Strategist
from `cabinet_years.json` as of 2026-09-23. That checks the rule, not the data. The table is
valid only for that `as_of`: if `cabinet_years.json` has a different one, the check fails with a
message asking for the table to be re-derived. For each level statistic and lag, the non-empty
changes must also sum to the last exit index minus the first entry index (chaining). A gap in the
chain is reported and the comparison is skipped for that statistic and lag.

Two known values check the entry/exit lookup and the subtraction, not the underlying data. Lag 0,
GDP per capita, Horn: `change` = −7.2194. Lag 0, fertility, Második Orbán: `change` = +8.7210
(tolerance 0.0001 each). The Strategist computed both by hand as exit minus entry from the
full-precision level-index values reported by an earlier run (GDP 1998 97.57249072472214 and
1994 104.79191431680688; fertility 2013 99.7555012224939 and 2009 91.0344827586207).

### `diff_vs_peers*.json`: level gap versus the peer average (percentage indicators)

For indicators that are themselves percentages (health spending as % of GDP, the private share
of health spending), neither a growth rate nor an index of the share is meaningful to read.
The same statistic is used for the governance estimates (index points) and net migration per
1,000 population (persons per 1,000): no new statistic type was needed. The field is still named
`diff_pp`, but its unit is that of the indicator: percentage points of GDP or of a share for the
percentage indicators, **index points** for the `wgi_*` indicators, **persons per 1,000
population** for `net_migration_per_1000`. The site labels each in its own unit. The statistic is
the gap:
`value_c[y] - mean(value_p[y] for the other members p)`. It is computed by the same core as the
level index (`compareWithPeers` with the level measure): one explicitly named series per
comparison, actual values only, a year only if the country and all peers have a value, one
vintage, flags and notes inherited.

| File | Indicator | Series | Years |
|---|---|---|---|
| `diff_vs_peers.health_exp_gov_gdp.SH.XPD.GHED.GD.ZS.json` | `health_exp_gov_gdp` | `SH.XPD.GHED.GD.ZS` | 2000–2023 |
| `diff_vs_peers.health_exp_current_gdp.SH.XPD.CHEX.GD.ZS.json` | `health_exp_current_gdp` | `SH.XPD.CHEX.GD.ZS` | 2000–2023 |
| `diff_vs_peers.health_exp_private_share.SH.XPD.PVTD.CH.ZS.json` | `health_exp_private_share` | `SH.XPD.PVTD.CH.ZS` | 2000–2023 |
| `diff_vs_peers.health_exp_oop_share.SH.XPD.OOPC.CH.ZS.json` | `health_exp_oop_share` | `SH.XPD.OOPC.CH.ZS` | 2000–2023 |
| `diff_vs_peers.health_exp_gov_share_of_gge.SH.XPD.GHED.GE.ZS.json` | `health_exp_gov_share_of_gge` | `SH.XPD.GHED.GE.ZS` | 2000–2023 |
| `diff_vs_peers.unemployment_rate.une_rt_a.json` (default), `….une_rt_a_h.json` | `unemployment_rate` | Eurostat `une_rt_a`, `une_rt_a_h` | 2009–2025, 1998–2020 |
| `diff_vs_peers.employment_rate.lfsi_emp_a.json` (default), `….lfsi_emp_a_h.json` | `employment_rate` | Eurostat `lfsi_emp_a`, `lfsi_emp_a_h` | 2009–2025, 1998–2020 |
| `diff_vs_peers.gini.ilc_di12.json` | `gini` | Eurostat `ilc_di12` | 2005–2025 |
| `diff_vs_peers.arope.ilc_peps01n.json` (default), `….ilc_peps01.json` | `arope` | Eurostat `ilc_peps01n`, `ilc_peps01` | 2015–2025, 2005–2020 |
| `diff_vs_peers.edu_exp_gdp.SE.XPD.TOTL.GD.ZS.json` | `edu_exp_gdp` | `SE.XPD.TOTL.GD.ZS` | 1992–2023 (1994, 1997, 1998 absent) |
| `diff_vs_peers.net_migration_per_1000.SM.POP.NETM.PER1000.json` | `net_migration_per_1000` | `SM.POP.NETM.PER1000` | 1960–2025 |
| `diff_vs_peers.wgi_corruption.GOV_WGI_CC.EST.json` | `wgi_corruption` | `GOV_WGI_CC.EST` | 1996–2025 (1997, 1999, 2001 absent) |
| `diff_vs_peers.wgi_rule_of_law.GOV_WGI_RL.EST.json` | `wgi_rule_of_law` | `GOV_WGI_RL.EST` | the same |
| `diff_vs_peers.wgi_gov_effectiveness.GOV_WGI_GE.EST.json` | `wgi_gov_effectiveness` | `GOV_WGI_GE.EST` | the same |
| `diff_vs_peers.wgi_voice.GOV_WGI_VA.EST.json` | `wgi_voice` | `GOV_WGI_VA.EST` | the same |
| `diff_vs_peers.wgi_reg_quality.GOV_WGI_RQ.EST.json` | `wgi_reg_quality` | `GOV_WGI_RQ.EST` | the same |
| `diff_vs_peers.wgi_pol_stability.GOV_WGI_PV.EST.json` | `wgi_pol_stability` | `GOV_WGI_PV.EST` | the same |

| `diff_vs_peers.gg_net_lending_gdp.UBLG.json` | `gg_net_lending_gdp` (`ameco`) | `<ISO3>.1.0.319.0.UBLG` | 1995–2025 |
| `diff_vs_peers.gg_gross_debt_gdp.UDGG.json` | `gg_gross_debt_gdp` (`ameco`) | `<ISO3>.1.0.319.0.UDGG` | 1995–2025 |
| `diff_vs_peers.gg_revenue_gdp.URTG.json` | `gg_revenue_gdp` (`ameco`) | `<ISO3>.1.0.319.0.URTG` | 1995–2025 |
| `diff_vs_peers.gg_expenditure_gdp.UUTG.json` | `gg_expenditure_gdp` (`ameco`) | `<ISO3>.1.0.319.0.UUTG` | 1995–2025 |
| `diff_vs_peers.gfcf_gdp.UIGT_UVGD.json` | `gfcf_gdp` (`ameco`, derived) | `<ISO3>.1.0.0.0.UIGT_UVGD` | 1990–2025 |

(In the AMECO files the series is the code with the country's prefix; file names carry the last
part only.) No new statistic type was needed: public finance and the investment rate are
percentages of GDP, which is exactly what `level_diff_pp` is for. **Sign reading:** a positive
gap means Hungary's value is above the V4 mean. For net lending that is a smaller deficit; for
debt, revenue, expenditure and investment it is simply a higher share, and whether that is good
depends on the use. The site therefore colours only the net lending gap (green above, red
below); the others are plain text.

`diff_vs_peers.index.json` lists them with `type` (`level_diff_pp`), `default` and
`cabinet_summary_file`. The Gini coefficient is on a 0–100 scale, so its `diff_pp` is a gap in
Gini *points* (the same arithmetic; the site labels it points). The Eurostat statistics with a
non-default series keep both under one indicator, as for AMECO. The government health spending per capita series is a level index
(`level_vs_peers.health_exp_gov_pc_ppp.SH.XPD.GHED.PP.CD.json`, 2000–2023), since it is an
amount, not a share. Record fields are those of the level index, with `diff_pp`
(`own_value - peer_avg`, in pp) in place of `index`.

### `change.*.json`: a series' own year-on-year change

For a series shown with its own change and no peer comparison: `change.eur_exchange_rate.XNE.json`
(units of national currency per euro) and `change.hicp_index.ZCPIH.json` (HICP inflation for
every V4 country, so the site can show Hungary's inflation from 1996 although the peer
statistic starts in 1998). One record per country and year, defined in `OWN_CHANGES`
(`scripts/lib/vs-peers.ts`) and written by `npm run compute:vs-peers`: `value`, `previous`,
`change_pct` = `(value / previous - 1) * 100`, `vintage`; actual values only, a year needs both
it and the year before, one vintage. `change.index.json` lists them. A build check compares each
with a fresh computation, and HUF per EUR 2014 308.680768 → 2015 309.953158 gives +0.4122 %.

### `cabinet_summary_diff_vs_peers*.json`: average gap per cabinet

The same summary as for growth (`cabinet_summary_vs_peers*.json`, same schema and code): the
day-weighted mean of Hungary's yearly `diff_pp`, under lag 0 (days in year y weighted by the gap
in y) and lag 1 (by the gap in y+1, since a year's spending follows the budget adopted the year
before), uncovered days left out, 365-day qualification. For these statistics the field
`provisional_avg_vs_v4` is the plain average gap in the statistic's own unit (pp, index points or
persons per 1,000), not a placeholder for another statistic. The data begin in 2000, so Németh, Antall, Boross and Horn have no covered days and
the First Orbán cabinet's lag-0 average covers 2000–2002 only.

**Build checks.** Every file, its index and its cabinet summary must match a fresh
computation. Known values (tolerance 0.0001): Hungary 2015 government health spending
gap −0.6476 pp, and the Bajnai cabinet's average gap −0.5328 (lag 0) and −0.4492 (lag 1);
Hungary 2015 government spending per capita level index 76.59 (tolerance 0.01). They were
computed by hand in a separate script from the raw World Bank responses (vintage 2026-12-16),
not through this code; they check the arithmetic and the lag logic. The unqualified cabinets
are Németh, Antall, Boross, Horn and Magyar under both lags, plus Orbán V under lag 1 (its
only gap year after 2022 is 2023). **Education, governance and net migration known values** (tolerance 0.0001): Hungary 2015 gap
and Bajnai average gap (lag 0, lag 1): education (% of GDP) −0.5307, +0.4975, +0.3221; control
of corruption (index points) −0.3658, −0.0632, −0.1811; net migration per 1,000 +1.0642,
+0.1717, −0.8486. Computed by hand in a separate Python script (`python3 -I`) from the raw World
Bank responses in `data/raw/worldbank`, not the processed JSON (vintages: WDI series 2026-12-16,
WGI 2026-09-25; Bajnai days 260 in 2009 and 148 in 2010); the inputs are listed beside the check
in `scripts/check-computed.ts`. Also checked: every governance statistic exists for 1996, 1998,
2000, 2002 and 2025 and for none of 1997, 1999, 2001. **Identity check:** for every V4 country-year, current ×
(1 − private share) − government must lie between −0.001 and 0.02 pp of GDP (the external
financing remainder; largest found 0.009, Poland 2013).

**AMECO build checks.** Known values (tolerance 0.0001), computed by hand in a separate Python
script that reads the raw `AMECO*.TXT` files, not the processed JSON, vintage 2026-11-24
(chapter 16: 2026-11-27); Hungary, 2015, V4: net lending gap +0.0113 (HUN −2.00281, CZE
−0.66574, POL −2.59453, SVK −2.78204), debt gap +28.3466 (75.72155 against a mean of
47.37498), investment rate 22.37337 (7827.534 / 34985.945 × 100) and gap −1.0392, inflation 0.06819 % and
diff +0.3192 pp. Bajnai cabinet (2009-04-16 to 2010-05-28, 260 and 148 days): net lending +2.0922
(lag 0) and +0.7754 (lag 1), debt +37.6645 and +35.8126, investment −1.4490 and −3.0406,
inflation diff +2.5603 and +2.2448. **Identity check:** net lending = revenue − expenditure
within 0.01 pp for every V4 country-year (largest 0.0004, Slovakia 1997). Every new file and
index must match a fresh computation.

**Eurostat statistics: which statistic type, and why.** Rates and the Gini coefficient use
`level_diff_pp` (own minus the unweighted mean of the other V4, in pp, or points for the Gini),
with the lag-0 and lag-1 cabinet averages, exactly as the health shares. The actual individual
consumption index (EU27 2020 = 100) uses `level_index` (peers = 100) with entry and exit per
cabinet, like GDP per capita and per capita health spending: it is a level of living standards
where the interesting quantity is the change over a term (convergence), which the entry/exit
summary gives and an average gap would hide. No new statistic type was needed. GDP per capita in
PPS (`gdp_pc_pps_eu`) is ingested for comparison with consumption and shown as a raw column; no
statistic is built on it (the World Bank GDP per capita series already has one).

**Build checks (Eurostat).** Known values computed by hand in a separate Python script from the
raw Eurostat responses (not through this code), vintages `une_rt_a` 2026-12-10, `ilc_di12`
2026-11-12, `ilc_peps01n` 2026-12-08, `prc_ppp_ind_1` 2026-12-17; they check the arithmetic and
the lags, not the data: Hungary 2015 unemployment gap −1.5 pp (HU 6.6, CZ 5.1, PL 7.7, SK 11.5);
Bajnai cabinet unemployment gap +0.5003 (lag 0) and +0.3997 (lag 1) (gaps 2009 +0.63333, 2010
+0.26667, 2011 +0.63333; 260 and 148 days); Hungary 2015 Gini gap +1.7667 points (28.2, 25.0,
30.6, 23.7); Hungary 2019 AROPE gap +6.1667 pp, which must carry the inherited `break_in_series`
note (HU 2019 is flagged `b`); Hungary 2015 consumption index 81.12 (63 against 82, 77, 74).
The unemployment unqualified cabinets are listed in `check-computed.ts`.

### `cabinet_register.json`: the Cabinets section

Built by `npm run compute:cabinet-register` from `cabinets.csv`, `cabinet_years.json`, the
ParlGov extract and the two files above. One record per cabinet: `prime_minister`,
`formation_date`, `end_date` (`null` while in office), `days_total` (days since 1990-01-01, from
`cabinet_years.json`), `formation_tier` and `citation` (official citations in their Hungarian
form with an English gloss, e.g. "Presidential Decision 76/2026. (V. 12.) KE, Magyar Közlöny
2026/45"), `citation_detail` (the quoted phrase), `party_data`, and `segments`. Each segment
has its `start`, the governing `parties` (largest first by seats), `coalition_seats`,
`election_seats_total` and `seat_share_pct`.

The seat share is the governing parties' seats after the election preceding the cabinet, as a
share of all seats; later changes in party strength are not reflected. It is left empty
(`null`) when seats are unknown, or when a governing party other than ParlGov's `none` entry has
0 seats (the seats cannot then be summed; `seat_share_note` says why, and the parties keep the
source's order). With the Orbán V correction and Magyar's seats, no cabinet is affected now. A
corrected segment carries `correction_note`, and hand-maintained parties carry
`party_source_tier`.

**Build checks.** The register must match a fresh computation. Every cabinet in `cabinets.csv`
must have ParlGov parties, a manual party record, or a documented "no party data" entry. Hand
corrections must equal ParlGov's own figures. Each cabinet's `days_total` must equal its total
days in `cabinet_years.json`.

## Preview page

`npm run preview` writes `preview/hungary.html`, a single self-contained static page. It has
two yearly tables, each showing Hungary's growth, the V4 average, the difference and the
cabinet(s) in office:
- GDP per capita (World Bank), 1991–2025;
- real compensation per employee, AMECO series RWCDC (private consumption deflator),
  1996–2025.

A third yearly table shows level indices: Year | Cabinet | GDP/capita index | TFR index | Life
expectancy index, from 1990 (the first year all three exist) to 2025, with Hungary's own value in
smaller type under each index and "—" where a year has no value. § marks an index with inherited
source notes; the notes are listed below the table (e.g. "PL fertility: estimated, preliminary").

A second per-cabinet table shows the level summaries: Cabinet | GDP/capita | Fertility | Life
expectancy. Each cell reads "entry → exit (change)" under lag 0, with the lag-1 values and the
years used in the tooltip. The markers are the same: ‡ unqualified (italic), † reconstructed,
§ inherited notes (listed below the table), "—" no value or no majority year.

Below them, one combined per-cabinet table has the columns: Cabinet | PM | From | To | GDP t |
GDP t+1 | Real comp. t | Real comp. t+1. The real compensation columns use the default series,
RWCDC, and are labelled as such. ‡ marks unqualified values, † reconstructed ones, and "—" no
days covered; each value's days covered is in its tooltip. `preview/` is generated output and
is git-ignored.

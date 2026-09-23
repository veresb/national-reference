# Data

```
data/raw/          unmodified source payloads, exactly as downloaded
  worldbank/       HUN_<series>.json   one World Bank v2 API response per series
  ameco/           ameco7.zip          AMECO bulk archive, chapter 7 (contains AMECO7.TXT)
                   AMECO7.TXT          extracted from ameco7.zip, byte-for-byte; refreshed with it
  ksh/             mun0191.csv         KSH STADAT table 20.1.1.63, CSV export (ISO-8859-2)
                   mun0191.html        the table's web page, kept for its "last updated" date
data/processed/    normalised records
  <ISO3>/<source>.json                 e.g. HUN/worldbank.json, HUN/ameco.json, HUN/ksh.json
```

Regenerate with `npm run ingest` (or `npm run ingest:worldbank` / `ingest:ameco` / `ingest:ksh`).
Each script replaces its own raw files and its own processed file and touches nothing else.

## Processed files

There is one file per (country, source), and each file is written by exactly one ingest
script. Two sources can therefore supply the same indicator without one overwriting the
other, and re-running an ingest replaces its whole file, so no stale records are left behind.
Consumers should glob `processed/<ISO3>/*.json` and concatenate.

Each file is a JSON array of records sorted by indicator, source, source_series and year.

## Record schema

| Field | Type | Meaning |
|---|---|---|
| `country` | string | ISO 3166-1 alpha-3 code, e.g. `HUN`. |
| `indicator` | string | Our stable indicator key: `gdp_pc_ppp`, `tfr`, `life_expectancy`, `real_compensation_per_employee`, `gross_earnings_monthly`, `real_earnings_index_yoy`, `cpi_yoy`. |
| `year` | integer | Calendar year of the observation. |
| `value` | number | Value as published. Missing source values (null / `NA`) produce no record; there are no zero placeholders. |
| `source` | string | Providing body: `worldbank`, `ameco`, `ksh`. |
| `source_series` | string | The source's own series code, e.g. `NY.GDP.PCAP.PP.KD`, `HUN.3.1.0.0.RWCDC`. KSH publishes no per-column codes, so KSH records use the table identifier (`20.1.1.63`). |
| `unit` | string | Human-readable unit. When the source's unit field is empty (World Bank), it comes from the trailing parenthetical of the series name, which is the only place the base year appears. |
| `vintage` | string | The source's own last-updated date (YYYY-MM-DD). World Bank: the response header's `lastupdated`. AMECO: the modification date of `AMECO7.TXT` inside the archive. KSH: the "Utolsó frissítés" (last updated) date stated on the table's web page. |
| `forecast` | boolean | `true` for projections rather than outturns. Only AMECO sets this; see below. |

**Uniqueness key:** (`country`, `indicator`, `year`, `source`, `source_series`).
`source_series` is part of the key because one indicator can have several series from one
source. `real_compensation_per_employee` has two AMECO series, and both are kept. Nothing in this layer
collapses, averages or picks between series.

## Series

### World Bank (World Development Indicators, API v2)

| Series | Indicator | Measures | Unit |
|---|---|---|---|
| `NY.GDP.PCAP.PP.KD` | `gdp_pc_ppp` | GDP per capita at purchasing power parity, constant prices | `constant 2021 international $` |
| `SP.DYN.TFRT.IN` | `tfr` | Total fertility rate: children a woman would bear at current age-specific fertility rates | `births per woman` |
| `SP.DYN.LE00.IN` | `life_expectancy` | Life expectancy at birth, both sexes | `years` |

### AMECO (European Commission, DG ECFIN)

| Series | Indicator | Measures | Unit |
|---|---|---|---|
| `HUN.3.1.0.0.RWCDC` | `real_compensation_per_employee` | Real compensation per employee, total economy, deflated by the private consumption deflator | `National currency: 2020 = 100` (index) |
| `HUN.3.1.0.0.RWCDV` | `real_compensation_per_employee` | Real compensation per employee, total economy, deflated by the GDP deflator | `National currency: 2020 = 100` (index) |

Compensation per employee includes employers' social contributions. It is a national-accounts
measure, not survey-based gross or net earnings. RWCDC (consumption deflator) is closer to
workers' purchasing power. RWCDV (GDP deflator) is closer to the real cost of labour to
producers.

**Not directly comparable to the KSH earnings series.** AMECO compensation includes employer
social contributions, and KSH gross earnings do not. When the employer contribution rate
changes, the two series move apart; this is notable in 2017–2018. The deflators also differ:
AMECO uses the private consumption deflator (RWCDC) or the GDP deflator (RWCDV), while KSH
uses the consumer price index.

**Forecasts:** AMECO publishes the current year onwards as Commission forecasts. A record is
flagged `forecast: true` when `year >= year(vintage)`. With the 2026-06-02 vintage, 2026 and
2027 are forecasts and 2025 is the last actual year.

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
  carries no break markers.

Footnote "b", on the real earnings index columns: the index covers only amounts paid out of
wage costs ("Csak a bérköltség terhére kifizetett összegeket tartalmazza").

Source of the earnings data, per KSH: the institutional labour statistics data collection
system (intézményi munkaügy-statisztikai adatgyűjtési rendszer).

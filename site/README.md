Run `npm install` at the repo root before building the site: the site's build uses the root's TypeScript.

# Site

The national-reference website: Next.js (App Router) with a static export, TypeScript
(strict) and Tailwind CSS. It lives in its own package so the data scripts, checks and npm
commands at the repo root are unaffected.

```
cd site
npm install            # once
npm run dev            # dev server at http://localhost:3000/countries/hungary/
npm run build          # type-check, static export to site/out/, then the rendering checks
npm run verify:browser # after a build: headless Chrome checks, JavaScript off and on
```

Pages read `../data/processed` (and `../data/manual` for cabinet names and peer groups) at
build time through `lib/data.ts`. Files are located through the published index files
(`growth_vs_peers.index.json`, `level_vs_peers.index.json`). The site selects and formats
values; it never computes a statistic (inflation and the exchange rate's change come from `change.*.json`). After changing data, re-run the data layer at the root
(`npm run build` there must pass), then rebuild the site.

`out/` is plain static HTML. Each page is written as `<route>/index.html`
(`countries/hungary/index.html`), so any static file server serves it at
`/countries/hungary/`, e.g. `python3 -m http.server -d out`. Opened directly from disk
(`file://`), the page's text and tables are all there, but its stylesheet and scripts do not
load: their paths are absolute from the site root (`/_next/...`). Serve it instead.

**No content depends on JavaScript.** The country page stacks its sections (Economy, Labour,
Demography, Health, Public finance, Living standards, Education and governance, Cabinets) with a sticky navigation bar of plain anchor links (`#economy`,
`#labour`, …, `#education-governance`). Demography's rows before 1990 sit in a second table inside a closed `<details>`
element. Column-header definitions are CSS tooltips.

**Colours.** Green and red mean above and below the peer average. They are used where higher is
better (education spending, the six governance estimates, health and economic gaps as before) and
are deliberately left off the net migration gaps: more net immigration than the peers is not better
or worse in itself. Education spending as a share of GDP is read as "more is better" only as a
simplification (it says nothing about outcomes or efficiency).

**Rendering checks** (`scripts/check-render.ts`, run by `npm run build`) read the exported HTML
(`out/countries/hungary/index.html`) and assert values already validated in the data layer
(71 checks: values in the Economy (incl. investment, inflation, exchange rate), Labour, Demography (incl. net migration), Health, Public finance, Living standards and Education and governance sections (incl. the Eurostat Labour rates), that a year without a governance value shows "—", the sign colouring and the neutral-colouring convention; in the Cabinets section,
formation dates and citations, seat shares, party display names and the Gyurcsány II segment row
with its minority label; and that the 1960 row is inside the closed earlier-years `<details>`). Cells are located by `data-year`, `data-cabinet` and `data-cell`
attributes. They check rendering, not computation.

**Browser checks** (`scripts/check-browser.ts`, `npm run verify:browser`, not part of the build
because they need Google Chrome; set `CHROME_PATH` if it is not in the default macOS location)
serve `out/` over a local static server and load the page in headless Chrome with JavaScript
disabled and then enabled. Each run checks that the eight section headings and a value from each
section are visible, that each nav link (a real mouse click) brings its heading into view below
the sticky bar, that the earlier-years `<details>` opens, and that no request fails.

**Public finance and the Economy additions.** `PublicFinanceSection` (net lending, gross debt,
revenue, expenditure) has the usual three tables, and `EconomyExtras` adds investment rate,
inflation and the exchange rate (units of national currency per euro, own change only, no V4
comparison) under the GDP per capita tables of the Economy section. **Colour convention:**
green/red for above/below the V4 mean is used only where the direction is unambiguous, i.e. the
net lending gap (above = smaller deficit). Debt, revenue, expenditure, investment rate,
inflation and exchange-rate changes are plain text (`Signed`/`GrowthAvgCell` take `neutral`),
because "higher" is not simply better. The tables show actual outturns only, not AMECO's
forecasts (2026 onward).

**Labour and Living standards (Eurostat).** Labour gains unemployment and employment rate columns
in its Standard table and a second pair of tables (rates vs V4, by year and by cabinet) with the
current series and the earlier series side by side (`components/LabourRates.tsx`). Living standards
(`components/LivingStandardsSection.tsx`, between Health and Cabinets) shows consumption per capita
in PPS, Gini and the poverty-or-exclusion rate: Standard, Advanced vs V4 and by cabinet.

**Colour convention.** Elsewhere green and red mean above and below the V4 average. For measures
where higher is not simply better (unemployment, Gini, AROPE) the gap columns are *neutral*:
plain colour, no green or red. A table cell opts in by a `data-cell` name starting with `nt-`
(rule in `app/globals.css`); the render check asserts that these cells exist and that the
employment gap, where higher is better, is not neutral. Neutral was chosen over inverted colours
because a gap in a level comparison is not a verdict, and an inverted scale would contradict the
convention of the other sections without a legend. Consumption per capita and employment keep
green above the average.

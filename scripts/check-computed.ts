/**
 * Build-time checks (run by `npm run build`).
 *
 * 1. Recomputes each computed file from its inputs and requires the committed file
 *    to match exactly, so a stale output fails the build.
 * 2. Known-value checks on the arithmetic (below).
 * 3. Known-annotation checks on the ingested data (source footnotes).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  CABINET_YEARS_FILE,
  summariseCabinetLevels,
  summariseCabinets,
  type CabinetLevelSummaryFile,
  type CabinetSummaryFile,
  type CabinetYearsFile,
} from "./lib/cabinet-summary.ts";
import {
  DIFF_STATS,
  DIFF_STATS_INDEX_FILE,
  GROWTH_STATS,
  GROWTH_STATS_INDEX_FILE,
  GROWTH_VS_PEERS_FILE,
  LEVEL_STATS,
  LEVEL_STATS_INDEX_FILE,
  MANUAL_DIR,
  OWN_CHANGES,
  OWN_CHANGES_INDEX_FILE,
  computeFromDisk,
  diffStatsIndex,
  growthStatsIndex,
  levelStatsIndex,
  ownChangeFromDisk,
  ownChangesIndex,
  type DiffVsPeers,
  type OwnChangeRecord,
  type GrowthVsPeers,
  type LevelVsPeers,
} from "./lib/vs-peers.ts";
import { PROCESSED_DIR, RAW_DIR, V4_COUNTRIES, recordKey, type ObservationRecord } from "./lib/records.ts";
import { readSourceNotes, sourceNoteKey } from "./lib/source-notes.ts";
import { CABINET_REGISTER_FILE, parseManual, registerFromDisk } from "./lib/cabinet-parties.ts";
import { parseCsv } from "./lib/csv.ts";

const failures: string[] = [];

async function requireFresh(file: string, expected: unknown, command: string): Promise<void> {
  const actual = await readFile(file, "utf-8").catch(() => "");
  if (actual !== JSON.stringify(expected, null, 2) + "\n") {
    failures.push(`${file} is missing or stale; run ${command}`);
  } else {
    console.log(`check: ${file.split("/").pop()} matches a fresh computation OK`);
  }
}

function requireClose(label: string, actual: number | null | undefined, expected: number, tolerance: number): void {
  if (actual === null || actual === undefined) {
    failures.push(`${label}: no value`);
  } else if (Math.abs(actual - expected) > tolerance) {
    failures.push(`${label}: ${actual}, expected ${expected} ± ${tolerance}`);
  } else {
    console.log(`check: ${label} = ${actual} (expected ${expected} ± ${tolerance}) OK`);
  }
}

// ---- growth vs peers ----------------------------------------------------------

// Every statistic in GROWTH_STATS, plus the index, must match a fresh computation.
const fresh = new Map<string, GrowthVsPeers[]>(); // stat file -> freshly computed results
for (const stat of GROWTH_STATS) {
  const { results } = await computeFromDisk(stat);
  await requireFresh(stat.file, results, "npm run compute:vs-peers");
  fresh.set(stat.file, results);
}
const growth = fresh.get(GROWTH_VS_PEERS_FILE) ?? []; // the GDP statistic, used by the cabinet summary below
await requireFresh(GROWTH_STATS_INDEX_FILE, growthStatsIndex(), "npm run compute:vs-peers");

// Known value: Hungary, 2015, V4 peer group, diff_pp = -0.7439 (tolerance 0.0001).
// Provenance: computed by hand by the Strategist from the four countries' gdp_pc_ppp
// values for 2014 and 2015 as stored in the processed files. It checks the
// arithmetic, not the data; the Coordinator is separately checking those input values
// against the World Bank website.
requireClose(
  "growth_vs_peers HUN 2015 V4 diff_pp",
  growth.find((r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4")?.diff_pp,
  -0.7439,
  0.0001,
);

// Known value: Hungary, 2015, V4, real_compensation_per_employee, AMECO series RWCDC,
// diff_pp = -1.4421 (tolerance 0.0001).
// Provenance: computed by hand by the Strategist from the four countries' RWCDC levels
// for 2014 and 2015 as reported verbatim from the processed AMECO files (HUN 85.43653 /
// 86.77419, CZE 80.92465 / 83.01292, POL 80.00087 / 82.21802, SVK 81.98419 / 84.99423),
// before this check existed. It checks the arithmetic, not the data.
{
  const rwcdc = GROWTH_STATS.find((s) => s.indicator === "real_compensation_per_employee" && s.series === "3.1.0.0.RWCDC");
  requireClose(
    "growth_vs_peers real_compensation_per_employee RWCDC HUN 2015 V4 diff_pp",
    (rwcdc ? fresh.get(rwcdc.file) : undefined)?.find(
      (r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4" && r.source_series === "HUN.3.1.0.0.RWCDC",
    )?.diff_pp,
    -1.4421,
    0.0001,
  );
}

// ---- level index vs peers --------------------------------------------------------

// Every level statistic, plus its index, must match a fresh computation.
const levels = new Map<string, LevelVsPeers[]>(); // stat file -> freshly computed results
for (const stat of LEVEL_STATS) {
  const { results } = await computeFromDisk(stat);
  await requireFresh(stat.file, results, "npm run compute:vs-peers");
  levels.set(stat.file, results);
}
await requireFresh(LEVEL_STATS_INDEX_FILE, levelStatsIndex(), "npm run compute:vs-peers");

// Known value: Hungary, 2015, V4, gdp_pc_ppp level index = 88.05 (tolerance 0.01).
// Provenance: computed by hand by the Strategist from the four countries' 2015
// gdp_pc_ppp values reported verbatim in an earlier report (HUN 31485.5675425634,
// CZE 42066.5759800801, POL 31700.3682364154, SVK 33507.7913603774). It checks the
// arithmetic, not the data.
{
  const gdpLevel = LEVEL_STATS.find((s) => s.indicator === "gdp_pc_ppp" && s.series === "NY.GDP.PCAP.PP.KD");
  requireClose(
    "level_vs_peers gdp_pc_ppp HUN 2015 V4 index",
    (gdpLevel ? levels.get(gdpLevel.file) : undefined)?.find(
      (r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4",
    )?.index,
    88.05,
    0.01,
  );
}

// Known values: Hungary, 2015, V4, tfr level index = 102.10 and life_expectancy level
// index = 97.47 (tolerance 0.01 each). Provenance: computed by hand by the Strategist
// from the four countries' 2015 values reported verbatim from the processed files
// before these checks existed (tfr: HUN 1.46, CZE 1.57, POL 1.32, SVK 1.4;
// life_expectancy: HUN 75.5682926829269, CZE 78.5780487804878, POL 77.4512195121951,
// SVK 76.5634146341463). They check the arithmetic, not the data.
for (const [indicator, series, expected] of [
  ["tfr", "SP.DYN.TFRT.IN", 102.1],
  ["life_expectancy", "SP.DYN.LE00.IN", 97.47],
] as const) {
  const stat = LEVEL_STATS.find((s) => s.indicator === indicator && s.series === series);
  requireClose(
    `level_vs_peers ${indicator} HUN 2015 V4 index`,
    (stat ? levels.get(stat.file) : undefined)?.find(
      (r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4",
    )?.index,
    expected,
    0.01,
  );
}

// Known annotation: the 2025 Hungary gdp_pc_ppp level-index record inherits an
// "estimated" code from Poland's 2025 population, via derived_series.csv (GDP per capita
// = GDP / population), recorded as via = "population". Provenance: from the footnote extract as reported in an earlier
// step (POL SP.POP.TOTL 2025, "Extrapolated assuming the same growth rate as previous 6
// months."); not independently verified.
{
  const gdpLevel = LEVEL_STATS.find((s) => s.indicator === "gdp_pc_ppp" && s.series === "NY.GDP.PCAP.PP.KD");
  const rec = (gdpLevel ? levels.get(gdpLevel.file) : undefined)?.find(
    (r) => r.country === "HUN" && r.year === 2025 && r.peer_group === "V4",
  );
  const label = "level_vs_peers gdp_pc_ppp HUN 2025 V4 inherits POL estimated via population";
  if (!rec?.notes_inherited?.some((n) => n.country === "POL" && n.via === "population" && n.codes.includes("estimated"))) {
    failures.push(`${label}: notes_inherited = ${JSON.stringify(rec?.notes_inherited)}`);
  } else {
    console.log(`check: ${label}: ${JSON.stringify(rec.notes_inherited)} OK`);
  }
}

// ---- provisional average vs V4 per cabinet --------------------------------------

// One summary per statistic, each built from the fresh growth results, so a stale
// growth file cannot hide here.
const cabinetsCsv = await readFile(join(MANUAL_DIR, "cabinets.csv"), "utf-8");
const cabinetYears = JSON.parse(await readFile(CABINET_YEARS_FILE, "utf-8")) as CabinetYearsFile;
const summaries = new Map<string, CabinetSummaryFile>(); // growth stat file -> summary
for (const stat of GROWTH_STATS) {
  const s = summariseCabinets({ stat, cabinetsCsv, cabinetYears, growth: fresh.get(stat.file) ?? [] });
  await requireFresh(stat.cabinetSummaryFile, s, "npm run compute:cabinet-summary");
  summaries.set(stat.file, s);
}

function checkUnqualified(label: string, summary: CabinetSummaryFile | undefined, expected: Record<string, string[]>): void {
  for (const [lag, keys] of Object.entries(expected)) {
    const actual = (summary?.records ?? [])
      .filter((r) => !(lag === "lag0" ? r.qualified : r.lag1.qualified))
      .map((r) => r.cabinet_key)
      .sort();
    if (!summary || JSON.stringify(actual) !== JSON.stringify([...keys].sort())) {
      failures.push(`${label} unqualified cabinets (${lag}): ${actual.join(", ")}; expected ${keys.join(", ")}`);
    } else {
      console.log(`check: ${label} unqualified cabinets (${lag}) = ${actual.join(", ")} OK`);
    }
  }
}

// -- GDP per capita (World Bank) --
const summary = summaries.get(GROWTH_VS_PEERS_FILE);

// Known value: Bajnai cabinet, provisional average vs V4 = -3.46 (tolerance 0.01).
// Provenance: computed by hand by the Strategist from the two-decimal values in the
// growth-vs-peers report (2009: 260 days, -3.79; 2010: 148 days, -2.89). It checks
// the day-weighting logic, not the underlying data.
requireClose(
  "cabinet summary HUN-2009-bajnai provisional_avg_vs_v4",
  summary?.records.find((r) => r.cabinet_key === "HUN-2009-bajnai")?.provisional_avg_vs_v4,
  -3.46,
  0.01,
);

// Known value: Bajnai cabinet, lag 1 ("t+1"), provisional average vs V4 = -2.15
// (tolerance 0.01). Provenance: computed by hand by the Strategist from the two-decimal
// diff_pp values in the growth-vs-peers report (days in 2009: 260, weighted by the 2010
// diff of -2.89; days in 2010: 148, weighted by the 2011 diff of -0.86). It checks the
// lag logic, not the underlying data.
requireClose(
  "cabinet summary HUN-2009-bajnai lag1.provisional_avg_vs_v4",
  summary?.records.find((r) => r.cabinet_key === "HUN-2009-bajnai")?.lag1.provisional_avg_vs_v4,
  -2.15,
  0.01,
);

// Known annotation: the GDP growth summary for the Fifth Orbán cabinet, lag 0, inherits
// notes including POL estimated via population. Provenance: follows from the year-level
// notes listed in an earlier report (Polish population 2022–2025, in the diff_pp years
// 2022–2025 this summary uses); not independently verified.
{
  const orban5 = summary?.records.find((r) => r.cabinet_key === "HUN-2022-orban-5");
  const label = "cabinet summary HUN-2022-orban-5 lag 0 inherits POL estimated via population";
  if (!orban5?.notes_inherited?.some((n) => n.country === "POL" && n.via === "population" && n.codes.includes("estimated"))) {
    failures.push(`${label}: notes_inherited = ${JSON.stringify(orban5?.notes_inherited)}`);
  } else {
    console.log(`check: ${label}: ${JSON.stringify(orban5.notes_inherited)} OK`);
  }
}

// Expected unqualified cabinets (fewer than QUALIFYING_DAYS days covered), per lag.
// Provenance: derived by the Strategist from the days-covered figures in the earlier
// two-lag report (lag 0: Németh 0, Boross 206, Magyar 0; lag 1: Németh 142, Boross 206,
// Magyar 0), not from any external artifact. It checks the threshold logic.
checkUnqualified("GDP", summary, {
  lag0: ["HUN-1988-nemeth", "HUN-1993-boross", "HUN-2026-magyar"],
  lag1: ["HUN-1988-nemeth", "HUN-1993-boross", "HUN-2026-magyar"],
});

// -- Real compensation per employee (AMECO), series RWCDC --
// Provenance for the three checks below: computed by hand by the Strategist from the
// two-decimal RWCDC diff_pp values in the real-compensation report (2009: -7.66,
// 2010: -5.92, 2011: +0.62; Bajnai days 260 in 2009 and 148 in 2010) and from the
// known start year of the series (1996). They check the weighting, lag and
// qualification logic, not the data.
{
  const rwcdcStat = GROWTH_STATS.find((s) => s.indicator === "real_compensation_per_employee" && s.series === "3.1.0.0.RWCDC");
  const rwcdc = rwcdcStat ? summaries.get(rwcdcStat.file) : undefined;
  const bajnai = rwcdc?.records.find((r) => r.cabinet_key === "HUN-2009-bajnai");
  requireClose("RWCDC cabinet summary HUN-2009-bajnai provisional_avg_vs_v4", bajnai?.provisional_avg_vs_v4, -7.03, 0.01);
  requireClose("RWCDC cabinet summary HUN-2009-bajnai lag1.provisional_avg_vs_v4", bajnai?.lag1.provisional_avg_vs_v4, -3.55, 0.01);
  checkUnqualified("RWCDC", rwcdc, {
    lag0: ["HUN-1988-nemeth", "HUN-1990-antall", "HUN-1993-boross", "HUN-2026-magyar"],
    lag1: ["HUN-1988-nemeth", "HUN-1990-antall", "HUN-1993-boross", "HUN-2026-magyar"],
  });
}

// ---- entry and exit index per cabinet (level statistics) --------------------------

// One summary per level statistic, built from the fresh level results.
const levelSummaries = new Map<string, CabinetLevelSummaryFile>(); // level stat file -> summary
for (const stat of LEVEL_STATS) {
  const s = summariseCabinetLevels({ stat, cabinetsCsv, cabinetYears, levels: levels.get(stat.file) ?? [] });
  await requireFresh(stat.cabinetSummaryFile, s, "npm run compute:cabinet-summary");
  levelSummaries.set(stat.file, s);
}

// Expected lag-0 majority years, entry year and exit year for every cabinet.
// Provenance: derived by hand by the Strategist from cabinet_years.json as of
// 2026-09-23. It checks the majority-year rule, not the data. The 2026 majority
// (Magyar 134 days vs Ötödik Orbán 132) depends on as_of, so the table is only valid
// for that as_of; on any other the check fails and the table must be re-derived.
const EXPECTED_LAG0_AS_OF = "2026-09-23";
const EXPECTED_LAG0: Record<string, [number[], number, number] | null> = {
  "HUN-1988-nemeth": null,
  "HUN-1990-antall": [[1990, 1993], 1989, 1993],
  "HUN-1993-boross": [[1994, 1994], 1993, 1994],
  "HUN-1994-horn": [[1995, 1998], 1994, 1998],
  "HUN-1998-orban-1": [[1999, 2001], 1998, 2001],
  "HUN-2002-medgyessy": [[2002, 2004], 2001, 2004],
  "HUN-2004-gyurcsany-1": [[2005, 2005], 2004, 2005],
  "HUN-2006-gyurcsany-2": [[2006, 2008], 2005, 2008],
  "HUN-2009-bajnai": [[2009, 2009], 2008, 2009],
  "HUN-2010-orban-2": [[2010, 2013], 2009, 2013],
  "HUN-2014-orban-3": [[2014, 2017], 2013, 2017],
  "HUN-2018-orban-4": [[2018, 2021], 2017, 2021],
  "HUN-2022-orban-5": [[2022, 2025], 2021, 2025],
  "HUN-2026-magyar": [[2026, 2026], 2025, 2026],
};
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
for (const stat of LEVEL_STATS) {
  const label = `level cabinet summary ${stat.indicator} lag-0 majority/entry/exit years (as of ${EXPECTED_LAG0_AS_OF})`;
  if (cabinetYears.as_of !== EXPECTED_LAG0_AS_OF) {
    failures.push(
      `${label}: the expected table is valid for cabinet_years.json as of ${EXPECTED_LAG0_AS_OF}, ` +
        `but cabinet_years.json is as of ${cabinetYears.as_of}; re-derive the table by hand for the new as_of`,
    );
    continue;
  }
  const lag0 = (levelSummaries.get(stat.file)?.records ?? []).filter((r) => r.lag === 0);
  const actual = Object.fromEntries(
    lag0.map((r) => [r.cabinet_key, r.majority_years.length === 0 ? null : [r.majority_years, r.entry_year, r.exit_year]]),
  );
  const expected = Object.fromEntries(
    Object.entries(EXPECTED_LAG0).map(([k, v]) => [k, v === null ? null : [range(...(v[0] as [number, number])), v[1], v[2]]]),
  );
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${label}: ${JSON.stringify(actual)}; expected ${JSON.stringify(expected)}`);
  } else {
    console.log(`check: ${label} match the ${lag0.length}-cabinet table OK`);
  }
}

// Known values: lag-0 change, GDP per capita level, Horn = -7.2194; fertility level,
// Második Orbán = +8.7210 (tolerance 0.0001 each). Provenance: computed by hand by the
// Strategist as exit minus entry from the full-precision level-index values reported
// in the previous run (GDP: 1998 97.57249072472214, 1994 104.79191431680688;
// fertility: 2013 99.7555012224939, 2009 91.0344827586207). They check the entry/exit
// lookup and the subtraction, not the underlying data.
for (const [indicator, series, cabinet, expected] of [
  ["gdp_pc_ppp", "NY.GDP.PCAP.PP.KD", "HUN-1994-horn", -7.2194],
  ["tfr", "SP.DYN.TFRT.IN", "HUN-2010-orban-2", 8.721],
] as const) {
  const stat = LEVEL_STATS.find((s) => s.indicator === indicator && s.series === series);
  requireClose(
    `level cabinet summary ${indicator} ${cabinet} lag 0 change`,
    (stat ? levelSummaries.get(stat.file) : undefined)?.records.find((r) => r.cabinet_key === cabinet && r.lag === 0)?.change,
    expected,
    0.0001,
  );
}

// Invariant (chaining): each cabinet's entry year is the previous cabinet's exit year,
// so the non-empty changes sum to the last exit index minus the first entry index,
// provided there is no gap in the chain between them. Gaps are reported, not summed over.
for (const stat of LEVEL_STATS) {
  for (const lag of [0, 1]) {
    const label = `level cabinet summary ${stat.indicator} lag ${lag} chained changes`;
    const chain = (levelSummaries.get(stat.file)?.records ?? []).filter((r) => r.lag === lag && r.majority_years.length > 0);
    const first = chain.findIndex((r) => r.entry_index !== null);
    const last = chain.findLastIndex((r) => r.exit_index !== null);
    if (first === -1 || last === -1 || first > last) {
      failures.push(`${label}: no chain (first entry ${first}, last exit ${last})`);
      continue;
    }
    const gaps: string[] = [];
    for (let i = first; i <= last; i++) {
      const r = chain[i]!;
      if (r.change === null) gaps.push(`${r.cabinet_key} has no change (${r.entry_year}→${r.exit_year})`);
      if (i > first && r.entry_year !== chain[i - 1]!.exit_year) {
        gaps.push(`${r.cabinet_key} enters ${r.entry_year} but ${chain[i - 1]!.cabinet_key} exits ${chain[i - 1]!.exit_year}`);
      }
    }
    if (gaps.length > 0) {
      console.log(`check: ${label}: GAP, sum not compared: ${gaps.join("; ")}`);
      continue;
    }
    const sum = chain.reduce((s, r) => s + (r.change ?? 0), 0);
    const span = chain[last]!.exit_index! - chain[first]!.entry_index!;
    const spanLabel = `${chain[first]!.cabinet_key} entry ${chain[first]!.entry_year} → ${chain[last]!.cabinet_key} exit ${chain[last]!.exit_year}`;
    if (Math.abs(sum - span) > 1e-9) {
      failures.push(`${label}: sum of changes ${sum} ≠ ${span} (${spanLabel})`);
    } else {
      console.log(`check: ${label}: sum ${sum} = ${span} (${spanLabel}, no gap) OK`);
    }
  }
}

// ---- level difference vs peers (percentage indicators) -----------------------------

// Every level-difference statistic, its index and its cabinet summary must match a
// fresh computation.
const diffs = new Map<string, DiffVsPeers[]>(); // diff stat file -> freshly computed results
const diffSummaries = new Map<string, CabinetSummaryFile>(); // diff stat file -> summary
for (const stat of DIFF_STATS) {
  const { results } = await computeFromDisk(stat);
  await requireFresh(stat.file, results, "npm run compute:vs-peers");
  diffs.set(stat.file, results);
  const s = summariseCabinets({ stat, cabinetsCsv, cabinetYears, growth: results });
  await requireFresh(stat.cabinetSummaryFile, s, "npm run compute:cabinet-summary");
  diffSummaries.set(stat.file, s);
}
await requireFresh(DIFF_STATS_INDEX_FILE, diffStatsIndex(), "npm run compute:vs-peers");

// Known values, government health spending (% of GDP), SH.XPD.GHED.GD.ZS: Hungary 2015
// diff_pp = -0.6476; Bajnai cabinet average gap -0.5328 (lag 0) and -0.4492 (lag 1)
// (tolerance 0.0001 each). Provenance: computed by hand (a separate Python script) from
// the raw World Bank responses, vintage 2026-12-16, not through this code: 2015 HUN
// 4.6434226, CZE 6.15198898, POL 4.41299105, SVK 5.30798721; gaps 2009 -0.55797,
// 2010 -0.48869, 2011 -0.37991; Bajnai days 260 in 2009 and 148 in 2010. They check
// the arithmetic and the lag logic, not the data.
{
  const stat = DIFF_STATS.find((s) => s.indicator === "health_exp_gov_gdp" && s.series === "SH.XPD.GHED.GD.ZS");
  const file = stat?.file ?? "";
  requireClose(
    "diff_vs_peers health_exp_gov_gdp HUN 2015 V4 diff_pp",
    diffs.get(file)?.find((r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4")?.diff_pp,
    -0.6476,
    0.0001,
  );
  const bajnai = diffSummaries.get(file)?.records.find((r) => r.cabinet_key === "HUN-2009-bajnai");
  requireClose("health_exp_gov_gdp cabinet summary HUN-2009-bajnai lag 0", bajnai?.provisional_avg_vs_v4, -0.5328, 0.0001);
  requireClose("health_exp_gov_gdp cabinet summary HUN-2009-bajnai lag 1", bajnai?.lag1.provisional_avg_vs_v4, -0.4492, 0.0001);
  // The data start in 2000 and end in 2023: no days covered before Orbán I or for
  // Magyar; Orbán V's lag-1 average covers only its 2022 days (gap year 2023).
  checkUnqualified("health_exp_gov_gdp", diffSummaries.get(file), {
    lag0: ["HUN-1988-nemeth", "HUN-1990-antall", "HUN-1993-boross", "HUN-1994-horn", "HUN-2026-magyar"],
    lag1: ["HUN-1988-nemeth", "HUN-1990-antall", "HUN-1993-boross", "HUN-1994-horn", "HUN-2022-orban-5", "HUN-2026-magyar"],
  });
}

// Known value: Hungary 2015 government health spending per capita (PPP) level index =
// 76.59 (tolerance 0.01). Provenance: by hand from the raw responses (HUN 1248.86087185446,
// CZE 2099.51177597414, POL 1190.70015483573, SVK 1601.40202244344).
{
  const stat = LEVEL_STATS.find((s) => s.indicator === "health_exp_gov_pc_ppp");
  requireClose(
    "level_vs_peers health_exp_gov_pc_ppp HUN 2015 V4 index",
    (stat ? levels.get(stat.file) : undefined)?.find((r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4")?.index,
    76.59,
    0.01,
  );
}

// ---- AMECO public finance, investment, inflation, exchange rate ---------------------

// Own year-on-year change files (inflation, exchange rate) must match a fresh computation.
const ownChanges = new Map<string, OwnChangeRecord[]>(); // indicator -> freshly computed results
for (const spec of OWN_CHANGES) {
  const results = await ownChangeFromDisk(spec);
  await requireFresh(spec.file, results, "npm run compute:vs-peers");
  ownChanges.set(spec.indicator, results);
}
await requireFresh(OWN_CHANGES_INDEX_FILE, ownChangesIndex(), "npm run compute:vs-peers");

// Known values, AMECO vintage 2026-11-24 (chapter 16, which holds the general
// government series: 2026-11-27), Hungary 2015, V4. Provenance: computed by hand in a
// separate Python script that reads the raw AMECO*.TXT files (not the processed JSON),
// with the percentage-of-GDP series (unit variant 319):
//   UBLG net lending: HUN -2.00281, CZE -0.66574, POL -2.59453, SVK -2.78204 -> gap +0.0113
//   UDGG gross debt:  HUN 75.72155, CZE 39.46949, POL 51.05617, SVK 51.59928 -> gap +28.3466
//   investment rate = UIGT / UVGD x 100 (national currency, Mrd): HUN 7827.534 / 34985.945
//     = 22.37337, CZE 25.67646, POL 20.24106, SVK 24.32025 -> gap -1.0392
//   inflation = HICP index 2015 / 2014 - 1: HUN +0.06819, CZE +0.29354, POL -0.70199,
//     SVK -0.34453 -> diff +0.3192 pp
//   HUF per EUR 308.680768 (2014) -> 309.953158 (2015): +0.4122 %
// Bajnai cabinet (2009-04-16 to 2010-05-28: 260 days in 2009, 148 in 2010), day-weighted
// average gap: net lending +2.0922 (t) and +0.7754 (t+1); debt +37.6645 / +35.8126;
// investment -1.4490 / -3.0406; inflation diff +2.5603 / +2.2448 (tolerance 0.0001).
// They check the arithmetic, the derived ratio and the lag logic, not the data.
{
  const diffOf = (indicator: string) => {
    const stat = DIFF_STATS.find((s) => s.indicator === indicator && s.source === "ameco");
    const file = stat?.file ?? "";
    return {
      year: (country: string, year: number) =>
        diffs.get(file)?.find((r) => r.country === country && r.year === year && r.peer_group === "V4"),
      cabinet: diffSummaries.get(file)?.records.find((r) => r.cabinet_key === "HUN-2009-bajnai"),
    };
  };
  const nl = diffOf("gg_net_lending_gdp");
  const debt = diffOf("gg_gross_debt_gdp");
  const inv = diffOf("gfcf_gdp");
  requireClose("diff_vs_peers gg_net_lending_gdp HUN 2015 diff_pp", nl.year("HUN", 2015)?.diff_pp, 0.0113, 0.0001);
  requireClose("diff_vs_peers gg_gross_debt_gdp HUN 2015 diff_pp", debt.year("HUN", 2015)?.diff_pp, 28.3466, 0.0001);
  requireClose("diff_vs_peers gfcf_gdp HUN 2015 diff_pp", inv.year("HUN", 2015)?.diff_pp, -1.0392, 0.0001);
  requireClose("diff_vs_peers gfcf_gdp HUN 2015 own value (UIGT / UVGD)", inv.year("HUN", 2015)?.own_value, 22.37337, 0.00001);
  requireClose("gg_net_lending_gdp cabinet HUN-2009-bajnai lag 0", nl.cabinet?.provisional_avg_vs_v4, 2.0922, 0.0001);
  requireClose("gg_net_lending_gdp cabinet HUN-2009-bajnai lag 1", nl.cabinet?.lag1.provisional_avg_vs_v4, 0.7754, 0.0001);
  requireClose("gg_gross_debt_gdp cabinet HUN-2009-bajnai lag 0", debt.cabinet?.provisional_avg_vs_v4, 37.6645, 0.0001);
  requireClose("gg_gross_debt_gdp cabinet HUN-2009-bajnai lag 1", debt.cabinet?.lag1.provisional_avg_vs_v4, 35.8126, 0.0001);
  requireClose("gfcf_gdp cabinet HUN-2009-bajnai lag 0", inv.cabinet?.provisional_avg_vs_v4, -1.449, 0.0001);
  requireClose("gfcf_gdp cabinet HUN-2009-bajnai lag 1", inv.cabinet?.lag1.provisional_avg_vs_v4, -3.0406, 0.0001);

  const hicp = GROWTH_STATS.find((s) => s.indicator === "hicp_index");
  const hicpFile = hicp?.file ?? "";
  const infl = fresh.get(hicpFile)?.find((r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4");
  requireClose("growth_vs_peers hicp_index HUN 2015 own inflation", infl?.own_growth, 0.06819, 0.00001);
  requireClose("growth_vs_peers hicp_index HUN 2015 diff_pp", infl?.diff_pp, 0.3192, 0.0001);
  const inflBajnai = summaries.get(hicpFile)?.records.find((r) => r.cabinet_key === "HUN-2009-bajnai");
  requireClose("hicp_index cabinet HUN-2009-bajnai lag 0", inflBajnai?.provisional_avg_vs_v4, 2.5603, 0.0001);
  requireClose("hicp_index cabinet HUN-2009-bajnai lag 1", inflBajnai?.lag1.provisional_avg_vs_v4, 2.2448, 0.0001);
  requireClose(
    "own change eur_exchange_rate HUN 2015 change_pct",
    ownChanges.get("eur_exchange_rate")?.find((r) => r.country === "HUN" && r.year === 2015)?.change_pct,
    0.4122,
    0.0001,
  );
  // The AMECO files give 2026 onward as forecasts; no statistic may use them.
  const forecastUsed = [...diffs.values(), ...[...fresh.values()]].flat().filter((r) => r.year >= 2026 && r.country === "HUN");
  if (forecastUsed.length > 0) failures.push(`computed statistics use ${forecastUsed.length} records from 2026 onward (AMECO forecasts)`);
  else console.log("check: no computed statistic uses a year from 2026 onward OK");
}

// Consistency identity: net lending = revenue - expenditure (all % of GDP, ESA 2010) within
// 0.01 pp for every V4 country and actual year (the largest found was 0.0004, Slovakia 1997).
// Provenance: an identity of the source's own accounts, not a hand-supplied value.
{
  let worst: { country: string; year: number; dev: number } | null = null;
  let compared = 0;
  for (const country of V4_COUNTRIES) {
    const am = JSON.parse(await readFile(join(PROCESSED_DIR, country, "ameco.json"), "utf-8")) as ObservationRecord[];
    const series = (indicator: string) => new Map(am.filter((r) => r.indicator === indicator && !r.forecast).map((r) => [r.year, r.value]));
    const nl = series("gg_net_lending_gdp");
    const rev = series("gg_revenue_gdp");
    const exp = series("gg_expenditure_gdp");
    for (const [year, n] of nl) {
      const r = rev.get(year);
      const e = exp.get(year);
      if (r === undefined || e === undefined) continue;
      compared++;
      const dev = Math.abs(n - (r - e));
      if (worst === null || dev > worst.dev) worst = { country, year, dev };
      if (dev > 0.01) failures.push(`${country} ${year}: net lending ${n} vs revenue - expenditure ${r - e}`);
    }
  }
  if (compared === 0) failures.push("net lending identity: no country-year has all three series");
  else console.log(`check: net lending = revenue - expenditure in ${compared} country-years (largest deviation: ${worst?.country} ${worst?.year} ${worst?.dev.toFixed(4)} pp) OK`);
}

// Consistency identity: current health expenditure = government + private + external.
// Government (% of GDP) and the private share (% of current) are published separately, so
// current x (1 - private share) - government is external financing, in % of GDP; it must
// lie between -0.001 and 0.02 for every V4 country-year (external funding is negligible
// in the V4; the largest found was 0.009, Poland 2013). Provenance: an identity of the
// source's own accounts (SHA 2011), not a hand-supplied value.
{
  let worst: { country: string; year: number; ext: number } | null = null;
  let compared = 0;
  for (const country of V4_COUNTRIES) {
    const wb = JSON.parse(await readFile(join(PROCESSED_DIR, country, "worldbank.json"), "utf-8")) as ObservationRecord[];
    const series = (indicator: string) => new Map(wb.filter((r) => r.indicator === indicator).map((r) => [r.year, r.value]));
    const current = series("health_exp_current_gdp");
    const gov = series("health_exp_gov_gdp");
    const priv = series("health_exp_private_share");
    for (const [year, g] of gov) {
      const c = current.get(year);
      const p = priv.get(year);
      if (c === undefined || p === undefined) continue;
      compared++;
      const ext = c * (1 - p / 100) - g;
      if (worst === null || ext > worst.ext) worst = { country, year, ext };
      if (ext < -0.001 || ext > 0.02) failures.push(`${country} ${year}: health spending external remainder ${ext} pp of GDP`);
    }
  }
  if (compared === 0) failures.push("health spending identity: no country-year has all three series");
  else console.log(`check: health spending current = government + private + external in ${compared} country-years (largest external: ${worst?.country} ${worst?.year} ${worst?.ext.toFixed(4)} pp) OK`);
}

// ---- Eurostat series (Labour, Living standards) -------------------------------------

// Known values, computed by hand in a separate Python script (not through this code) from
// the raw Eurostat responses in data/raw/eurostat, vintages: une_rt_a 2026-12-10, ilc_di12
// 2026-11-12, ilc_peps01n 2026-12-08, prc_ppp_ind_1 2026-12-17. They check the arithmetic,
// the weighting and the lags, not the data.
//  - Unemployment rate (une_rt_a), 2015: HU 6.6, CZ 5.1, PL 7.7, SK 11.5 -> gap -1.5 pp;
//    gaps 2009 +0.63333, 2010 +0.26667, 2011 +0.63333; Bajnai days 260 (2009) and 148 (2010)
//    -> average gap +0.5003 (t) and +0.3997 (t+1).
//  - Gini (ilc_di12), 2015: HU 28.2, CZ 25.0, PL 30.6, SK 23.7 -> gap +1.7667 points.
//  - AROPE (ilc_peps01n), 2019: HU 21.1, CZ 12.1, PL 17.9, SK 14.8 -> gap +6.1667 pp.
//  - AIC per capita in PPS (prc_ppp_ind_1, A01), 2015: HU 63, CZ 82, PL 77, SK 74 -> index 81.12.
{
  const diffOf = (indicator: string, series: string) => {
    const stat = DIFF_STATS.find((x) => x.indicator === indicator && x.series === series);
    if (!stat) throw new Error(`No diff statistic ${indicator} ${series}`);
    return { results: diffs.get(stat.file), summary: diffSummaries.get(stat.file) };
  };
  const hun = (results: DiffVsPeers[] | undefined, year: number) =>
    results?.find((r) => r.country === "HUN" && r.year === year && r.peer_group === "V4");

  const une = diffOf("unemployment_rate", "une_rt_a");
  requireClose("diff_vs_peers unemployment_rate HUN 2015 V4 diff_pp", hun(une.results, 2015)?.diff_pp, -1.5, 0.0001);
  const bajnai = une.summary?.records.find((r) => r.cabinet_key === "HUN-2009-bajnai");
  requireClose("unemployment_rate cabinet summary HUN-2009-bajnai lag 0", bajnai?.provisional_avg_vs_v4, 0.5003, 0.0001);
  requireClose("unemployment_rate cabinet summary HUN-2009-bajnai lag 1", bajnai?.lag1.provisional_avg_vs_v4, 0.3997, 0.0001);
  // The series start in 2009 and end in 2025: nothing before Gyurcsány II (105 days covered
  // of 1,042, under the qualifying threshold) and nothing for Magyar; Orbán V is qualified.
  checkUnqualified("unemployment_rate", une.summary, {
    lag0: ["HUN-1988-nemeth", "HUN-1990-antall", "HUN-1993-boross", "HUN-1994-horn", "HUN-1998-orban-1", "HUN-2002-medgyessy", "HUN-2004-gyurcsany-1", "HUN-2006-gyurcsany-2", "HUN-2026-magyar"],
    lag1: ["HUN-1988-nemeth", "HUN-1990-antall", "HUN-1993-boross", "HUN-1994-horn", "HUN-1998-orban-1", "HUN-2002-medgyessy", "HUN-2004-gyurcsany-1", "HUN-2026-magyar"],
  });

  requireClose("diff_vs_peers gini HUN 2015 V4 diff_pp", hun(diffOf("gini", "ilc_di12").results, 2015)?.diff_pp, 1.7667, 0.0001);

  const arope2019 = hun(diffOf("arope", "ilc_peps01n").results, 2019);
  requireClose("diff_vs_peers arope HUN 2019 V4 diff_pp", arope2019?.diff_pp, 6.1667, 0.0001);
  // Eurostat flags HU 2019 "b" (break in time series); it must reach the computed record as an inherited note.
  if (!arope2019?.notes_inherited?.some((n) => n.country === "HUN" && n.codes.includes("break_in_series"))) {
    failures.push("diff_vs_peers arope HUN 2019: Eurostat break flag not inherited");
  } else {
    console.log("check: diff_vs_peers arope HUN 2019 carries the inherited break_in_series note OK");
  }

  const aic = LEVEL_STATS.find((x) => x.indicator === "aic_pc_pps_eu");
  requireClose(
    "level_vs_peers aic_pc_pps_eu HUN 2015 V4 index",
    (aic ? levels.get(aic.file) : undefined)?.find((r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4")?.index,
    81.12,
    0.01,
  );
}

// Known values for the education, governance and net migration gaps (level_diff_pp, whose
// diff_pp holds percentage points of GDP, index points or persons per 1,000). Provenance:
// computed by hand in a separate Python script (run with `python3 -I`) from the raw World
// Bank responses in data/raw/worldbank, not from the processed JSON and not through this
// code. Vintages: SE.XPD.TOTL.GD.ZS, SM.POP.NETM and SP.POP.TOTL 2026-12-16; the Worldwide
// Governance Indicators (GOV_WGI_CC.EST) 2026-09-25. Bajnai days: 260 in 2009, 148 in 2010
// (2009-04-16 to 2010-05-28). They check the arithmetic and the lag logic, not the data.
//   education (% of GDP) 2015: HUN 4.49288988113403, CZE 5.71913003921509,
//     POL 4.78747987747192, SVK 4.56416988372803; gaps 2009 0.57596334, 2010 0.35975019,
//     2011 0.25597668
//   control of corruption 2015: HUN 0.1736322, CZE 0.589982, POL 0.8535735, SVK 0.1748453;
//     gaps 2009 0.00053290, 2010 -0.17519823, 2011 -0.19149427
//   net migration per 1,000 (SM.POP.NETM / SP.POP.TOTL x 1000) 2015: HUN 1.41420152,
//     CZE 0.47761918, POL 0.10232606, SVK 0.46996562; gaps 2009 0.83207779,
//     2010 -0.98829582, 2011 -0.60311767
{
  const known = [
    { indicator: "edu_exp_gdp", year2015: -0.5307, lag0: 0.4975, lag1: 0.3221 },
    { indicator: "wgi_corruption", year2015: -0.3658, lag0: -0.0632, lag1: -0.1811 },
    { indicator: "net_migration_per_1000", year2015: 1.0642, lag0: 0.1717, lag1: -0.8486 },
  ];
  for (const k of known) {
    const stat = DIFF_STATS.find((s) => s.indicator === k.indicator);
    const file = stat?.file ?? "";
    requireClose(
      `diff_vs_peers ${k.indicator} HUN 2015 V4 diff_pp`,
      diffs.get(file)?.find((r) => r.country === "HUN" && r.year === 2015 && r.peer_group === "V4")?.diff_pp,
      k.year2015,
      0.0001,
    );
    const bajnai = diffSummaries.get(file)?.records.find((r) => r.cabinet_key === "HUN-2009-bajnai");
    requireClose(`${k.indicator} cabinet summary HUN-2009-bajnai lag 0`, bajnai?.provisional_avg_vs_v4, k.lag0, 0.0001);
    requireClose(`${k.indicator} cabinet summary HUN-2009-bajnai lag 1`, bajnai?.lag1.provisional_avg_vs_v4, k.lag1, 0.0001);
  }
  // Education starts in 1991-92 (all four countries from 1992) and has gaps (1994, 1997, 1998);
  // governance starts in 1996; net migration covers every year since 1960.
  const unq = (indicator: string) => diffSummaries.get(DIFF_STATS.find((s) => s.indicator === indicator)?.file ?? "");
  checkUnqualified("edu_exp_gdp", unq("edu_exp_gdp"), {
    lag0: ["HUN-1988-nemeth", "HUN-1993-boross", "HUN-2026-magyar"],
    lag1: ["HUN-1988-nemeth", "HUN-1993-boross", "HUN-2022-orban-5", "HUN-2026-magyar"],
  });
  checkUnqualified("wgi_corruption", unq("wgi_corruption"), {
    lag0: ["HUN-1988-nemeth", "HUN-1990-antall", "HUN-1993-boross", "HUN-2026-magyar"],
    lag1: ["HUN-1988-nemeth", "HUN-1990-antall", "HUN-1993-boross", "HUN-2026-magyar"],
  });
  // The World Bank publishes no governance estimates for 1997, 1999 and 2001: those years
  // must be absent for every country, not filled in.
  for (const stat of DIFF_STATS.filter((s) => s.indicator.startsWith("wgi_"))) {
    const years = new Set((diffs.get(stat.file) ?? []).map((r) => r.year));
    for (const y of [1997, 1999, 2001]) if (years.has(y)) failures.push(`${stat.indicator}: unexpected statistic for ${y}`);
    for (const y of [1996, 1998, 2000, 2002, 2025]) if (!years.has(y)) failures.push(`${stat.indicator}: missing statistic for ${y}`);
  }
  console.log("check: governance estimates have no statistic for 1997, 1999, 2001 and one for 1996, 1998, 2000, 2002, 2025 OK");
}

// ---- cabinet register (Cabinets section) ---------------------------------------------

const register = await registerFromDisk();
await requireFresh(CABINET_REGISTER_FILE, register, "npm run compute:cabinet-register");

// Every cabinet in cabinets.csv has party data from ParlGov, a manual party record, or an
// explicit, documented "no party data" entry: nothing is silently unmapped.
{
  const keys = parseCsv(cabinetsCsv).map((r) => r["cabinet_key"]!);
  const problems = keys.flatMap((k) => {
    const r = register.records.find((x) => x.cabinet_key === k);
    if (!r) return [`${k}: not in the register`];
    if (r.party_data === "none") return r.no_party_data_reason ? [] : [`${k}: "none" without a reason`];
    if (r.segments.length === 0 || r.segments.some((s) => s.parties.length === 0)) return [`${k}: ${r.party_data} without parties`];
    return [];
  });
  const summary = ["parlgov", "manual", "none"]
    .map((st) => `${st} ${register.records.filter((r) => r.party_data === st).length}`)
    .join(", ");
  if (problems.length > 0 || register.records.length !== keys.length) failures.push(`cabinet party data: ${problems.join("; ")} (${register.records.length} of ${keys.length})`);
  else console.log(`check: every cabinet has party data or a documented reason (${summary}) OK`);
}

// Hand corrections regroup ParlGov's own figures: each corrected party's seats and seat
// total must equal ParlGov's row for that party in that cabinet in the raw file (whether
// or not ParlGov marks it as governing).
{
  const raw = parseCsv(await readFile(join(RAW_DIR, "parlgov", "view_cabinet.csv"), "utf-8"));
  const corrections = parseManual(await readFile(join(MANUAL_DIR, "cabinet_parties_manual.csv"), "utf-8")).filter((c) => c.kind === "correction");
  const problems = corrections.flatMap((c) => {
    const row = raw.find((r) => r["cabinet_id"] === String(c.parlgov_cabinet_id) && r["party_name_short"] === c.party_name_short);
    if (!row) return [`${c.cabinet_key} ${c.party_name_short}: no ParlGov row in cabinet ${c.parlgov_cabinet_id}`];
    return Number(row["seats"]) === c.seats && Number(row["election_seats_total"]) === c.election_seats_total
      ? []
      : [`${c.cabinet_key} ${c.party_name_short}: ${c.seats}/${c.election_seats_total}, ParlGov ${row["seats"]}/${row["election_seats_total"]}`];
  });
  if (problems.length > 0) failures.push(`cabinet party corrections: ${problems.join("; ")}`);
  else console.log(`check: all ${corrections.length} hand-corrected party seats equal ParlGov's own figures OK`);
}

// Days in the register (shown in the Cabinets section) equal the total days in
// cabinet_years.json for every cabinet.
{
  const mismatches = register.records.flatMap((r) => {
    const days = cabinetYears.records.filter((y) => y.cabinet_key === r.cabinet_key).reduce((s, y) => s + y.days, 0);
    return days === r.days_total ? [] : [`${r.cabinet_key}: register ${r.days_total}, cabinet_years ${days}`];
  });
  if (mismatches.length > 0) failures.push(`cabinet register days: ${mismatches.join("; ")}`);
  else console.log(`check: register days equal cabinet_years.json totals for all ${register.records.length} cabinets OK`);
}

// ---- ingested data: source footnotes ---------------------------------------------

// Known note: Hungary, tfr (World Bank SP.DYN.TFRT.IN), 2012 carries a
// break_in_series note. Provenance: from the diagnostic's reading of WDIfootnote.csv
// (row "HUN","SP.DYN.TFRT.IN","YR2012","Break in series."); not independently
// verified by hand.
{
  const hun = JSON.parse(await readFile(join(PROCESSED_DIR, "HUN", "worldbank.json"), "utf-8")) as ObservationRecord[];
  const rec = hun.find((r) => r.indicator === "tfr" && r.source === "worldbank" && r.year === 2012);
  if (!rec?.notes?.some((n) => n.codes.includes("break_in_series"))) {
    failures.push(`HUN tfr 2012 (worldbank) has no break_in_series note: ${JSON.stringify(rec?.notes)}`);
  } else {
    console.log(`check: HUN tfr 2012 worldbank notes = ${JSON.stringify(rec.notes)} OK`);
  }
}

// Hand-maintained source notes (data/manual/source_notes.csv) must be on their records:
// an ingest that did not apply them would otherwise drop them silently.
{
  const notes = readSourceNotes();
  const missing: string[] = [];
  for (const n of notes) {
    const file = JSON.parse(await readFile(join(PROCESSED_DIR, n.country, `${n.source}.json`), "utf-8")) as ObservationRecord[];
    const rec = file.find((r) => recordKey(r) === sourceNoteKey(n));
    if (!rec?.notes?.some((x) => x.text === n.text && JSON.stringify(x.codes) === JSON.stringify(n.codes))) missing.push(sourceNoteKey(n));
  }
  if (missing.length > 0) failures.push(`source_notes.csv notes missing from processed records: ${missing.join(", ")}`);
  else console.log(`check: all ${notes.length} source_notes.csv notes are on their processed records OK`);
}

// Consistency identity: GDP (PPP) / population must match GDP per capita (PPP) within
// 0.5% for every country and year where all three World Bank series have a value.
// Provenance: an internal consistency identity of the source's own series (same
// base year, constant 2021 international $), not a hand-supplied value.
{
  const TOLERANCE = 0.005;
  let worst: { country: string; year: number; deviation: number } | null = null;
  let compared = 0;
  for (const country of V4_COUNTRIES) {
    const wb = JSON.parse(await readFile(join(PROCESSED_DIR, country, "worldbank.json"), "utf-8")) as ObservationRecord[];
    const series = (indicator: string, code: string) =>
      new Map(wb.filter((r) => r.indicator === indicator && r.source_series === code).map((r) => [r.year, r.value]));
    const gdp = series("gdp_ppp", "NY.GDP.MKTP.PP.KD");
    const pop = series("population", "SP.POP.TOTL");
    const perCapita = series("gdp_pc_ppp", "NY.GDP.PCAP.PP.KD");
    for (const [year, pc] of perCapita) {
      const g = gdp.get(year);
      const p = pop.get(year);
      if (g === undefined || p === undefined) continue;
      compared++;
      const deviation = g / p / pc - 1;
      if (worst === null || Math.abs(deviation) > Math.abs(worst.deviation)) worst = { country, year, deviation };
      if (Math.abs(deviation) > TOLERANCE) {
        failures.push(`${country} ${year}: gdp_ppp / population = ${g / p}, gdp_pc_ppp = ${pc} (${(deviation * 100).toFixed(4)}%)`);
      }
    }
  }
  const where = worst ? `${worst.country} ${worst.year}, ${(worst.deviation * 100).toExponential(2)}%` : "none";
  if (compared === 0) failures.push("gdp_ppp / population vs gdp_pc_ppp: no country-year has all three series");
  else console.log(`check: gdp_ppp / population matches gdp_pc_ppp within 0.5% in ${compared} country-years (largest: ${where}) OK`);
}

if (failures.length > 0) {
  console.error(`Computed-data checks failed:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}

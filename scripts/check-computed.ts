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
  summariseCabinets,
  type CabinetSummaryFile,
  type CabinetYearsFile,
} from "./lib/cabinet-summary.ts";
import {
  GROWTH_STATS,
  GROWTH_STATS_INDEX_FILE,
  GROWTH_VS_PEERS_FILE,
  LEVEL_STATS,
  LEVEL_STATS_INDEX_FILE,
  MANUAL_DIR,
  computeFromDisk,
  growthStatsIndex,
  levelStatsIndex,
  type GrowthVsPeers,
  type LevelVsPeers,
} from "./lib/vs-peers.ts";
import { PROCESSED_DIR, type ObservationRecord } from "./lib/records.ts";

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

if (failures.length > 0) {
  console.error(`Computed-data checks failed:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}

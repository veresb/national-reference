/**
 * Crude preview: one self-contained HTML page of Hungary's growth vs the V4 average
 * by year (GDP per capita; real compensation per employee, RWCDC) and its level
 * index vs the V4 average (GDP per capita, fertility, life expectancy), with the
 * cabinet(s) in office. Generated output, not committed (preview/ is git-ignored).
 *
 *   npm run preview   ->  preview/hungary.html
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  CABINET_YEARS_FILE,
  QUALIFYING_DAYS,
  type CabinetSummary,
  type CabinetLevelSummary,
  type CabinetLevelSummaryFile,
  type CabinetSummaryFile,
  type CabinetYearsFile,
} from "./lib/cabinet-summary.ts";
import {
  GROWTH_STATS,
  GROWTH_VS_PEERS_FILE,
  LEVEL_STATS,
  type GrowthVsPeers,
  type InheritedNotes,
  type LevelVsPeers,
} from "./lib/vs-peers.ts";
import type { IndicatorKey, NoteCode } from "./lib/records.ts";
import { ROOT, writeFileAtomic } from "./lib/records.ts";

const OUT = join(ROOT, "preview", "hungary.html");
const RECON = "†";
const UNQUALIFIED = "‡";
const NOTED = "§";

const COUNTRY_SHORT: Record<string, string> = { HUN: "HU", CZE: "CZ", POL: "PL", SVK: "SK" };
const NOTE_LABEL: Record<NoteCode, string> = {
  break_in_series: "break in series",
  estimated: "estimated",
  preliminary: "preliminary",
  other: "other note",
};

/** "CZ fertility: break in series; PL fertility: estimated, preliminary" */
function notesText(notes: InheritedNotes[], label: string): string {
  return notes
    .map((n) => `${COUNTRY_SHORT[n.country] ?? n.country} ${label}: ${n.codes.map((c) => NOTE_LABEL[c]).join(", ")}`)
    .join("; ");
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Two decimals with the sign always shown ("+1.23", "−0.74", "0.00"). */
function signed(n: number): string {
  const s = Math.abs(n).toFixed(2);
  if (s === "0.00") return "0.00";
  return (n > 0 ? "+" : "−") + s;
}

function signClass(n: number): string {
  const s = Math.abs(n).toFixed(2);
  return s === "0.00" ? "zero" : n > 0 ? "pos" : "neg";
}

/** "Első Gyurcsány-kormány" -> "Első Gyurcsány" */
function shortName(name: string): string {
  return name.replace(/-kormány$/, "");
}

function numCell(n: number): string {
  return `<td class="num ${signClass(n)}">${signed(n)}</td>`;
}

async function main(): Promise<void> {
  const growth = JSON.parse(await readFile(GROWTH_VS_PEERS_FILE, "utf-8")) as GrowthVsPeers[];
  const cabinetYears = JSON.parse(await readFile(CABINET_YEARS_FILE, "utf-8")) as CabinetYearsFile;
  const gdpStat = GROWTH_STATS.find((s) => s.file === GROWTH_VS_PEERS_FILE);
  if (!gdpStat) throw new Error("GROWTH_STATS has no GDP statistic");
  const summary = JSON.parse(await readFile(gdpStat.cabinetSummaryFile, "utf-8")) as CabinetSummaryFile;

  const rwcdcStat = GROWTH_STATS.find((s) => s.indicator === "real_compensation_per_employee" && s.series === "3.1.0.0.RWCDC");
  if (!rwcdcStat) throw new Error("GROWTH_STATS has no real_compensation_per_employee RWCDC statistic");
  const compensation = JSON.parse(await readFile(rwcdcStat.file, "utf-8")) as GrowthVsPeers[];
  const compSummary = JSON.parse(await readFile(rwcdcStat.cabinetSummaryFile, "utf-8")) as CabinetSummaryFile;

  const hunRows = (records: GrowthVsPeers[]) =>
    records.filter((g) => g.country === "HUN" && g.peer_group === "V4").sort((a, b) => a.year - b.year);
  const vintageOf = (records: GrowthVsPeers[]) => [...new Set(records.map((g) => g.vintage))].join(", ");

  const hun = hunRows(growth);
  const vintage = vintageOf(hun);
  const hunComp = hunRows(compensation);
  const compYears = hunComp.length > 0 ? `${hunComp[0]!.year}–${hunComp[hunComp.length - 1]!.year}` : "";

  const cabinetsIn = (year: number) =>
    cabinetYears.records
      .filter((r) => r.year === year)
      .sort((a, b) => a.from.localeCompare(b.from))
      .map((r) => shortName(r.cabinet_name))
      .join(" / ");

  const yearTable = (records: GrowthVsPeers[]) => {
    const rows = records.map((g) => {
    const cabinets = cabinetsIn(g.year);
    const recon = g.flags.includes("reconstructed");
    return `<tr${recon ? ' class="recon"' : ""}>
  <td>${g.year}${recon ? ` <span class="mark" title="reconstructed input">${RECON}</span>` : ""}</td>
  <td>${esc(cabinets)}</td>
  ${numCell(g.own_growth)}
  ${numCell(g.peer_avg)}
  ${numCell(g.diff_pp)}
</tr>`;
    });
    return `<div class="scroll">
<table>
<thead><tr><th>Year</th><th>Cabinet</th><th class="num">HU growth (%)</th><th class="num">V4 avg excl. HU (%)</th><th class="num">Diff (pp)</th></tr></thead>
<tbody>
${rows.join("\n")}
</tbody>
</table>
</div>`;
  };

  // No days covered: "—". Unqualified: italic with a marker. Otherwise plain.
  // Days covered go in the cell's tooltip.
  const avgCell = (avg: number | null, recon: boolean, qualified: boolean, daysCovered: number, daysTotal: number) => {
    const title = `title="${daysCovered} of ${daysTotal} days covered"`;
    if (avg === null) return `<td class="num na" ${title}>—</td>`;
    const marks =
      (qualified ? "" : ` <span class="mark">${UNQUALIFIED}</span>`) + (recon ? ` <span class="mark">${RECON}</span>` : "");
    return `<td class="num ${signClass(avg)}${qualified ? "" : " unq"}" ${title}>${signed(avg)}${marks}</td>`;
  };
  const lagCells = (c: CabinetSummary) =>
    [
      avgCell(c.provisional_avg_vs_v4, c.flags.includes("reconstructed"), c.qualified, c.days_covered, c.days_total),
      avgCell(c.lag1.provisional_avg_vs_v4, c.lag1.flags.includes("reconstructed"), c.lag1.qualified, c.lag1.days_covered, c.days_total),
    ].join("\n  ");

  const compByKey = new Map(compSummary.records.map((r) => [r.cabinet_key, r]));
  const cabinetRows = summary.records.map((c) => {
    const comp = compByKey.get(c.cabinet_key);
    if (!comp) throw new Error(`No real compensation summary for ${c.cabinet_key}`);
    return `<tr>
  <td>${esc(shortName(c.cabinet_name))}</td>
  <td>${esc(c.prime_minister)}</td>
  <td>${c.formation_date}</td>
  <td>${c.end_date ?? "in office"}</td>
  ${lagCells(c)}
  ${lagCells(comp)}
</tr>`;
  });
  const gdpYears = `${hun[0]?.year}–${hun[hun.length - 1]?.year}`;

  // ---- level index vs V4 ----
  const levelColumns: {
    indicator: IndicatorKey;
    heading: string;
    cabinetHeading: string;
    noteLabel: string;
    raw: (v: number) => string;
  }[] = [
    { indicator: "gdp_pc_ppp", heading: "GDP/capita index", cabinetHeading: "GDP/capita", noteLabel: "GDP per capita", raw: (v) => `$${Math.round(v).toLocaleString("en-US")}` },
    { indicator: "tfr", heading: "TFR index", cabinetHeading: "Fertility", noteLabel: "fertility", raw: (v) => v.toFixed(2) },
    { indicator: "life_expectancy", heading: "Life expectancy index", cabinetHeading: "Life expectancy", noteLabel: "life expectancy", raw: (v) => `${v.toFixed(1)} y` },
  ];
  const levelByIndicator = new Map<IndicatorKey, Map<number, LevelVsPeers>>();
  const levelCabinets = new Map<IndicatorKey, CabinetLevelSummary[]>();
  const levelVintages = new Set<string>();
  for (const col of levelColumns) {
    const stat = LEVEL_STATS.find((s) => s.indicator === col.indicator && s.isDefault);
    if (!stat) throw new Error(`LEVEL_STATS has no default ${col.indicator} statistic`);
    const records = (JSON.parse(await readFile(stat.file, "utf-8")) as LevelVsPeers[]).filter(
      (r) => r.country === "HUN" && r.peer_group === "V4",
    );
    for (const r of records) levelVintages.add(r.vintage);
    levelByIndicator.set(col.indicator, new Map(records.map((r) => [r.year, r])));
    const cabinets = JSON.parse(await readFile(stat.cabinetSummaryFile, "utf-8")) as CabinetLevelSummaryFile;
    levelCabinets.set(col.indicator, cabinets.records);
  }
  const levelYears = levelColumns.map((col) => [...levelByIndicator.get(col.indicator)!.keys()]);
  const levelFrom = Math.max(...levelYears.map((ys) => Math.min(...ys))); // first year all three exist
  const levelTo = Math.max(...levelYears.flat());
  const levelNotes: string[] = [];
  const levelRows: string[] = [];
  for (let year = levelFrom; year <= levelTo; year++) {
    const noted: string[] = [];
    const cells = levelColumns.map((col) => {
      const r = levelByIndicator.get(col.indicator)!.get(year);
      if (!r) return `<td class="num na">—</td>`;
      if (r.notes_inherited) noted.push(notesText(r.notes_inherited, col.noteLabel));
      const marks =
        (r.notes_inherited ? ` <span class="mark" title="inherited source notes">${NOTED}</span>` : "") +
        (r.flags.includes("reconstructed") ? ` <span class="mark" title="reconstructed input">${RECON}</span>` : "");
      return `<td class="num">${r.index.toFixed(2)}${marks}<br><span class="sub">${esc(col.raw(r.own_value))}</span></td>`;
    });
    if (noted.length > 0) levelNotes.push(`<li>${year}: ${esc(noted.join("; "))}</li>`);
    levelRows.push(`<tr>
  <td>${year}</td>
  <td>${esc(cabinetsIn(year))}</td>
  ${cells.join("\n  ")}
</tr>`);
  }

  // ---- entry and exit index per cabinet ----
  const idx = (n: number | null) => (n === null ? "—" : n.toFixed(2));
  const entryExit = (r: CabinetLevelSummary) =>
    `${idx(r.entry_index)} → ${idx(r.exit_index)} (${r.change === null ? "—" : signed(r.change)})`;
  const levelCabinetNotes: string[] = [];
  const levelCabinetRows = summary.records.map((c) => {
    const noted: string[] = [];
    const cells = levelColumns.map((col) => {
      const rows = levelCabinets.get(col.indicator)!.filter((r) => r.cabinet_key === c.cabinet_key);
      const lag0 = rows.find((r) => r.lag === 0);
      const lag1 = rows.find((r) => r.lag === 1);
      if (!lag0 || !lag1) throw new Error(`No ${col.indicator} level summary for ${c.cabinet_key}`);
      if (lag0.majority_years.length === 0) {
        return `<td class="num na" title="no majority year">—</td>`;
      }
      const lag1Marks = (lag1.flags.includes("reconstructed") ? ` ${RECON}` : "") + (lag1.notes_inherited ? ` ${NOTED}` : "");
      const title = `t: ${lag0.entry_year} → ${lag0.exit_year}; t+1: ${lag1.entry_year} → ${lag1.exit_year}: ${entryExit(lag1)}${lag1Marks}`;
      if (lag0.notes_inherited) noted.push(notesText(lag0.notes_inherited, col.noteLabel));
      const marks =
        (lag0.qualified ? "" : ` <span class="mark">${UNQUALIFIED}</span>`) +
        (lag0.flags.includes("reconstructed") ? ` <span class="mark">${RECON}</span>` : "") +
        (lag0.notes_inherited ? ` <span class="mark">${NOTED}</span>` : "");
      const cls = lag0.change === null ? "" : ` ${signClass(lag0.change)}`;
      return `<td class="num${cls}${lag0.qualified ? "" : " unq"}" title="${esc(title)}">${entryExit(lag0)}${marks}</td>`;
    });
    if (noted.length > 0) levelCabinetNotes.push(`<li>${esc(shortName(c.cabinet_name))}: ${esc(noted.join("; "))}</li>`);
    return `<tr>
  <td>${esc(shortName(c.cabinet_name))}</td>
  ${cells.join("\n  ")}
</tr>`;
  });

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hungary vs V4</title>
<style>
  :root { --fg: #1a1a1a; --bg: #fff; --muted: #666; --rule: #ddd; --pos: #1a6b2f; --neg: #a3261c; --band: #f6f6f6; }
  @media (prefers-color-scheme: dark) {
    :root { --fg: #e6e6e6; --bg: #161616; --muted: #9a9a9a; --rule: #333; --pos: #6fcf86; --neg: #f08a80; --band: #1f1f1f; }
  }
  body { font: 14px/1.45 system-ui, sans-serif; color: var(--fg); background: var(--bg); max-width: 900px; margin: 24px auto; padding: 0 16px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 16px; margin: 32px 0 8px; }
  p { margin: 6px 0; }
  .muted { color: var(--muted); }
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
  th, td { padding: 4px 8px; border-bottom: 1px solid var(--rule); text-align: left; vertical-align: top; }
  th { font-weight: 600; border-bottom: 2px solid var(--rule); }
  td.num, th.num { text-align: right; white-space: nowrap; }
  tr.recon { background: var(--band); }
  .pos { color: var(--pos); }
  .neg { color: var(--neg); }
  .na { color: var(--muted); }
  .mark { color: var(--muted); }
  .unq { font-style: italic; }
  th.grp { text-align: center; border-bottom: 1px solid var(--rule); }
  .sub { font-weight: 400; font-size: 12px; color: var(--muted); }
  .note { font-size: 13px; color: var(--muted); }
</style>
</head>
<body>
<h1>Hungary vs the V4 average</h1>
<p class="muted">V4 average = unweighted mean growth of Czechia, Poland and Slovakia (Hungary excluded).
Diff = Hungary minus the V4 average, in percentage points. Cabinet days as of ${esc(cabinetYears.as_of)}.</p>

<h2>GDP per capita growth</h2>
<p class="muted">GDP per capita, PPP (constant 2021 international $), World Bank, vintage ${esc(vintage)}.</p>
${yearTable(hun)}
<p class="note">${RECON} Reconstructed input: the year's comparison uses Czech or Slovak GDP per capita for 1990–1992,
published separately by the World Bank for the Czechoslovak successor states. How those pre-1993 values were constructed
is undocumented. They are shown, not excluded.</p>

<h2>Real compensation per employee growth, ${esc(compYears)}</h2>
<p class="muted">Real compensation per employee, total economy, deflated by the private consumption deflator:
AMECO series RWCDC (index, 2020 = 100), vintage ${esc(vintageOf(hunComp))}. This is compensation per employee, not wages.</p>
${yearTable(hunComp)}
<p class="note">Compensation per employee includes employers' social contributions, so changes in the employer contribution
rate move it, notably from 2017. It is not the same measure as KSH gross real earnings (average gross earnings of full-time
employees deflated by the consumer price index).</p>

<h2>Level vs V4, ${levelFrom}–${levelTo}</h2>
<p class="muted">Index: Hungary's value as a share of the unweighted mean of Czechia, Poland and Slovakia in the same year,
× 100 (100 = the V4 average excl. HU). Below each index, Hungary's own value. World Bank: GDP per capita, PPP (constant 2021
international $); total fertility rate (births per woman); life expectancy at birth (years). Vintage ${esc([...levelVintages].join(", "))}.</p>
<div class="scroll">
<table>
<thead><tr><th>Year</th><th>Cabinet</th>${levelColumns.map((c) => `<th class="num">${esc(c.heading)}</th>`).join("")}</tr></thead>
<tbody>
${levelRows.join("\n")}
</tbody>
</table>
</div>
<p class="note">${NOTED} Inherited source notes: a World Bank footnote on Hungary's or a peer's value for that year.</p>
<ul class="note">
${levelNotes.join("\n")}
</ul>
<p class="note">${RECON} Reconstructed input: Czech or Slovak GDP per capita for 1990–1992 (see above). "—": no value for
Hungary or a peer that year. Levels say where Hungary stands relative to its neighbours, growth which way it moved; neither
is causal.</p>

<h2>By cabinet: provisional average vs V4 (pp)</h2>
<div class="scroll">
<table>
<thead>
<tr><th rowspan="2">Cabinet</th><th rowspan="2">PM</th><th rowspan="2">From</th><th rowspan="2">To</th>
<th class="num grp" colspan="2">GDP per capita<br><span class="sub">World Bank, ${esc(gdpYears)}</span></th>
<th class="num grp" colspan="2">Real compensation per employee<br><span class="sub">AMECO RWCDC (private consumption deflator), ${esc(compYears)}</span></th></tr>
<tr><th class="num">t</th><th class="num">t+1</th><th class="num">t</th><th class="num">t+1</th></tr>
</thead>
<tbody>
${cabinetRows.join("\n")}
</tbody>
</table>
</div>
<p class="note">The same-year rule (t) assumes a cabinet's record is best reflected in the years it governed: each day in
office in a year is weighted by that year's Diff. The following-year rule (t+1) assumes policy works with a lag: each day in
office in a year is weighted by the next year's Diff. Neither rule is presented as the correct one; both are shown side by side.</p>
<p class="note">Every value is a provisional average vs V4: the day-weighted mean of the statistic's yearly Diff, counting only
days whose Diff year has a value. Hover over a value to see how many of the cabinet's days since 1990-01-01 it covers. The
averages are descriptive, not causal: they say how Hungary compared with its neighbours around a cabinet's time in office, not
what the cabinet caused. They are not the final cumulative statistic, which is not yet specified. ${RECON} marks averages that
use a reconstructed year.</p>
<p class="note">The two statistics cover different year ranges (GDP per capita from ${esc(String(hun[0]?.year))}, real compensation
from ${esc(String(hunComp[0]?.year))}), so a cabinet's two values can rest on different years.</p>
<p class="note">${UNQUALIFIED} <em>Italic</em>: fewer than ${QUALIFYING_DAYS} days covered under this rule; shown for completeness,
not comparable with full terms.</p>

<h2>By cabinet: level vs V4, entry → exit</h2>
<div class="scroll">
<table>
<thead><tr><th>Cabinet</th>${levelColumns.map((c) => `<th class="num">${esc(c.cabinetHeading)}</th>`).join("")}</tr></thead>
<tbody>
${levelCabinetRows.join("\n")}
</tbody>
</table>
</div>
<p class="note">Each year belongs to the cabinet in office for most of its days; a cabinet's entry index is Hungary's level
index (V4 excl. HU = 100) in the year before its first such year and its exit index is the one in its last, so each cabinet
enters where the previous one left and the changes (in index points) add up over the whole period. Hover for the t+1 rule
(both years one later) and the years used. The current year's majority depends on the days counted so far (as of
${esc(cabinetYears.as_of)}).</p>
<p class="note">${UNQUALIFIED} <em>Italic</em>: fewer than ${QUALIFYING_DAYS} days in office since 1990-01-01. ${RECON} Entry or exit
year uses reconstructed input. ${NOTED} Entry or exit year has inherited source notes (listed below). "—": no value (or no majority year).</p>
<ul class="note">
${levelCabinetNotes.join("\n")}
</ul>
</body>
</html>
`;
  await writeFileAtomic(OUT, html);
  console.log(`Wrote ${OUT}`);
}

await main();

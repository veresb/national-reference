/**
 * Growth versus peers: a country's year-on-year growth minus the unweighted mean
 * growth of the other members of its peer group. The indicator, source and series
 * are parameters (see GROWTH_STATS); the compute script and the build check both
 * call computeGrowthVsPeers on the same inputs.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import { PROCESSED_DIR, ROOT, type IndicatorKey, type ObservationRecord, type SourceKey } from "./records.ts";

export const MANUAL_DIR = join(ROOT, "data", "manual");
export const COMPUTED_DIR = join(PROCESSED_DIR, "computed");

export type Flag = "reconstructed";

export interface GrowthVsPeers {
  country: string;
  year: number;
  peer_group: string;
  indicator: IndicatorKey;
  source: SourceKey;
  /**
   * The country's own series code. Every country in one comparison uses the same
   * series (for AMECO the code differs only in its country prefix).
   */
  source_series: string;
  /** (value[year] / value[year-1] - 1) * 100 */
  own_growth: number;
  /** Unweighted mean of the other members' growth in the same year. */
  peer_avg: number;
  /** own_growth - peer_avg, in percentage points. */
  diff_pp: number;
  peers_used: string[];
  flags: Flag[];
  /** Vintage of every input record used (all must agree). */
  vintage: string;
}

export interface Skipped {
  country: string;
  year: number;
  reason: string;
}

interface ReconstructedRange {
  country: string;
  indicator: string;
  source: string;
  from: number;
  to: number;
}

/** peer_groups.csv -> group key -> members (sorted, so peer averages sum in a fixed order). */
export function parsePeerGroups(text: string): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const r of parseCsv(text)) {
    const group = r["peer_group"] ?? "";
    const country = r["country"] ?? "";
    if (!group || !/^[A-Z]{3}$/.test(country)) throw new Error(`peer_groups.csv: bad row ${JSON.stringify(r)}`);
    const members = groups.get(group) ?? [];
    if (members.includes(country)) throw new Error(`peer_groups.csv: ${country} listed twice in ${group}`);
    groups.set(group, [...members, country]);
  }
  for (const [g, m] of groups) groups.set(g, [...m].sort());
  return groups;
}

export function parseReconstructed(text: string): ReconstructedRange[] {
  return parseCsv(text).map((r) => {
    const from = Number(r["year_from"]);
    const to = Number(r["year_to"]);
    if (!r["country"] || !r["indicator"] || !r["source"] || !Number.isInteger(from) || !Number.isInteger(to) || from > to) {
      throw new Error(`reconstructed.csv: bad row ${JSON.stringify(r)}`);
    }
    return { country: r["country"], indicator: r["indicator"], source: r["source"], from, to };
  });
}

function isReconstructed(
  ranges: ReconstructedRange[],
  country: string,
  indicator: string,
  source: string,
  year: number,
): boolean {
  return ranges.some(
    (r) => r.country === country && r.indicator === indicator && r.source === source && year >= r.from && year <= r.to,
  );
}

interface Series {
  values: Map<number, number>;
  vintages: Map<number, string>;
}

/**
 * Selects one explicitly named series from a country's records: indicator, source
 * and source_series must all match. Nothing is taken just because it exists.
 */
function selectSeries(
  country: string,
  records: ObservationRecord[],
  indicator: IndicatorKey,
  source: SourceKey,
  sourceSeries: string,
): Series {
  const rows = records.filter(
    (r) => r.country === country && r.indicator === indicator && r.source === source && r.source_series === sourceSeries,
  );
  if (rows.length === 0) throw new Error(`${country} ${indicator} ${source} ${sourceSeries}: no records`);
  const values = new Map<number, number>();
  const vintages = new Map<number, string>();
  for (const r of rows) {
    if (r.forecast) continue; // actual values only
    values.set(r.year, r.value);
    vintages.set(r.year, r.vintage);
  }
  return { values, vintages };
}

function growth(s: Series, year: number): number | null {
  const v = s.values.get(year);
  const prev = s.values.get(year - 1);
  if (v === undefined || prev === undefined) return null;
  return (v / prev - 1) * 100;
}

export function computeGrowthVsPeers(args: {
  peerGroup: string;
  members: string[];
  indicator: IndicatorKey;
  source: SourceKey;
  /** The series code for each country; one series per comparison, never mixed. */
  seriesFor: (country: string) => string;
  recordsByCountry: Map<string, ObservationRecord[]>;
  reconstructed: ReconstructedRange[];
}): { results: GrowthVsPeers[]; skipped: Skipped[] } {
  const { peerGroup, members, indicator, source, seriesFor, recordsByCountry, reconstructed } = args;
  if (members.length < 2) throw new Error(`Peer group ${peerGroup} needs at least 2 members`);

  const series = new Map<string, Series>();
  for (const c of members) {
    const records = recordsByCountry.get(c);
    if (!records) throw new Error(`No records loaded for ${c}`);
    series.set(c, selectSeries(c, records, indicator, source, seriesFor(c)));
  }

  const flagged = (c: string, year: number) =>
    isReconstructed(reconstructed, c, indicator, source, year) ||
    isReconstructed(reconstructed, c, indicator, source, year - 1);

  const results: GrowthVsPeers[] = [];
  const skipped: Skipped[] = [];
  for (const country of members) {
    const own = series.get(country)!;
    const peers = members.filter((m) => m !== country);
    for (const year of [...own.values.keys()].sort((a, b) => a - b)) {
      const missing = [country, ...peers].filter((c) => growth(series.get(c)!, year) === null);
      if (missing.length > 0) {
        skipped.push({ country, year, reason: `no value for both ${year - 1} and ${year}: ${missing.join(", ")}` });
        continue;
      }

      const ownGrowth = growth(own, year)!;
      const peerGrowths = peers.map((p) => growth(series.get(p)!, year)!);
      const peerAvg = peerGrowths.reduce((a, b) => a + b, 0) / peerGrowths.length;

      const used = [country, ...peers];
      const vintages = new Set(used.flatMap((c) => [series.get(c)!.vintages.get(year)!, series.get(c)!.vintages.get(year - 1)!]));
      if (vintages.size !== 1) {
        throw new Error(`${country} ${year}: inputs have mixed vintages (${[...vintages].join(", ")})`);
      }

      results.push({
        country,
        year,
        peer_group: peerGroup,
        indicator,
        source,
        source_series: seriesFor(country),
        own_growth: ownGrowth,
        peer_avg: peerAvg,
        diff_pp: ownGrowth - peerAvg,
        peers_used: peers,
        flags: used.some((c) => flagged(c, year)) ? ["reconstructed"] : [],
        vintage: [...vintages][0]!,
      });
    }
  }
  results.sort((a, b) => a.peer_group.localeCompare(b.peer_group) || a.country.localeCompare(b.country) || a.year - b.year);
  return { results, skipped };
}

// ---- Published growth-vs-peers statistics ---------------------------------------

export interface GrowthStat {
  peerGroup: string;
  indicator: IndicatorKey;
  source: SourceKey;
  /** Series label shared by all countries (for AMECO, the code without the country prefix). */
  series: string;
  seriesFor: (country: string) => string;
  /** The series shown by default when an indicator has several. One per indicator. */
  isDefault: boolean;
  file: string;
  /** Output of the provisional cabinet summary built from this statistic. */
  cabinetSummaryFile: string;
}

export const GROWTH_VS_PEERS_FILE = join(COMPUTED_DIR, "growth_vs_peers.json");
export const GROWTH_STATS_INDEX_FILE = join(COMPUTED_DIR, "growth_vs_peers.index.json");
export const CABINET_SUMMARY_FILE = join(COMPUTED_DIR, "cabinet_summary_vs_peers.json");

const ameco = (suffix: string) => (country: string) => `${country}.${suffix}`;

export const GROWTH_STATS: GrowthStat[] = [
  {
    peerGroup: "V4",
    indicator: "gdp_pc_ppp",
    source: "worldbank",
    series: "NY.GDP.PCAP.PP.KD",
    seriesFor: () => "NY.GDP.PCAP.PP.KD",
    isDefault: true,
    file: GROWTH_VS_PEERS_FILE, // name kept from before the statistic was parameterised
    cabinetSummaryFile: CABINET_SUMMARY_FILE, // likewise
  },
  {
    peerGroup: "V4",
    indicator: "real_compensation_per_employee",
    source: "ameco",
    series: "3.1.0.0.RWCDC",
    seriesFor: ameco("3.1.0.0.RWCDC"),
    isDefault: true,
    file: join(COMPUTED_DIR, "growth_vs_peers.real_compensation_per_employee.RWCDC.json"),
    cabinetSummaryFile: join(COMPUTED_DIR, "cabinet_summary_vs_peers.real_compensation_per_employee.RWCDC.json"),
  },
  {
    peerGroup: "V4",
    indicator: "real_compensation_per_employee",
    source: "ameco",
    series: "3.1.0.0.RWCDV",
    seriesFor: ameco("3.1.0.0.RWCDV"),
    isDefault: false,
    file: join(COMPUTED_DIR, "growth_vs_peers.real_compensation_per_employee.RWCDV.json"),
    cabinetSummaryFile: join(COMPUTED_DIR, "cabinet_summary_vs_peers.real_compensation_per_employee.RWCDV.json"),
  },
];

/** The index written next to the statistic files: which file holds what, and the default series. */
export function growthStatsIndex(): object {
  for (const ind of new Set(GROWTH_STATS.map((s) => s.indicator))) {
    const defaults = GROWTH_STATS.filter((s) => s.indicator === ind && s.isDefault).length;
    if (defaults !== 1) throw new Error(`GROWTH_STATS: ${ind} has ${defaults} default series, expected 1`);
  }
  return GROWTH_STATS.map((s) => ({
    file: s.file.split("/").pop(),
    peer_group: s.peerGroup,
    indicator: s.indicator,
    source: s.source,
    series: s.series,
    default: s.isDefault,
    cabinet_summary_file: s.cabinetSummaryFile.split("/").pop(),
  }));
}

/** Loads the manual files and the members' processed records, then computes one statistic. */
export async function computeFromDisk(stat: GrowthStat): Promise<{ results: GrowthVsPeers[]; skipped: Skipped[] }> {
  const { peerGroup, indicator, source, seriesFor } = stat;
  const groups = parsePeerGroups(await readFile(join(MANUAL_DIR, "peer_groups.csv"), "utf-8"));
  const members = groups.get(peerGroup);
  if (!members) throw new Error(`peer_groups.csv has no group ${peerGroup}`);
  const reconstructed = parseReconstructed(await readFile(join(MANUAL_DIR, "reconstructed.csv"), "utf-8"));

  const recordsByCountry = new Map<string, ObservationRecord[]>();
  for (const c of members) {
    // Processed files are one per (country, source); indicator, source and series
    // are still selected explicitly inside selectSeries.
    const text = await readFile(join(PROCESSED_DIR, c, `${source}.json`), "utf-8");
    recordsByCountry.set(c, JSON.parse(text) as ObservationRecord[]);
  }
  return computeGrowthVsPeers({ peerGroup, members, indicator, source, seriesFor, recordsByCountry, reconstructed });
}

/**
 * Growth versus peers: a country's year-on-year growth minus the unweighted mean
 * growth of the other members of its peer group. Pure functions only; the compute
 * script and the build check both call computeGrowthVsPeers on the same inputs.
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
 * Selects exactly one series for (indicator, source) from a country's records. The
 * source is chosen explicitly; if that source has several series for the indicator
 * the comparison would be ambiguous, so this fails instead of picking one.
 */
function selectSeries(
  country: string,
  records: ObservationRecord[],
  indicator: IndicatorKey,
  source: SourceKey,
): Series {
  const rows = records.filter((r) => r.country === country && r.indicator === indicator && r.source === source);
  const seriesCodes = new Set(rows.map((r) => r.source_series));
  if (seriesCodes.size !== 1) {
    throw new Error(`${country} ${indicator} ${source}: expected exactly 1 series, found ${[...seriesCodes].join(", ") || "none"}`);
  }
  const values = new Map<number, number>();
  const vintages = new Map<number, string>();
  for (const r of rows) {
    if (r.forecast) continue; // growth versus peers uses actual values only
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
  recordsByCountry: Map<string, ObservationRecord[]>;
  reconstructed: ReconstructedRange[];
}): { results: GrowthVsPeers[]; skipped: Skipped[] } {
  const { peerGroup, members, indicator, source, recordsByCountry, reconstructed } = args;
  if (members.length < 2) throw new Error(`Peer group ${peerGroup} needs at least 2 members`);

  const series = new Map<string, Series>();
  for (const c of members) {
    const records = recordsByCountry.get(c);
    if (!records) throw new Error(`No records loaded for ${c}`);
    series.set(c, selectSeries(c, records, indicator, source));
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

// ---- The one statistic currently published ------------------------------------

export const GROWTH_VS_PEERS = {
  peerGroup: "V4",
  indicator: "gdp_pc_ppp",
  source: "worldbank",
} as const satisfies { peerGroup: string; indicator: IndicatorKey; source: SourceKey };

export const GROWTH_VS_PEERS_FILE = join(COMPUTED_DIR, "growth_vs_peers.json");

/** Loads the manual files and the members' processed records, then computes. */
export async function computeFromDisk(): Promise<{ results: GrowthVsPeers[]; skipped: Skipped[] }> {
  const { peerGroup, indicator, source } = GROWTH_VS_PEERS;
  const groups = parsePeerGroups(await readFile(join(MANUAL_DIR, "peer_groups.csv"), "utf-8"));
  const members = groups.get(peerGroup);
  if (!members) throw new Error(`peer_groups.csv has no group ${peerGroup}`);
  const reconstructed = parseReconstructed(await readFile(join(MANUAL_DIR, "reconstructed.csv"), "utf-8"));

  const recordsByCountry = new Map<string, ObservationRecord[]>();
  for (const c of members) {
    // Processed files are one per (country, source); the source still gets selected
    // explicitly inside selectSeries.
    const text = await readFile(join(PROCESSED_DIR, c, `${source}.json`), "utf-8");
    recordsByCountry.set(c, JSON.parse(text) as ObservationRecord[]);
  }
  return computeGrowthVsPeers({ peerGroup, members, indicator, source, recordsByCountry, reconstructed });
}

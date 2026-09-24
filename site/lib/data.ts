/**
 * Build-time reader for data/processed and data/manual. Server-only: pages call it
 * while being statically rendered. It selects and joins published records; it never
 * computes a statistic. Every number shown on the site comes from these files.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "../../scripts/lib/csv.ts";
import type {
  CabinetLevelSummary,
  CabinetLevelSummaryFile,
  CabinetSummary,
  CabinetSummaryFile,
  CabinetYearsFile,
} from "../../scripts/lib/cabinet-summary.ts";
import type { ObservationRecord, SourceKey } from "../../scripts/lib/records.ts";
import type { GrowthVsPeers, InheritedNotes, LevelVsPeers } from "../../scripts/lib/vs-peers.ts";

export type { CabinetLevelSummary, CabinetSummary, GrowthVsPeers, InheritedNotes, LevelVsPeers, ObservationRecord };

// `next build` runs in site/, one level below the repo root.
const DATA_DIR = join(process.cwd(), "..", "data");
const COMPUTED_DIR = join(DATA_DIR, "processed", "computed");

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf-8")) as T;
}

interface IndexEntry {
  file: string;
  peer_group: string;
  indicator: string;
  source: string;
  series: string;
  default: boolean;
  cabinet_summary_file: string;
}

/** The default statistic for an indicator and peer group, located through the published index file. */
function defaultStat(indexFile: string, indicator: string, peerGroup: string): IndexEntry {
  const entries = readJson<IndexEntry[]>(join(COMPUTED_DIR, indexFile));
  const matches = entries.filter((e) => e.indicator === indicator && e.peer_group === peerGroup && e.default);
  if (matches.length !== 1) throw new Error(`${indexFile}: expected one default ${indicator} ${peerGroup}, found ${matches.length}`);
  return matches[0]!;
}

export interface Cabinet {
  key: string;
  displayName: string;
  fullName: string;
  primeMinister: string;
  formationDate: string;
}

export function cabinets(): Map<string, Cabinet> {
  const rows = parseCsv(readFileSync(join(DATA_DIR, "manual", "cabinets.csv"), "utf-8"));
  return new Map(
    rows.map((r) => {
      const key = r["cabinet_key"]!;
      const displayName = r["display_name_en"];
      const fullName = r["full_name_en"];
      if (!displayName || !fullName) throw new Error(`cabinets.csv: ${key} has no English name`);
      return [
        key,
        { key, displayName, fullName, primeMinister: r["prime_minister"]!, formationDate: r["formation_date"]! },
      ];
    }),
  );
}

export interface PeerGroup {
  key: string;
  members: string[];
}

export function peerGroupsOf(country: string): PeerGroup[] {
  const rows = parseCsv(readFileSync(join(DATA_DIR, "manual", "peer_groups.csv"), "utf-8"));
  const groups = new Map<string, string[]>();
  for (const r of rows) groups.set(r["peer_group"]!, [...(groups.get(r["peer_group"]!) ?? []), r["country"]!]);
  return [...groups]
    .filter(([, members]) => members.includes(country))
    .map(([key, members]) => ({ key, members }));
}

export interface SourceVintage {
  source: SourceKey;
  vintages: string[];
}

/** The vintage(s) of each source's processed file for a country. */
export function vintages(country: string): SourceVintage[] {
  const sources: SourceKey[] = ["worldbank", "ameco", "ksh"];
  return sources.flatMap((source) => {
    let records: ObservationRecord[];
    try {
      records = readJson<ObservationRecord[]>(join(DATA_DIR, "processed", country, `${source}.json`));
    } catch {
      return []; // this source has no file for the country
    }
    return [{ source, vintages: [...new Set(records.map((r) => r.vintage))].sort() }];
  });
}

export interface CabinetYears {
  asOf: string;
  /** year -> cabinet keys in office that year, in order of their days' start */
  byYear: Map<number, string[]>;
}

export function cabinetYears(country: string): CabinetYears {
  const file = readJson<CabinetYearsFile>(join(DATA_DIR, "processed", country, "cabinet_years.json"));
  const byYear = new Map<number, string[]>();
  for (const r of [...file.records].sort((a, b) => a.from.localeCompare(b.from))) {
    byYear.set(r.year, [...(byYear.get(r.year) ?? []), r.cabinet_key]);
  }
  return { asOf: file.as_of, byYear };
}

/**
 * One country's raw series from a processed source file, selected explicitly by
 * indicator, source and series code (never whatever happens to exist): year -> record.
 */
export function rawSeries(
  country: string,
  source: SourceKey,
  indicator: string,
  sourceSeries: string,
): Map<number, ObservationRecord> {
  const records = readJson<ObservationRecord[]>(join(DATA_DIR, "processed", country, `${source}.json`)).filter(
    (r) => r.indicator === indicator && r.source_series === sourceSeries && !r.forecast,
  );
  if (records.length === 0) throw new Error(`${country} ${source} ${indicator} ${sourceSeries}: no records`);
  const byYear = new Map<number, ObservationRecord>();
  for (const r of records) {
    if (byYear.has(r.year)) throw new Error(`${country} ${indicator} ${sourceSeries} ${r.year}: duplicate record`);
    byYear.set(r.year, r);
  }
  return byYear;
}

/**
 * The indicators a series is derived from, per data/manual/derived_series.csv (e.g.
 * gdp_pc_ppp = gdp_ppp / population). Notes on those inputs apply to the derived value.
 */
export function derivedFrom(indicator: string, source: SourceKey): string[] {
  const rows = parseCsv(readFileSync(join(DATA_DIR, "manual", "derived_series.csv"), "utf-8"));
  return rows
    .filter((r) => r["indicator"] === indicator && r["source"] === source)
    .flatMap((r) => [r["numerator"]!, r["denominator"]!]);
}

/** The one series of an indicator from a source, when the indicator (not a series code) is what is named. */
function onlySeries(country: string, source: SourceKey, indicator: string): Map<number, ObservationRecord> {
  const records = readJson<ObservationRecord[]>(join(DATA_DIR, "processed", country, `${source}.json`));
  const codes = new Set(records.filter((r) => r.indicator === indicator).map((r) => r.source_series));
  if (codes.size !== 1) throw new Error(`${country} ${source} ${indicator}: expected one series, found ${codes.size}`);
  return rawSeries(country, source, indicator, [...codes][0]!);
}

export interface EconomyData {
  /** Raw World Bank series, year -> record. */
  population: Map<number, ObservationRecord>;
  gdp: Map<number, ObservationRecord>;
  gdpPerCapita: Map<number, ObservationRecord>;
  /** The series GDP per capita is derived from (derived_series.csv), whose notes apply to it. */
  gdpPerCapitaInputs: { indicator: string; series: Map<number, ObservationRecord> }[];
  growth: GrowthVsPeers[];
  level: LevelVsPeers[];
  growthByCabinet: CabinetSummaryFile;
  levelByCabinet: CabinetLevelSummaryFile;
}

/**
 * GDP per capita vs a peer group: the raw GDP, population and GDP per capita series,
 * the default growth and level statistics, and their cabinet summaries.
 */
export function gdpVsPeers(country: string, peerGroup: string): EconomyData {
  const growthStat = defaultStat("growth_vs_peers.index.json", "gdp_pc_ppp", peerGroup);
  const levelStat = defaultStat("level_vs_peers.index.json", "gdp_pc_ppp", peerGroup);
  const mine = <T extends { country: string; peer_group: string; year: number }>(rows: T[]) =>
    rows.filter((r) => r.country === country && r.peer_group === peerGroup).sort((a, b) => a.year - b.year);
  return {
    population: rawSeries(country, "worldbank", "population", "SP.POP.TOTL"),
    gdp: rawSeries(country, "worldbank", "gdp_ppp", "NY.GDP.MKTP.PP.KD"),
    // The same series the peer statistics use, as named in their index.
    gdpPerCapita: rawSeries(country, levelStat.source as SourceKey, "gdp_pc_ppp", levelStat.series),
    gdpPerCapitaInputs: derivedFrom("gdp_pc_ppp", levelStat.source as SourceKey).map((indicator) => ({
      indicator,
      series: onlySeries(country, levelStat.source as SourceKey, indicator),
    })),
    growth: mine(readJson<GrowthVsPeers[]>(join(COMPUTED_DIR, growthStat.file))),
    level: mine(readJson<LevelVsPeers[]>(join(COMPUTED_DIR, levelStat.file))),
    growthByCabinet: readJson<CabinetSummaryFile>(join(COMPUTED_DIR, growthStat.cabinet_summary_file)),
    levelByCabinet: readJson<CabinetLevelSummaryFile>(join(COMPUTED_DIR, levelStat.cabinet_summary_file)),
  };
}

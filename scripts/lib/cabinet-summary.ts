/**
 * Per-cabinet summaries of the statistics versus peers. The kind follows the
 * statistic's type:
 *
 * growth_diff_pp -> provisional average vs V4: the day-weighted average of
 * Hungary's annual diff_pp. A descriptive placeholder, NOT the cumulative GAP
 * statistic (which is not yet specified). Two attribution rules side by side;
 * neither is treated as correct:
 *   lag 0 ("t"):   days in office in year y are weighted by diff_pp of year y;
 *   lag 1 ("t+1"): days in office in year y are weighted by diff_pp of year y+1.
 *
 * level_diff_pp -> the same day-weighted average and lags, of the yearly gap in
 * percentage points between Hungary's share (e.g. health spending as % of GDP) and
 * the peers' mean share. Not a provisional placeholder: it is the plain average gap.
 *
 * level_index -> entry and exit index: each calendar year belongs to the cabinet
 * in office for the majority of its days ("majority year"). Levels are read at
 *   lag 0: entry = year before the first majority year, exit = last majority year;
 *   lag 1: entry = first majority year,                 exit = year after the last.
 * Each cabinet's entry year is the previous cabinet's exit year, so the changes chain.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import {
  CABINET_SUMMARY_FILE,
  MANUAL_DIR,
  mergeInheritedNotes,
  type Flag,
  type DiffStat,
  type DiffVsPeers,
  type GrowthStat,
  type GrowthVsPeers,
  type InheritedNotes,
  type LevelStat,
  type LevelVsPeers,
  type PeerStat,
} from "./vs-peers.ts";
import { QUALIFYING_DAYS } from "./qualification.ts";
import { PROCESSED_DIR } from "./records.ts";

/** Cabinets are Hungarian; the statistic (and its peer group) comes from PEER_STATS. */
export const COUNTRY = "HUN";
export { CABINET_SUMMARY_FILE };
export const CABINET_YEARS_FILE = join(PROCESSED_DIR, COUNTRY, "cabinet_years.json");
export { QUALIFYING_DAYS };

export interface CabinetYear {
  country: string;
  year: number;
  cabinet_key: string;
  cabinet_name: string;
  days: number;
  from: string;
  to: string;
  partial: boolean;
}

export interface CabinetYearsFile {
  as_of: string;
  records: CabinetYear[];
}

export interface CabinetSummary {
  cabinet_key: string;
  cabinet_name: string;
  prime_minister: string;
  formation_date: string;
  /** Day before the next cabinet's formation; null while in office. */
  end_date: string | null;
  peer_group: string;
  /** Hungary's series code for the statistic, e.g. NY.GDP.PCAP.PP.KD or HUN.3.1.0.0.RWCDC. */
  source_series: string;
  /** Days in office from 1990-01-01 through as_of. */
  days_total: number;
  // Lag 0 ("t"): days in year y weighted by diff_pp of year y.
  /** Days in years that have a diff_pp value; only these are weighted. */
  days_covered: number;
  /** Day-weighted mean of diff_pp over covered years; null if no day is covered. */
  provisional_avg_vs_v4: number | null;
  years_used: number[];
  flags: Flag[];
  /** Notes inherited by the diff_pp values actually used; absent (never empty) when none. */
  notes_inherited?: InheritedNotes[];
  /** days_covered >= QUALIFYING_DAYS */
  qualified: boolean;
  /** Lag 1 ("t+1"): days in year y weighted by diff_pp of year y+1. */
  lag1: LaggedAverage;
}

export interface LaggedAverage {
  lag: number;
  /** Days in years y whose diff_pp year (y + lag) has a value. */
  days_covered: number;
  provisional_avg_vs_v4: number | null;
  /** Years whose days in office were counted. */
  years_used: number[];
  /** Years whose diff_pp was used (years_used + lag). */
  diff_years_used: number[];
  /** Flags of the diff_pp values actually used. */
  flags: Flag[];
  /** Notes inherited by the diff_pp values actually used; absent (never empty) when none. */
  notes_inherited?: InheritedNotes[];
  /** days_covered >= QUALIFYING_DAYS */
  qualified: boolean;
}

export interface CabinetSummaryFile {
  as_of: string;
  records: CabinetSummary[];
}

/**
 * Day-weighted mean of diff_pp, with days in year y weighted by diff_pp of year
 * y + lag. A year whose diff_pp year has no value contributes nothing; its days
 * are left out of the denominator.
 */
/** What weigh() reads from a yearly record: both growth and level-difference records have it. */
type DiffRecord = Pick<GrowthVsPeers | DiffVsPeers, "diff_pp" | "flags" | "notes_inherited">;

function weigh(years: CabinetYear[], diffs: Map<number, DiffRecord>, lag: number): LaggedAverage {
  let daysCovered = 0;
  let weighted = 0;
  const used: number[] = [];
  const flags = new Set<Flag>();
  const notes: InheritedNotes[] = [];
  for (const y of years) {
    const g = diffs.get(y.year + lag);
    if (!g) continue;
    daysCovered += y.days;
    weighted += y.days * g.diff_pp;
    used.push(y.year);
    for (const f of g.flags) flags.add(f);
    notes.push(...(g.notes_inherited ?? []));
  }
  const notesInherited = mergeInheritedNotes(notes);
  return {
    lag,
    days_covered: daysCovered,
    provisional_avg_vs_v4: daysCovered > 0 ? weighted / daysCovered : null,
    years_used: used,
    diff_years_used: used.map((y) => y + lag),
    flags: [...flags].sort(),
    ...(notesInherited.length > 0 ? { notes_inherited: notesInherited } : {}),
    qualified: daysCovered >= QUALIFYING_DAYS,
  };
}

function dayBefore(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`) - 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** One cabinet's term, shared by every summary kind. */
export interface CabinetTerm {
  key: string;
  name: string;
  primeMinister: string;
  formationDate: string;
  /** Day before the next cabinet's formation; null while in office. */
  endDate: string | null;
  /** Its cabinet_years.json records, one per calendar year with days in office. */
  years: CabinetYear[];
  /** Days in office from 1990-01-01 through as_of. */
  daysTotal: number;
}

/** cabinets.csv in formation order, each joined with its days per year. */
export function cabinetTerms(cabinetsCsv: string, cabinetYears: CabinetYearsFile): CabinetTerm[] {
  const cabinets = parseCsv(cabinetsCsv).sort((a, b) => a["formation_date"]!.localeCompare(b["formation_date"]!));
  return cabinets.map((c, i) => {
    const key = c["cabinet_key"]!;
    const next = cabinets[i + 1];
    const endDate = next ? dayBefore(next["formation_date"]!) : null;
    const years = cabinetYears.records.filter((r) => r.cabinet_key === key);
    if (years.length === 0) throw new Error(`cabinet_years.json has no records for ${key}`);

    // The end date here and the allocation's must agree (same rule, two places).
    const lastTo = years.reduce((m, r) => (r.to > m ? r.to : m), "");
    if (endDate !== null && lastTo !== endDate) {
      throw new Error(`${key}: end date ${endDate} but cabinet_years ends at ${lastTo}`);
    }
    return {
      key,
      name: c["name"]!,
      primeMinister: c["prime_minister"]!,
      formationDate: c["formation_date"]!,
      endDate,
      years,
      daysTotal: years.reduce((s, y) => s + y.days, 0),
    };
  });
}

/**
 * Day-weighted average of diff_pp per cabinet, for a growth statistic or a
 * level-difference statistic (`growth` holds that statistic's yearly records).
 */
export function summariseCabinets(args: {
  stat: GrowthStat | DiffStat;
  cabinetsCsv: string;
  cabinetYears: CabinetYearsFile;
  growth: (GrowthVsPeers | DiffVsPeers)[];
}): CabinetSummaryFile {
  const { stat, cabinetsCsv, cabinetYears, growth } = args;
  const sourceSeries = stat.seriesFor(COUNTRY);

  const diffs = new Map<number, DiffRecord>();
  for (const g of growth) {
    if (g.country !== COUNTRY || g.peer_group !== stat.peerGroup) continue;
    if (g.indicator !== stat.indicator || g.source !== stat.source || g.source_series !== sourceSeries) {
      throw new Error(`Record does not belong to ${stat.indicator} ${sourceSeries}: ${JSON.stringify(g)}`);
    }
    diffs.set(g.year, g);
  }

  const records = cabinetTerms(cabinetsCsv, cabinetYears).map((c): CabinetSummary => {
    const years = c.years;
    const lag0 = weigh(years, diffs, 0);

    return {
      cabinet_key: c.key,
      cabinet_name: c.name,
      prime_minister: c.primeMinister,
      formation_date: c.formationDate,
      end_date: c.endDate,
      peer_group: stat.peerGroup,
      source_series: sourceSeries,
      days_total: c.daysTotal,
      days_covered: lag0.days_covered,
      provisional_avg_vs_v4: lag0.provisional_avg_vs_v4,
      years_used: lag0.years_used,
      flags: lag0.flags,
      ...(lag0.notes_inherited ? { notes_inherited: lag0.notes_inherited } : {}),
      qualified: lag0.qualified,
      lag1: weigh(years, diffs, 1),
    };
  });
  return { as_of: cabinetYears.as_of, records };
}

// ---- level_index: entry and exit index by majority year -------------------------

export interface CabinetLevelSummary {
  cabinet_key: string;
  /** 0: entry = year before the first majority year, exit = last majority year; 1: both one year later. */
  lag: number;
  /** Calendar years in which this cabinet was in office for the majority of the days counted. */
  majority_years: number[];
  /** null when the cabinet has no majority year. */
  entry_year: number | null;
  /** Hungary's level index in entry_year; null when that year has no index value. */
  entry_index: number | null;
  exit_year: number | null;
  exit_index: number | null;
  /** exit_index - entry_index, in index points; null unless both exist. */
  change: number | null;
  /** days_total >= QUALIFYING_DAYS, on the cabinet's total days in office (both lags alike). */
  qualified: boolean;
  /** Flags of the entry and exit year's records. */
  flags: Flag[];
  /** Notes of the entry and exit year's records; absent (never empty) when none. */
  notes_inherited?: InheritedNotes[];
}

export interface CabinetLevelSummaryFile {
  as_of: string;
  records: CabinetLevelSummary[];
}

/**
 * Year -> the cabinet in office for more than half of the days counted in that year
 * (for the partial as_of year, the days so far). Fails if no cabinet has a strict
 * majority, which includes a tie, rather than pick one.
 */
export function majorityCabinets(cabinetYears: CabinetYearsFile): Map<number, string> {
  const byYear = new Map<number, CabinetYear[]>();
  for (const r of cabinetYears.records) byYear.set(r.year, [...(byYear.get(r.year) ?? []), r]);
  const majority = new Map<number, string>();
  for (const [year, rows] of [...byYear].sort((a, b) => a[0] - b[0])) {
    const total = rows.reduce((s, r) => s + r.days, 0);
    const winner = rows.find((r) => r.days * 2 > total);
    if (!winner) {
      throw new Error(`${year}: no cabinet holds a majority of the days (${rows.map((r) => `${r.cabinet_key} ${r.days}`).join(", ")})`);
    }
    majority.set(year, winner.cabinet_key);
  }
  return majority;
}

export function summariseCabinetLevels(args: {
  stat: LevelStat;
  cabinetsCsv: string;
  cabinetYears: CabinetYearsFile;
  levels: LevelVsPeers[];
}): CabinetLevelSummaryFile {
  const { stat, cabinetsCsv, cabinetYears, levels } = args;
  const sourceSeries = stat.seriesFor(COUNTRY);

  const index = new Map<number, LevelVsPeers>();
  for (const l of levels) {
    if (l.country !== COUNTRY || l.peer_group !== stat.peerGroup) continue;
    if (l.indicator !== stat.indicator || l.source !== stat.source || l.source_series !== sourceSeries) {
      throw new Error(`Level record does not belong to ${stat.indicator} ${sourceSeries}: ${JSON.stringify(l)}`);
    }
    index.set(l.year, l);
  }

  const majority = majorityCabinets(cabinetYears);
  const records: CabinetLevelSummary[] = [];
  for (const c of cabinetTerms(cabinetsCsv, cabinetYears)) {
    const majorityYears = [...majority].filter(([, k]) => k === c.key).map(([y]) => y);
    for (const lag of [0, 1]) {
      const qualified = c.daysTotal >= QUALIFYING_DAYS;
      if (majorityYears.length === 0) {
        records.push({
          cabinet_key: c.key,
          lag,
          majority_years: [],
          entry_year: null,
          entry_index: null,
          exit_year: null,
          exit_index: null,
          change: null,
          qualified,
          flags: [],
        });
        continue;
      }
      const entryYear = majorityYears[0]! - 1 + lag;
      const exitYear = majorityYears[majorityYears.length - 1]! + lag;
      const entry = index.get(entryYear);
      const exit = index.get(exitYear);
      const used = [entry, exit].filter((r): r is LevelVsPeers => r !== undefined);
      const notes = mergeInheritedNotes(used.flatMap((r) => r.notes_inherited ?? []));
      records.push({
        cabinet_key: c.key,
        lag,
        majority_years: majorityYears,
        entry_year: entryYear,
        entry_index: entry?.index ?? null,
        exit_year: exitYear,
        exit_index: exit?.index ?? null,
        change: entry && exit ? exit.index - entry.index : null,
        qualified,
        flags: [...new Set(used.flatMap((r) => r.flags))].sort(),
        ...(notes.length > 0 ? { notes_inherited: notes } : {}),
      });
    }
  }
  return { as_of: cabinetYears.as_of, records };
}

// ---- dispatch by statistic type ---------------------------------------------------

export type AnyCabinetSummaryFile = CabinetSummaryFile | CabinetLevelSummaryFile;

/** Builds a statistic's cabinet summary from the statistic's own records. */
export function summariseStat(args: {
  stat: PeerStat;
  cabinetsCsv: string;
  cabinetYears: CabinetYearsFile;
  records: GrowthVsPeers[] | LevelVsPeers[] | DiffVsPeers[];
}): AnyCabinetSummaryFile {
  const { stat, cabinetsCsv, cabinetYears, records } = args;
  return stat.type === "level_index"
    ? summariseCabinetLevels({ stat, cabinetsCsv, cabinetYears, levels: records as LevelVsPeers[] })
    : summariseCabinets({ stat, cabinetsCsv, cabinetYears, growth: records as (GrowthVsPeers | DiffVsPeers)[] });
}

export async function summariseFromDisk(stat: PeerStat): Promise<AnyCabinetSummaryFile> {
  return summariseStat({
    stat,
    cabinetsCsv: await readFile(join(MANUAL_DIR, "cabinets.csv"), "utf-8"),
    cabinetYears: JSON.parse(await readFile(CABINET_YEARS_FILE, "utf-8")) as CabinetYearsFile,
    records: JSON.parse(await readFile(stat.file, "utf-8")) as GrowthVsPeers[] | LevelVsPeers[] | DiffVsPeers[],
  });
}

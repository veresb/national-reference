/**
 * Provisional average vs V4: for each Hungarian cabinet, the day-weighted average
 * of Hungary's annual diff_pp versus the V4 peer average. This is a descriptive
 * placeholder, NOT the cumulative GAP statistic (which is not yet specified).
 *
 * Two attribution rules are computed side by side; neither is treated as correct:
 *   lag 0 ("t"):   days in office in year y are weighted by diff_pp of year y;
 *   lag 1 ("t+1"): days in office in year y are weighted by diff_pp of year y+1.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import { CABINET_SUMMARY_FILE, MANUAL_DIR, type Flag, type GrowthStat, type GrowthVsPeers } from "./vs-peers.ts";
import { PROCESSED_DIR } from "./records.ts";

/** Cabinets are Hungarian; the statistic (and its peer group) comes from GROWTH_STATS. */
export const COUNTRY = "HUN";
export { CABINET_SUMMARY_FILE };
export const CABINET_YEARS_FILE = join(PROCESSED_DIR, COUNTRY, "cabinet_years.json");

/**
 * Minimum days covered for an average to be "qualified", like the minimum plate
 * appearances baseball-reference requires before ranking a rate stat. Unqualified
 * averages are still computed and stored; they are just not comparable with full terms.
 */
export const QUALIFYING_DAYS = 365;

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
function weigh(years: CabinetYear[], diffs: Map<number, GrowthVsPeers>, lag: number): LaggedAverage {
  let daysCovered = 0;
  let weighted = 0;
  const used: number[] = [];
  const flags = new Set<Flag>();
  for (const y of years) {
    const g = diffs.get(y.year + lag);
    if (!g) continue;
    daysCovered += y.days;
    weighted += y.days * g.diff_pp;
    used.push(y.year);
    for (const f of g.flags) flags.add(f);
  }
  return {
    lag,
    days_covered: daysCovered,
    provisional_avg_vs_v4: daysCovered > 0 ? weighted / daysCovered : null,
    years_used: used,
    diff_years_used: used.map((y) => y + lag),
    flags: [...flags].sort(),
    qualified: daysCovered >= QUALIFYING_DAYS,
  };
}

function dayBefore(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`) - 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export function summariseCabinets(args: {
  stat: GrowthStat;
  cabinetsCsv: string;
  cabinetYears: CabinetYearsFile;
  growth: GrowthVsPeers[];
}): CabinetSummaryFile {
  const { stat, cabinetsCsv, cabinetYears, growth } = args;
  const sourceSeries = stat.seriesFor(COUNTRY);
  const cabinets = parseCsv(cabinetsCsv).sort((a, b) => a["formation_date"]!.localeCompare(b["formation_date"]!));

  const diffs = new Map<number, GrowthVsPeers>();
  for (const g of growth) {
    if (g.country !== COUNTRY || g.peer_group !== stat.peerGroup) continue;
    if (g.indicator !== stat.indicator || g.source !== stat.source || g.source_series !== sourceSeries) {
      throw new Error(`Growth record does not belong to ${stat.indicator} ${sourceSeries}: ${JSON.stringify(g)}`);
    }
    diffs.set(g.year, g);
  }

  const records = cabinets.map((c, i): CabinetSummary => {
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

    const lag0 = weigh(years, diffs, 0);

    return {
      cabinet_key: key,
      cabinet_name: c["name"]!,
      prime_minister: c["prime_minister"]!,
      formation_date: c["formation_date"]!,
      end_date: endDate,
      peer_group: stat.peerGroup,
      source_series: sourceSeries,
      days_total: years.reduce((s, y) => s + y.days, 0),
      days_covered: lag0.days_covered,
      provisional_avg_vs_v4: lag0.provisional_avg_vs_v4,
      years_used: lag0.years_used,
      flags: lag0.flags,
      qualified: lag0.qualified,
      lag1: weigh(years, diffs, 1),
    };
  });
  return { as_of: cabinetYears.as_of, records };
}

export async function summariseFromDisk(stat: GrowthStat): Promise<CabinetSummaryFile> {
  return summariseCabinets({
    stat,
    cabinetsCsv: await readFile(join(MANUAL_DIR, "cabinets.csv"), "utf-8"),
    cabinetYears: JSON.parse(await readFile(CABINET_YEARS_FILE, "utf-8")) as CabinetYearsFile,
    growth: JSON.parse(await readFile(stat.file, "utf-8")) as GrowthVsPeers[],
  });
}

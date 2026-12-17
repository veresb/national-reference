/**
 * Statistics versus peers: a country compared with the unweighted mean of the other
 * members of its peer group, year by year. Three statistic types share one registry
 * (PEER_STATS) and one comparison core (compareWithPeers):
 *
 *   growth_diff_pp: own year-on-year growth minus the peers' mean growth, in pp;
 *   level_index:    own value as an index of the peers' mean value (peers = 100);
 *   level_diff_pp:  own value minus the peers' mean value, in pp, for indicators that
 *                   are themselves percentages (e.g. health spending as % of GDP),
 *                   where a growth rate or an index of a share would mislead.
 *
 * The core owns everything the types have in common: explicit source/series
 * selection, the peer set, the completeness rule, the vintage check, the
 * reconstructed flag and the inheritance of source notes. The compute script and
 * the build check both call computeFromDisk on the same inputs.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import {
  PROCESSED_DIR,
  ROOT,
  type IndicatorKey,
  type NoteCode,
  type ObservationRecord,
  type SourceKey,
} from "./records.ts";

export const MANUAL_DIR = join(ROOT, "data", "manual");
export const COMPUTED_DIR = join(PROCESSED_DIR, "computed");

export type Flag = "reconstructed";

/** The note codes one input country carried on the input values a record used. */
export interface InheritedNotes {
  country: string;
  codes: NoteCode[];
  /**
   * The indicator of the input record the notes are on, when it is not the statistic's
   * own indicator: e.g. "population" for gdp_pc_ppp (see derived_series.csv). Absent
   * for notes on the statistic's own input indicator.
   */
  via?: IndicatorKey;
}

/**
 * Merges note entries into one per (country, via), in order of first appearance,
 * with the union of their codes, sorted. Shared by every statistic and summary that
 * inherits notes.
 */
export function mergeInheritedNotes(entries: InheritedNotes[]): InheritedNotes[] {
  const merged = new Map<string, { country: string; via?: IndicatorKey; codes: Set<NoteCode> }>();
  for (const e of entries) {
    const key = `${e.country}|${e.via ?? ""}`;
    const m = merged.get(key) ?? { country: e.country, ...(e.via ? { via: e.via } : {}), codes: new Set<NoteCode>() };
    for (const c of e.codes) m.codes.add(c);
    merged.set(key, m);
  }
  return [...merged.values()].map((m) => ({
    country: m.country,
    codes: [...m.codes].sort(),
    ...(m.via ? { via: m.via } : {}),
  }));
}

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
  /** Notes on the inputs used (own and peers, year and year-1); absent (never empty) when none. */
  notes_inherited?: InheritedNotes[];
  /** Vintage of every input record used (all must agree). */
  vintage: string;
}

export interface LevelVsPeers {
  country: string;
  year: number;
  peer_group: string;
  indicator: IndicatorKey;
  source: SourceKey;
  /** As in GrowthVsPeers. */
  source_series: string;
  /** value[year] */
  own_value: number;
  /** Unweighted mean of the other members' values in the same year. */
  peer_avg: number;
  /** own_value / peer_avg * 100 */
  index: number;
  peers_used: string[];
  flags: Flag[];
  /** Notes on the inputs used (own and peers, this year); absent (never empty) when none. */
  notes_inherited?: InheritedNotes[];
  /** Vintage of every input record used (all must agree). */
  vintage: string;
}

export interface DiffVsPeers {
  country: string;
  year: number;
  peer_group: string;
  indicator: IndicatorKey;
  source: SourceKey;
  /** As in GrowthVsPeers. */
  source_series: string;
  /** value[year], a percentage */
  own_value: number;
  /** Unweighted mean of the other members' values in the same year. */
  peer_avg: number;
  /** own_value - peer_avg, in percentage points. */
  diff_pp: number;
  peers_used: string[];
  flags: Flag[];
  /** Notes on the inputs used (own and peers, this year); absent (never empty) when none. */
  notes_inherited?: InheritedNotes[];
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

/**
 * derived_series.csv: an indicator that the source computes from two others for the
 * same country and year. Notes the source puts on the inputs apply to it as well.
 */
export interface DerivedSeries {
  indicator: string;
  source: string;
  /** The input indicators (numerator, denominator). */
  inputs: IndicatorKey[];
}

export function parseDerivedSeries(text: string): DerivedSeries[] {
  return parseCsv(text).map((r) => {
    const { indicator, source, numerator, denominator, justification } = r;
    if (!indicator || !source || !numerator || !denominator || !justification) {
      throw new Error(`derived_series.csv: bad row ${JSON.stringify(r)}`);
    }
    return { indicator, source, inputs: [numerator as IndicatorKey, denominator as IndicatorKey] };
  });
}

interface Series {
  values: Map<number, number>;
  vintages: Map<number, string>;
  /** year -> notes on that year's record, and on the inputs' records for a derived series */
  notes: Map<number, { codes: NoteCode[]; via?: IndicatorKey }[]>;
}

/**
 * Selects one explicitly named series from a country's records: indicator, source
 * and source_series must all match. Nothing is taken just because it exists.
 *
 * If the series is derived from other indicators (derived_series.csv), each year's
 * notes also include the notes on those inputs' records for the same year. Each
 * input indicator must have exactly one series from this source.
 */
function selectSeries(
  country: string,
  records: ObservationRecord[],
  indicator: IndicatorKey,
  source: SourceKey,
  sourceSeries: string,
  derivedFrom: IndicatorKey[],
): Series {
  const rows = records.filter(
    (r) => r.country === country && r.indicator === indicator && r.source === source && r.source_series === sourceSeries,
  );
  if (rows.length === 0) throw new Error(`${country} ${indicator} ${source} ${sourceSeries}: no records`);
  const values = new Map<number, number>();
  const vintages = new Map<number, string>();
  const notes = new Map<number, { codes: NoteCode[]; via?: IndicatorKey }[]>();
  for (const r of rows) {
    if (r.forecast) continue; // actual values only
    values.set(r.year, r.value);
    vintages.set(r.year, r.vintage);
    const codes = (r.notes ?? []).flatMap((n) => n.codes);
    if (codes.length > 0) notes.set(r.year, [{ codes }]);
  }

  for (const input of derivedFrom) {
    const inputRows = records.filter((r) => r.country === country && r.indicator === input && r.source === source && !r.forecast);
    const codes = new Set(inputRows.map((r) => r.source_series));
    if (codes.size !== 1) {
      throw new Error(`${country} ${indicator} is derived from ${input}, which has ${codes.size} ${source} series (${[...codes].join(", ")})`);
    }
    for (const r of inputRows) {
      if (!values.has(r.year) || !r.notes) continue;
      notes.set(r.year, [...(notes.get(r.year) ?? []), { codes: r.notes.flatMap((n) => n.codes), via: input }]);
    }
  }
  return { values, vintages, notes };
}

interface PeerInputs {
  peerGroup: string;
  members: string[];
  indicator: IndicatorKey;
  source: SourceKey;
  /** The series code for each country; one series per comparison, never mixed. */
  seriesFor: (country: string) => string;
  recordsByCountry: Map<string, ObservationRecord[]>;
  reconstructed: ReconstructedRange[];
  derived: DerivedSeries[];
}

/** What a statistic type measures per country and year, from which input years. */
interface Measure {
  /** The input years a value for `year` is computed from. */
  inputYears: (year: number) => number[];
  /** The measure from one country's values for those years, in the same order. */
  of: (values: number[]) => number;
}

/** One country-year compared with its peers; the type-independent part of a record. */
interface Comparison {
  country: string;
  year: number;
  sourceSeries: string;
  own: number;
  peerAvg: number;
  peers: string[];
  flags: Flag[];
  notesInherited: InheritedNotes[];
  vintage: string;
}

/**
 * The shared core. A year is computed only if the country and every peer have all
 * its input years; the inputs must share one vintage; any reconstructed input sets
 * the flag; every input's note codes are inherited, per country, including the notes
 * on the inputs of a derived series.
 */
function compareWithPeers(inputs: PeerInputs, measure: Measure): { comparisons: Comparison[]; skipped: Skipped[] } {
  const { peerGroup, members, indicator, source, seriesFor, recordsByCountry, reconstructed, derived } = inputs;
  if (members.length < 2) throw new Error(`Peer group ${peerGroup} needs at least 2 members`);
  const derivedFrom = derived.filter((d) => d.indicator === indicator && d.source === source).flatMap((d) => d.inputs);

  const series = new Map<string, Series>();
  for (const c of members) {
    const records = recordsByCountry.get(c);
    if (!records) throw new Error(`No records loaded for ${c}`);
    series.set(c, selectSeries(c, records, indicator, source, seriesFor(c), derivedFrom));
  }

  const valueOf = (c: string, years: number[]): number | null => {
    const vs = years.map((y) => series.get(c)!.values.get(y));
    return vs.every((v) => v !== undefined) ? measure.of(vs as number[]) : null;
  };

  const comparisons: Comparison[] = [];
  const skipped: Skipped[] = [];
  for (const country of members) {
    const own = series.get(country)!;
    const peers = members.filter((m) => m !== country);
    for (const year of [...own.values.keys()].sort((a, b) => a - b)) {
      const years = measure.inputYears(year);
      const used = [country, ...peers];
      const missing = used.filter((c) => valueOf(c, years) === null);
      if (missing.length > 0) {
        skipped.push({ country, year, reason: `no value for ${years.join(" and ")}: ${missing.join(", ")}` });
        continue;
      }

      const ownValue = valueOf(country, years)!;
      const peerValues = peers.map((p) => valueOf(p, years)!);
      const peerAvg = peerValues.reduce((a, b) => a + b, 0) / peerValues.length;

      const vintages = new Set(used.flatMap((c) => years.map((y) => series.get(c)!.vintages.get(y)!)));
      if (vintages.size !== 1) {
        throw new Error(`${country} ${year}: inputs have mixed vintages (${[...vintages].join(", ")})`);
      }

      const reconstructedInput = used.some((c) =>
        years.some((y) => isReconstructed(reconstructed, c, indicator, source, y)),
      );
      const notesInherited = mergeInheritedNotes(
        used.flatMap((c) => years.flatMap((y) => (series.get(c)!.notes.get(y) ?? []).map((n) => ({ country: c, ...n })))),
      );

      comparisons.push({
        country,
        year,
        sourceSeries: seriesFor(country),
        own: ownValue,
        peerAvg,
        peers,
        flags: reconstructedInput ? ["reconstructed"] : [],
        notesInherited,
        vintage: [...vintages][0]!,
      });
    }
  }
  comparisons.sort((a, b) => a.country.localeCompare(b.country) || a.year - b.year);
  return { comparisons, skipped };
}

const GROWTH: Measure = {
  inputYears: (year) => [year - 1, year],
  of: ([prev, v]) => (v! / prev! - 1) * 100,
};

const LEVEL: Measure = {
  inputYears: (year) => [year],
  of: ([v]) => v!,
};

export function computeGrowthVsPeers(inputs: PeerInputs): { results: GrowthVsPeers[]; skipped: Skipped[] } {
  const { comparisons, skipped } = compareWithPeers(inputs, GROWTH);
  const results = comparisons.map(
    (c): GrowthVsPeers => ({
      country: c.country,
      year: c.year,
      peer_group: inputs.peerGroup,
      indicator: inputs.indicator,
      source: inputs.source,
      source_series: c.sourceSeries,
      own_growth: c.own,
      peer_avg: c.peerAvg,
      diff_pp: c.own - c.peerAvg,
      peers_used: c.peers,
      flags: c.flags,
      ...(c.notesInherited.length > 0 ? { notes_inherited: c.notesInherited } : {}),
      vintage: c.vintage,
    }),
  );
  return { results, skipped };
}

export function computeLevelVsPeers(inputs: PeerInputs): { results: LevelVsPeers[]; skipped: Skipped[] } {
  const { comparisons, skipped } = compareWithPeers(inputs, LEVEL);
  const results = comparisons.map(
    (c): LevelVsPeers => ({
      country: c.country,
      year: c.year,
      peer_group: inputs.peerGroup,
      indicator: inputs.indicator,
      source: inputs.source,
      source_series: c.sourceSeries,
      own_value: c.own,
      peer_avg: c.peerAvg,
      index: (c.own / c.peerAvg) * 100,
      peers_used: c.peers,
      flags: c.flags,
      ...(c.notesInherited.length > 0 ? { notes_inherited: c.notesInherited } : {}),
      vintage: c.vintage,
    }),
  );
  return { results, skipped };
}

export function computeDiffVsPeers(inputs: PeerInputs): { results: DiffVsPeers[]; skipped: Skipped[] } {
  const { comparisons, skipped } = compareWithPeers(inputs, LEVEL);
  const results = comparisons.map(
    (c): DiffVsPeers => ({
      country: c.country,
      year: c.year,
      peer_group: inputs.peerGroup,
      indicator: inputs.indicator,
      source: inputs.source,
      source_series: c.sourceSeries,
      own_value: c.own,
      peer_avg: c.peerAvg,
      diff_pp: c.own - c.peerAvg,
      peers_used: c.peers,
      flags: c.flags,
      ...(c.notesInherited.length > 0 ? { notes_inherited: c.notesInherited } : {}),
      vintage: c.vintage,
    }),
  );
  return { results, skipped };
}

// ---- Published statistics versus peers ------------------------------------------

export type StatType = "growth_diff_pp" | "level_index" | "level_diff_pp";

interface StatBase {
  type: StatType;
  peerGroup: string;
  indicator: IndicatorKey;
  source: SourceKey;
  /** Series label shared by all countries (for AMECO, the code without the country prefix). */
  series: string;
  seriesFor: (country: string) => string;
  /** The series shown by default when an indicator has several. One per (type, indicator). */
  isDefault: boolean;
  file: string;
  /**
   * Output of the per-cabinet summary built from this statistic. Its kind follows
   * the statistic type (see cabinet-summary.ts): growth_diff_pp and level_diff_pp ->
   * day-weighted average of diff_pp; level_index -> entry and exit index by majority year.
   */
  cabinetSummaryFile: string;
}

export interface GrowthStat extends StatBase {
  type: "growth_diff_pp";
}

export interface LevelStat extends StatBase {
  type: "level_index";
}

export interface DiffStat extends StatBase {
  type: "level_diff_pp";
}

export type PeerStat = GrowthStat | LevelStat | DiffStat;

export const GROWTH_VS_PEERS_FILE = join(COMPUTED_DIR, "growth_vs_peers.json");
export const GROWTH_STATS_INDEX_FILE = join(COMPUTED_DIR, "growth_vs_peers.index.json");
export const LEVEL_STATS_INDEX_FILE = join(COMPUTED_DIR, "level_vs_peers.index.json");
export const DIFF_STATS_INDEX_FILE = join(COMPUTED_DIR, "diff_vs_peers.index.json");
export const CABINET_SUMMARY_FILE = join(COMPUTED_DIR, "cabinet_summary_vs_peers.json");

const ameco = (suffix: string) => (country: string) => `${country}.${suffix}`;

/** A World Bank level-index statistic for one indicator: the series code is the same for every country. */
const worldbankLevel = (indicator: IndicatorKey, series: string): LevelStat => ({
  type: "level_index",
  peerGroup: "V4",
  indicator,
  source: "worldbank",
  series,
  seriesFor: () => series,
  isDefault: true,
  file: join(COMPUTED_DIR, `level_vs_peers.${indicator}.${series}.json`),
  cabinetSummaryFile: join(COMPUTED_DIR, `cabinet_summary_level_vs_peers.${indicator}.${series}.json`),
});

/** A World Bank level-difference statistic (a percentage indicator, own minus peers in pp). */
const worldbankDiff = (indicator: IndicatorKey, series: string): DiffStat => ({
  type: "level_diff_pp",
  peerGroup: "V4",
  indicator,
  source: "worldbank",
  series,
  seriesFor: () => series,
  isDefault: true,
  file: join(COMPUTED_DIR, `diff_vs_peers.${indicator}.${series}.json`),
  cabinetSummaryFile: join(COMPUTED_DIR, `cabinet_summary_diff_vs_peers.${indicator}.${series}.json`),
});

/** An AMECO level-difference statistic (a percentage of GDP, own minus peers in pp). */
const amecoDiff = (indicator: IndicatorKey, suffix: string): DiffStat => {
  const label = suffix.split(".").pop()!; // e.g. "UBLG"; unique per indicator, used in file names
  return {
    type: "level_diff_pp",
    peerGroup: "V4",
    indicator,
    source: "ameco",
    series: suffix,
    seriesFor: ameco(suffix),
    isDefault: true,
    file: join(COMPUTED_DIR, `diff_vs_peers.${indicator}.${label}.json`),
    cabinetSummaryFile: join(COMPUTED_DIR, `cabinet_summary_diff_vs_peers.${indicator}.${label}.json`),
  };
};

/**
 * A Eurostat level-difference statistic (a percentage or points indicator, own minus peers).
 * `isDefault` is false for a series kept next to the default one (an earlier methodology).
 */
const eurostatDiff = (indicator: IndicatorKey, series: string, isDefault = true): DiffStat => ({
  ...worldbankDiff(indicator, series),
  source: "eurostat",
  isDefault,
});

/** A Eurostat level-index statistic (peers = 100). */
const eurostatLevel = (indicator: IndicatorKey, series: string): LevelStat => ({
  ...worldbankLevel(indicator, series),
  source: "eurostat",
});

export const PEER_STATS: PeerStat[] = [
  {
    type: "growth_diff_pp",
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
    type: "growth_diff_pp",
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
    type: "growth_diff_pp",
    peerGroup: "V4",
    indicator: "real_compensation_per_employee",
    source: "ameco",
    series: "3.1.0.0.RWCDV",
    seriesFor: ameco("3.1.0.0.RWCDV"),
    isDefault: false,
    file: join(COMPUTED_DIR, "growth_vs_peers.real_compensation_per_employee.RWCDV.json"),
    cabinetSummaryFile: join(COMPUTED_DIR, "cabinet_summary_vs_peers.real_compensation_per_employee.RWCDV.json"),
  },
  worldbankLevel("gdp_pc_ppp", "NY.GDP.PCAP.PP.KD"),
  worldbankLevel("tfr", "SP.DYN.TFRT.IN"),
  worldbankLevel("life_expectancy", "SP.DYN.LE00.IN"),
  worldbankDiff("health_exp_gov_gdp", "SH.XPD.GHED.GD.ZS"),
  worldbankDiff("health_exp_current_gdp", "SH.XPD.CHEX.GD.ZS"),
  worldbankDiff("health_exp_private_share", "SH.XPD.PVTD.CH.ZS"),
  worldbankDiff("health_exp_oop_share", "SH.XPD.OOPC.CH.ZS"),
  worldbankDiff("health_exp_gov_share_of_gge", "SH.XPD.GHED.GE.ZS"),
  worldbankLevel("health_exp_gov_pc_ppp", "SH.XPD.GHED.PP.CD"),
  amecoDiff("gg_net_lending_gdp", "1.0.319.0.UBLG"),
  amecoDiff("gg_gross_debt_gdp", "1.0.319.0.UDGG"),
  amecoDiff("gg_revenue_gdp", "1.0.319.0.URTG"),
  amecoDiff("gg_expenditure_gdp", "1.0.319.0.UUTG"),
  amecoDiff("gfcf_gdp", "1.0.0.0.UIGT_UVGD"),
  {
    // Inflation: growth of the HICP index (own inflation minus the peers' mean, in pp).
    type: "growth_diff_pp",
    peerGroup: "V4",
    indicator: "hicp_index",
    source: "ameco",
    series: "1.0.0.0.ZCPIH",
    seriesFor: ameco("1.0.0.0.ZCPIH"),
    isDefault: true,
    file: join(COMPUTED_DIR, "growth_vs_peers.hicp_index.ZCPIH.json"),
    cabinetSummaryFile: join(COMPUTED_DIR, "cabinet_summary_vs_peers.hicp_index.ZCPIH.json"),
  },
  // Eurostat: Labour Force Survey rates, current series (2009-) and the earlier "_h" history.
  eurostatDiff("unemployment_rate", "une_rt_a"),
  eurostatDiff("unemployment_rate", "une_rt_a_h", false),
  eurostatDiff("employment_rate", "lfsi_emp_a"),
  eurostatDiff("employment_rate", "lfsi_emp_a_h", false),
  // Eurostat: living standards and inequality/poverty (EU-SILC).
  eurostatLevel("aic_pc_pps_eu", "prc_ppp_ind_1.A01"),
  eurostatDiff("gini", "ilc_di12"),
  eurostatDiff("arope", "ilc_peps01n"),
  eurostatDiff("arope", "ilc_peps01", false),
  worldbankDiff("edu_exp_gdp", "SE.XPD.TOTL.GD.ZS"),
  // Derived at ingest: SM.POP.NETM / SP.POP.TOTL x 1000 (see ingest-worldbank.ts).
  worldbankDiff("net_migration_per_1000", "SM.POP.NETM.PER1000"),
  // Governance estimates are index points (about -2.5 to +2.5), not percentages: the
  // same own-minus-peers difference, whose diff_pp field then holds index points.
  worldbankDiff("wgi_corruption", "GOV_WGI_CC.EST"),
  worldbankDiff("wgi_rule_of_law", "GOV_WGI_RL.EST"),
  worldbankDiff("wgi_gov_effectiveness", "GOV_WGI_GE.EST"),
  worldbankDiff("wgi_voice", "GOV_WGI_VA.EST"),
  worldbankDiff("wgi_reg_quality", "GOV_WGI_RQ.EST"),
  worldbankDiff("wgi_pol_stability", "GOV_WGI_PV.EST"),
];

// ---- Own change (no comparison) ---------------------------------------------------

/**
 * A series shown with its own year-on-year change and no peer comparison, because a
 * comparison would be meaningless: the exchange rate of the national currency against
 * the euro (different currencies; Slovakia on the euro since 2009).
 */
export interface OwnChange {
  indicator: IndicatorKey;
  source: SourceKey;
  series: string;
  seriesFor: (country: string) => string;
  file: string;
}

export interface OwnChangeRecord {
  country: string;
  year: number;
  indicator: IndicatorKey;
  source: SourceKey;
  source_series: string;
  value: number;
  previous: number;
  /** (value[year] / value[year-1] - 1) * 100 */
  change_pct: number;
  vintage: string;
}

export const OWN_CHANGES: OwnChange[] = [
  {
    // Inflation: HICP index year-on-year, own series for every country (no comparison needed).
    indicator: "hicp_index",
    source: "ameco",
    series: "1.0.0.0.ZCPIH",
    seriesFor: ameco("1.0.0.0.ZCPIH"),
    file: join(COMPUTED_DIR, "change.hicp_index.ZCPIH.json"),
  },
  {
    indicator: "eur_exchange_rate",
    source: "ameco",
    series: "1.0.99.0.XNE",
    seriesFor: ameco("1.0.99.0.XNE"),
    file: join(COMPUTED_DIR, "change.eur_exchange_rate.XNE.json"),
  },
];

/** Year-on-year change of each country's actual values; a year needs both it and the year before. */
export function computeOwnChange(spec: OwnChange, recordsByCountry: Map<string, ObservationRecord[]>): OwnChangeRecord[] {
  const out: OwnChangeRecord[] = [];
  for (const [country, records] of [...recordsByCountry].sort((a, b) => a[0].localeCompare(b[0]))) {
    const series = selectSeries(country, records, spec.indicator, spec.source, spec.seriesFor(country), []);
    for (const year of [...series.values.keys()].sort((a, b) => a - b)) {
      const prev = series.values.get(year - 1);
      if (prev === undefined) continue;
      const value = series.values.get(year)!;
      const v0 = series.vintages.get(year)!;
      if (series.vintages.get(year - 1) !== v0) throw new Error(`${country} ${year}: inputs have mixed vintages`);
      out.push({
        country,
        year,
        indicator: spec.indicator,
        source: spec.source,
        source_series: spec.seriesFor(country),
        value,
        previous: prev,
        change_pct: (value / prev - 1) * 100,
        vintage: v0,
      });
    }
  }
  return out;
}

export const OWN_CHANGES_INDEX_FILE = join(COMPUTED_DIR, "change.index.json");

/** The index written next to the own-change files: which file holds which (indicator, source, series). */
export function ownChangesIndex(): object {
  return OWN_CHANGES.map((c) => ({
    file: c.file.split("/").pop(),
    indicator: c.indicator,
    source: c.source,
    series: c.series,
  }));
}

export async function ownChangeFromDisk(spec: OwnChange): Promise<OwnChangeRecord[]> {
  const groups = parsePeerGroups(await readFile(join(MANUAL_DIR, "peer_groups.csv"), "utf-8"));
  const recordsByCountry = new Map<string, ObservationRecord[]>();
  for (const c of groups.get("V4")!) {
    recordsByCountry.set(c, JSON.parse(await readFile(join(PROCESSED_DIR, c, `${spec.source}.json`), "utf-8")) as ObservationRecord[]);
  }
  return computeOwnChange(spec, recordsByCountry);
}

export const GROWTH_STATS = PEER_STATS.filter((s): s is GrowthStat => s.type === "growth_diff_pp");
export const LEVEL_STATS = PEER_STATS.filter((s): s is LevelStat => s.type === "level_index");
export const DIFF_STATS = PEER_STATS.filter((s): s is DiffStat => s.type === "level_diff_pp");

function checkDefaults(stats: PeerStat[]): void {
  for (const ind of new Set(stats.map((s) => s.indicator))) {
    const defaults = stats.filter((s) => s.indicator === ind && s.isDefault).length;
    if (defaults !== 1) throw new Error(`PEER_STATS: ${stats[0]!.type} ${ind} has ${defaults} default series, expected 1`);
  }
}

/** The index written next to the growth files: which file holds what, and the default series. */
export function growthStatsIndex(): object {
  checkDefaults(GROWTH_STATS);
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

/** The same for the level-index files. */
export function levelStatsIndex(): object {
  checkDefaults(LEVEL_STATS);
  return LEVEL_STATS.map((s) => ({
    file: s.file.split("/").pop(),
    type: s.type,
    peer_group: s.peerGroup,
    indicator: s.indicator,
    source: s.source,
    series: s.series,
    default: s.isDefault,
    cabinet_summary_file: s.cabinetSummaryFile.split("/").pop(),
  }));
}

/** The same for the level-difference files. */
export function diffStatsIndex(): object {
  checkDefaults(DIFF_STATS);
  return DIFF_STATS.map((s) => ({
    file: s.file.split("/").pop(),
    type: s.type,
    peer_group: s.peerGroup,
    indicator: s.indicator,
    source: s.source,
    series: s.series,
    default: s.isDefault,
    cabinet_summary_file: s.cabinetSummaryFile.split("/").pop(),
  }));
}

/** Loads the manual files and the members' processed records for one statistic. */
async function loadInputs(stat: PeerStat): Promise<PeerInputs> {
  const { peerGroup, indicator, source, seriesFor } = stat;
  const groups = parsePeerGroups(await readFile(join(MANUAL_DIR, "peer_groups.csv"), "utf-8"));
  const members = groups.get(peerGroup);
  if (!members) throw new Error(`peer_groups.csv has no group ${peerGroup}`);
  const reconstructed = parseReconstructed(await readFile(join(MANUAL_DIR, "reconstructed.csv"), "utf-8"));
  const derived = parseDerivedSeries(await readFile(join(MANUAL_DIR, "derived_series.csv"), "utf-8"));

  const recordsByCountry = new Map<string, ObservationRecord[]>();
  for (const c of members) {
    // Processed files are one per (country, source); indicator, source and series
    // are still selected explicitly inside selectSeries.
    const text = await readFile(join(PROCESSED_DIR, c, `${source}.json`), "utf-8");
    recordsByCountry.set(c, JSON.parse(text) as ObservationRecord[]);
  }
  return { peerGroup, members, indicator, source, seriesFor, recordsByCountry, reconstructed, derived };
}

type Computed<T> = { results: T[]; skipped: Skipped[] };

/** Loads one statistic's inputs from disk and computes it. */
export async function computeFromDisk(stat: GrowthStat): Promise<Computed<GrowthVsPeers>>;
export async function computeFromDisk(stat: LevelStat): Promise<Computed<LevelVsPeers>>;
export async function computeFromDisk(stat: DiffStat): Promise<Computed<DiffVsPeers>>;
export async function computeFromDisk(stat: PeerStat): Promise<Computed<GrowthVsPeers | LevelVsPeers | DiffVsPeers>>;
export async function computeFromDisk(stat: PeerStat): Promise<Computed<GrowthVsPeers | LevelVsPeers | DiffVsPeers>> {
  const inputs = await loadInputs(stat);
  switch (stat.type) {
    case "growth_diff_pp":
      return computeGrowthVsPeers(inputs);
    case "level_index":
      return computeLevelVsPeers(inputs);
    case "level_diff_pp":
      return computeDiffVsPeers(inputs);
  }
}

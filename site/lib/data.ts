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
import type { DiffVsPeers, GrowthVsPeers, InheritedNotes, LevelVsPeers, OwnChangeRecord } from "../../scripts/lib/vs-peers.ts";
import type { CabinetRegisterFile, RegisterEntry, RegisterSegment } from "../../scripts/lib/cabinet-parties.ts";

export type {
  CabinetLevelSummary,
  CabinetSummary,
  DiffVsPeers,
  GrowthVsPeers,
  InheritedNotes,
  LevelVsPeers,
  ObservationRecord,
  OwnChangeRecord,
  RegisterEntry,
  RegisterSegment,
};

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

/**
 * A statistic for an indicator and peer group, located through the published index
 * file: the one with the given series label, or the default series if none is given.
 */
function findStat(indexFile: string, indicator: string, peerGroup: string, series?: string): IndexEntry {
  const entries = readJson<IndexEntry[]>(join(COMPUTED_DIR, indexFile));
  const matches = entries.filter(
    (e) => e.indicator === indicator && e.peer_group === peerGroup && (series === undefined ? e.default : e.series === series),
  );
  const what = `${indicator} ${peerGroup} ${series ?? "(default)"}`;
  if (matches.length !== 1) throw new Error(`${indexFile}: expected one ${what}, found ${matches.length}`);
  return matches[0]!;
}

const defaultStat = (indexFile: string, indicator: string, peerGroup: string) => findStat(indexFile, indicator, peerGroup);

const mine =
  (country: string, peerGroup: string) =>
  <T extends { country: string; peer_group: string; year: number }>(rows: T[]) =>
    rows.filter((r) => r.country === country && r.peer_group === peerGroup).sort((a, b) => a.year - b.year);

export interface GrowthStatData {
  /** The index's series label, e.g. "3.1.0.0.RWCDC". */
  series: string;
  isDefault: boolean;
  records: GrowthVsPeers[];
  byCabinet: CabinetSummaryFile;
}

/** One growth-vs-peers statistic for a country: its yearly records and its cabinet summary. */
export function growthStat(country: string, peerGroup: string, indicator: string, series?: string): GrowthStatData {
  const stat = findStat("growth_vs_peers.index.json", indicator, peerGroup, series);
  return {
    series: stat.series,
    isDefault: stat.default,
    records: mine(country, peerGroup)(readJson<GrowthVsPeers[]>(join(COMPUTED_DIR, stat.file))),
    byCabinet: readJson<CabinetSummaryFile>(join(COMPUTED_DIR, stat.cabinet_summary_file)),
  };
}

export interface LevelStatData {
  source: SourceKey;
  series: string;
  records: LevelVsPeers[];
  byCabinet: CabinetLevelSummaryFile;
}

/** The default level-index statistic for an indicator: its yearly records and its cabinet summary. */
export function levelStat(country: string, peerGroup: string, indicator: string): LevelStatData {
  const stat = defaultStat("level_vs_peers.index.json", indicator, peerGroup);
  return {
    source: stat.source as SourceKey,
    series: stat.series,
    records: mine(country, peerGroup)(readJson<LevelVsPeers[]>(join(COMPUTED_DIR, stat.file))),
    byCabinet: readJson<CabinetLevelSummaryFile>(join(COMPUTED_DIR, stat.cabinet_summary_file)),
  };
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
  const sources: SourceKey[] = ["worldbank", "ameco", "ksh", "eurostat"];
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
export function onlySeries(country: string, source: SourceKey, indicator: string): Map<number, ObservationRecord> {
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
  const own = mine(country, peerGroup);
  return {
    population: rawSeries(country, "worldbank", "population", "SP.POP.TOTL"),
    gdp: rawSeries(country, "worldbank", "gdp_ppp", "NY.GDP.MKTP.PP.KD"),
    // The same series the peer statistics use, as named in their index.
    gdpPerCapita: rawSeries(country, levelStat.source as SourceKey, "gdp_pc_ppp", levelStat.series),
    gdpPerCapitaInputs: derivedFrom("gdp_pc_ppp", levelStat.source as SourceKey).map((indicator) => ({
      indicator,
      series: onlySeries(country, levelStat.source as SourceKey, indicator),
    })),
    growth: own(readJson<GrowthVsPeers[]>(join(COMPUTED_DIR, growthStat.file))),
    level: own(readJson<LevelVsPeers[]>(join(COMPUTED_DIR, levelStat.file))),
    growthByCabinet: readJson<CabinetSummaryFile>(join(COMPUTED_DIR, growthStat.cabinet_summary_file)),
    levelByCabinet: readJson<CabinetLevelSummaryFile>(join(COMPUTED_DIR, levelStat.cabinet_summary_file)),
  };
}

/**
 * A Eurostat rate: the default (current) series and, where Eurostat keeps one, the earlier
 * series on the previous methodology (a separate series, never spliced), each with its
 * raw values for the country and its statistic vs peers.
 */
export interface EurostatRate {
  current: DiffStatData;
  currentRaw: Map<number, ObservationRecord>;
  previous?: DiffStatData;
  previousRaw?: Map<number, ObservationRecord>;
}

export function eurostatRate(country: string, peerGroup: string, indicator: string): EurostatRate {
  const raw = (d: DiffStatData) => rawSeries(country, d.source, indicator, d.series);
  const current = diffStat(country, peerGroup, indicator);
  const others = readJson<IndexEntry[]>(join(COMPUTED_DIR, "diff_vs_peers.index.json")).filter(
    (e) => e.indicator === indicator && e.peer_group === peerGroup && !e.default,
  );
  if (others.length > 1) throw new Error(`${indicator}: expected at most one earlier series, found ${others.length}`);
  const previous = others[0] ? diffStat(country, peerGroup, indicator, others[0].series) : undefined;
  return { current, currentRaw: raw(current), ...(previous ? { previous, previousRaw: raw(previous) } : {}) };
}

export interface LabourData {
  /** KSH table 20.1.1.63, year -> record. */
  grossEarnings: Map<number, ObservationRecord>;
  realEarningsIndex: Map<number, ObservationRecord>;
  cpiIndex: Map<number, ObservationRecord>;
  /** AMECO real compensation per employee, the default series (RWCDC), level, year -> record. */
  realCompensation: Map<number, ObservationRecord>;
  /** Growth vs peers: the default series (RWCDC) first, then the others (RWCDV). */
  compensation: GrowthStatData[];
  /** Eurostat Labour Force Survey rates: unemployment (15-74) and employment (20-64). */
  unemployment: EurostatRate;
  employment: EurostatRate;
}

export function labourData(country: string, peerGroup: string): LabourData {
  const ksh = (indicator: string) => onlySeries(country, "ksh", indicator);
  const def = growthStat(country, peerGroup, "real_compensation_per_employee");
  const others = readJson<IndexEntry[]>(join(COMPUTED_DIR, "growth_vs_peers.index.json"))
    .filter((e) => e.indicator === "real_compensation_per_employee" && e.peer_group === peerGroup && !e.default)
    .map((e) => growthStat(country, peerGroup, e.indicator, e.series));
  // The country's own code for the default series, as the statistic used it (e.g. HUN.3.1.0.0.RWCDC).
  const ownSeries = def.records[0]?.source_series;
  if (!ownSeries) throw new Error(`No ${country} real compensation growth records`);
  return {
    grossEarnings: ksh("gross_earnings_monthly"),
    realEarningsIndex: ksh("real_earnings_index_yoy"),
    cpiIndex: ksh("cpi_yoy"),
    realCompensation: rawSeries(country, "ameco", "real_compensation_per_employee", ownSeries),
    compensation: [def, ...others],
    unemployment: eurostatRate(country, peerGroup, "unemployment_rate"),
    employment: eurostatRate(country, peerGroup, "employment_rate"),
  };
}

export interface DemographyData {
  population: Map<number, ObservationRecord>;
  fertility: Map<number, ObservationRecord>;
  lifeExpectancy: Map<number, ObservationRecord>;
  fertilityVsPeers: LevelStatData;
  lifeExpectancyVsPeers: LevelStatData;
  /** Net migration, people (negative = net emigration), and per 1,000 population (derived at ingest). */
  netMigration: Map<number, ObservationRecord>;
  netMigrationPer1000: Map<number, ObservationRecord>;
  /** Net migration per 1,000: own minus peers' mean, in persons per 1,000. */
  netMigrationVsPeers: DiffStatData;
}

export function demographyData(country: string, peerGroup: string): DemographyData {
  const tfr = levelStat(country, peerGroup, "tfr");
  const le = levelStat(country, peerGroup, "life_expectancy");
  const netMigrationVsPeers = diffStat(country, peerGroup, "net_migration_per_1000");
  return {
    population: onlySeries(country, "worldbank", "population"),
    // The same series the level statistics use, as named in their index.
    fertility: rawSeries(country, tfr.source, "tfr", tfr.series),
    lifeExpectancy: rawSeries(country, le.source, "life_expectancy", le.series),
    fertilityVsPeers: tfr,
    lifeExpectancyVsPeers: le,
    netMigration: rawSeries(country, "worldbank", "net_migration", "SM.POP.NETM"),
    netMigrationPer1000: rawSeries(country, netMigrationVsPeers.source, "net_migration_per_1000", netMigrationVsPeers.series),
    netMigrationVsPeers,
  };
}

export interface DiffStatData {
  indicator: string;
  source: SourceKey;
  series: string;
  records: DiffVsPeers[];
  byCabinet: CabinetSummaryFile;
}

/** A level-difference statistic (own minus peers, in pp) for an indicator: the default series unless one is named. */
export function diffStat(country: string, peerGroup: string, indicator: string, series?: string): DiffStatData {
  const stat = findStat("diff_vs_peers.index.json", indicator, peerGroup, series);
  return {
    indicator,
    source: stat.source as SourceKey,
    series: stat.series,
    records: mine(country, peerGroup)(readJson<DiffVsPeers[]>(join(COMPUTED_DIR, stat.file))),
    byCabinet: readJson<CabinetSummaryFile>(join(COMPUTED_DIR, stat.cabinet_summary_file)),
  };
}

export interface HealthData {
  /** Raw World Bank series (the ones the statistics use), year -> record. */
  currentGdp: Map<number, ObservationRecord>;
  govGdp: Map<number, ObservationRecord>;
  privateShare: Map<number, ObservationRecord>;
  oopShare: Map<number, ObservationRecord>;
  govShareOfGge: Map<number, ObservationRecord>;
  govPerCapita: Map<number, ObservationRecord>;
  /** Level differences vs peers, in pp. */
  govGdpVsPeers: DiffStatData;
  currentGdpVsPeers: DiffStatData;
  privateShareVsPeers: DiffStatData;
  oopShareVsPeers: DiffStatData;
  govShareOfGgeVsPeers: DiffStatData;
  /** Government health spending per capita (PPP) as a level index vs peers. */
  govPerCapitaVsPeers: LevelStatData;
}

export function healthData(country: string, peerGroup: string): HealthData {
  const diff = (indicator: string) => diffStat(country, peerGroup, indicator);
  const raw = (d: { source: SourceKey; series: string }, indicator: string) => rawSeries(country, d.source, indicator, d.series);
  const govGdpVsPeers = diff("health_exp_gov_gdp");
  const currentGdpVsPeers = diff("health_exp_current_gdp");
  const privateShareVsPeers = diff("health_exp_private_share");
  const oopShareVsPeers = diff("health_exp_oop_share");
  const govShareOfGgeVsPeers = diff("health_exp_gov_share_of_gge");
  const govPerCapitaVsPeers = levelStat(country, peerGroup, "health_exp_gov_pc_ppp");
  return {
    // The same series the statistics use, as named in their index.
    currentGdp: raw(currentGdpVsPeers, "health_exp_current_gdp"),
    govGdp: raw(govGdpVsPeers, "health_exp_gov_gdp"),
    privateShare: raw(privateShareVsPeers, "health_exp_private_share"),
    oopShare: raw(oopShareVsPeers, "health_exp_oop_share"),
    govShareOfGge: raw(govShareOfGgeVsPeers, "health_exp_gov_share_of_gge"),
    govPerCapita: raw(govPerCapitaVsPeers, "health_exp_gov_pc_ppp"),
    govGdpVsPeers,
    currentGdpVsPeers,
    privateShareVsPeers,
    oopShareVsPeers,
    govShareOfGgeVsPeers,
    govPerCapitaVsPeers,
  };
}

export interface PublicFinanceData {
  /** Raw AMECO series (the ones the statistics use), % of GDP, year -> record; actual values only. */
  netLending: Map<number, ObservationRecord>;
  debt: Map<number, ObservationRecord>;
  revenue: Map<number, ObservationRecord>;
  expenditure: Map<number, ObservationRecord>;
  /** Level differences vs peers, in pp. */
  netLendingVsPeers: DiffStatData;
  debtVsPeers: DiffStatData;
  revenueVsPeers: DiffStatData;
  expenditureVsPeers: DiffStatData;
}

export function publicFinanceData(country: string, peerGroup: string): PublicFinanceData {
  const diff = (indicator: string) => diffStat(country, peerGroup, indicator);
  const raw = (d: DiffStatData) => rawSeries(country, d.source, d.indicator, `${country}.${d.series}`);
  const netLendingVsPeers = diff("gg_net_lending_gdp");
  const debtVsPeers = diff("gg_gross_debt_gdp");
  const revenueVsPeers = diff("gg_revenue_gdp");
  const expenditureVsPeers = diff("gg_expenditure_gdp");
  return {
    netLending: raw(netLendingVsPeers),
    debt: raw(debtVsPeers),
    revenue: raw(revenueVsPeers),
    expenditure: raw(expenditureVsPeers),
    netLendingVsPeers,
    debtVsPeers,
    revenueVsPeers,
    expenditureVsPeers,
  };
}

/** A country's own year-on-year change series (computed/change.*.json), year -> record. */
export function ownChange(country: string, indicator: string): Map<number, OwnChangeRecord> {
  const entries = readJson<{ file: string; indicator: string }[]>(join(COMPUTED_DIR, "change.index.json")).filter(
    (e) => e.indicator === indicator,
  );
  if (entries.length !== 1) throw new Error(`change.index.json: expected one ${indicator}, found ${entries.length}`);
  const rows = readJson<OwnChangeRecord[]>(join(COMPUTED_DIR, entries[0]!.file)).filter((r) => r.country === country);
  return new Map(rows.map((r) => [r.year, r]));
}

export interface EconomyExtraData {
  /** Gross fixed capital formation, % of GDP (derived by the AMECO ingest), actual values. */
  investment: Map<number, ObservationRecord>;
  investmentVsPeers: DiffStatData;
  /** Inflation: HICP year-on-year change, own series; and its growth difference vs peers. */
  inflation: Map<number, OwnChangeRecord>;
  inflationVsPeers: GrowthStatData;
  /** National currency per euro, annual average, and its year-on-year change. No peer statistic. */
  exchangeRate: Map<number, ObservationRecord>;
  exchangeChange: Map<number, OwnChangeRecord>;
}

export function economyExtraData(country: string, peerGroup: string): EconomyExtraData {
  const investmentVsPeers = diffStat(country, peerGroup, "gfcf_gdp");
  return {
    investment: rawSeries(country, investmentVsPeers.source, "gfcf_gdp", `${country}.${investmentVsPeers.series}`),
    investmentVsPeers,
    inflation: ownChange(country, "hicp_index"),
    inflationVsPeers: growthStat(country, peerGroup, "hicp_index"),
    exchangeRate: onlySeries(country, "ameco", "eur_exchange_rate"),
    exchangeChange: ownChange(country, "eur_exchange_rate"),
  };
}

export interface LivingStandardsData {
  /** Eurostat price level and real expenditure per capita in PPS, EU27 (2020) = 100: the series the statistic uses. */
  aic: Map<number, ObservationRecord>;
  gdpPps: Map<number, ObservationRecord>;
  aicVsPeers: LevelStatData;
  gini: EurostatRate;
  arope: EurostatRate;
}

export function livingStandardsData(country: string, peerGroup: string): LivingStandardsData {
  const aicVsPeers = levelStat(country, peerGroup, "aic_pc_pps_eu");
  return {
    aic: rawSeries(country, aicVsPeers.source, "aic_pc_pps_eu", aicVsPeers.series),
    gdpPps: onlySeries(country, "eurostat", "gdp_pc_pps_eu"),
    aicVsPeers,
    gini: eurostatRate(country, peerGroup, "gini"),
    arope: eurostatRate(country, peerGroup, "arope"),
  };
}

/** The Worldwide Governance Indicators shown, in display order: indicator key and name. */
export const WGI_INDICATORS = [
  { indicator: "wgi_corruption", name: "Control of corruption", short: "Corruption", key: "cc" },
  { indicator: "wgi_rule_of_law", name: "Rule of law", short: "Rule of law", key: "rl" },
  { indicator: "wgi_gov_effectiveness", name: "Government effectiveness", short: "Gov. effectiveness", key: "ge" },
  { indicator: "wgi_voice", name: "Voice and accountability", short: "Voice & accountability", key: "va" },
  { indicator: "wgi_reg_quality", name: "Regulatory quality", short: "Regulatory quality", key: "rq" },
  { indicator: "wgi_pol_stability", name: "Political stability", short: "Political stability", key: "ps" },
] as const;

export interface EducationGovernanceData {
  /** Government expenditure on education, % of GDP: raw series and the gap vs peers (pp). */
  educationGdp: Map<number, ObservationRecord>;
  educationVsPeers: DiffStatData;
  /** The six governance estimates, in WGI_INDICATORS order: raw series and the gap vs peers (index points). */
  governance: { key: string; name: string; short: string; raw: Map<number, ObservationRecord>; vsPeers: DiffStatData }[];
}

export function educationGovernanceData(country: string, peerGroup: string): EducationGovernanceData {
  const educationVsPeers = diffStat(country, peerGroup, "edu_exp_gdp");
  return {
    educationGdp: rawSeries(country, educationVsPeers.source, "edu_exp_gdp", educationVsPeers.series),
    educationVsPeers,
    governance: WGI_INDICATORS.map((w) => {
      const vsPeers = diffStat(country, peerGroup, w.indicator);
      return {
        key: w.key,
        name: w.name,
        short: w.short,
        raw: rawSeries(country, vsPeers.source, w.indicator, vsPeers.series),
        vsPeers,
      };
    }),
  };
}

/** The cabinet register (computed/cabinet_register.json): dates, days, citation and parties per cabinet. */
export function cabinetRegister(): CabinetRegisterFile {
  return readJson<CabinetRegisterFile>(join(COMPUTED_DIR, "cabinet_register.json"));
}

/**
 * ParlGov short code -> the name shown to readers (data/manual/party_display_names.csv).
 * Presentation only: processed and computed data keep ParlGov's codes. Codes not listed
 * are shown as they are.
 */
export function partyDisplayNames(): Map<string, string> {
  const rows = parseCsv(readFileSync(join(DATA_DIR, "manual", "party_display_names.csv"), "utf-8"));
  return new Map(rows.map((r) => [r["party_name_short"]!, r["display_name"]!]));
}

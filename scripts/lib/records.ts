import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const RAW_DIR = join(ROOT, "data", "raw");
export const PROCESSED_DIR = join(ROOT, "data", "processed");

/** Default country set for the multi-country ingests: the V4. */
export const V4_COUNTRIES = ["HUN", "CZE", "POL", "SVK"] as const;

/** ISO3 codes from the command line (e.g. `-- CZE POL`), or the V4 if none are given. */
export function countriesFromArgs(argv: string[]): string[] {
  const codes = argv.length > 0 ? argv.map((a) => a.toUpperCase()) : [...V4_COUNTRIES];
  for (const c of codes) {
    if (!/^[A-Z]{3}$/.test(c)) throw new Error(`Not an ISO3 country code: "${c}"`);
  }
  return [...new Set(codes)];
}

/** Our own stable indicator keys, independent of any source's series codes. */
export type IndicatorKey =
  | "gdp_pc_ppp"
  | "gdp_ppp"
  | "population"
  | "tfr"
  | "life_expectancy"
  | "real_compensation_per_employee"
  | "gross_earnings_monthly"
  | "real_earnings_index_yoy"
  | "cpi_yoy"
  | "health_exp_current_gdp"
  | "health_exp_gov_gdp"
  | "health_exp_private_share"
  | "health_exp_oop_share"
  | "health_exp_gov_share_of_gge"
  | "health_exp_gov_pc_ppp"
  | "gg_net_lending_gdp"
  | "gg_gross_debt_gdp"
  | "gg_revenue_gdp"
  | "gg_expenditure_gdp"
  | "gfcf_gdp"
  | "hicp_index"
  | "eur_exchange_rate"
  | "unemployment_rate"
  | "employment_rate"
  | "aic_pc_pps_eu"
  | "gdp_pc_pps_eu"
  | "gini"
  | "arope"
  | "edu_exp_gdp"
  | "net_migration"
  | "net_migration_per_1000"
  | "wgi_corruption"
  | "wgi_rule_of_law"
  | "wgi_gov_effectiveness"
  | "wgi_voice"
  | "wgi_reg_quality"
  | "wgi_pol_stability";

/** Identifier of the providing body. */
export type SourceKey = "worldbank" | "ameco" | "ksh" | "eurostat";

/** Normalised footnote codes; "other" when a footnote fits none of the named ones. */
export type NoteCode = "break_in_series" | "estimated" | "preliminary" | "other";

/** A source footnote attached to one observation: original text verbatim plus codes. */
export interface Note {
  text: string;
  codes: NoteCode[];
}

/** One observation. See data/README.md for field semantics. */
export interface ObservationRecord {
  country: string;
  indicator: IndicatorKey;
  year: number;
  value: number;
  source: SourceKey;
  source_series: string;
  unit: string;
  vintage: string;
  forecast: boolean;
  /** Source footnotes for this observation; absent (never empty) when there are none. */
  notes?: Note[];
}

/**
 * Uniqueness key. source_series is part of it so that two series of one indicator
 * from the same source (e.g. AMECO RWCDC and RWCDV) both survive.
 */
export function recordKey(r: ObservationRecord): string {
  return [r.country, r.indicator, r.year, r.source, r.source_series].join("|");
}

function validate(records: ObservationRecord[]): void {
  const seen = new Set<string>();
  for (const r of records) {
    const key = recordKey(r);
    if (!/^[A-Z]{3}$/.test(r.country)) throw new Error(`Bad country code: ${key}`);
    if (!Number.isInteger(r.year)) throw new Error(`Non-integer year: ${key}`);
    if (!Number.isFinite(r.value)) throw new Error(`Non-finite value: ${key}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.vintage)) throw new Error(`Bad vintage "${r.vintage}": ${key}`);
    if (r.unit.trim() === "") throw new Error(`Empty unit: ${key}`);
    if (r.notes !== undefined && r.notes.length === 0) throw new Error(`Empty notes array: ${key}`);
    if (seen.has(key)) throw new Error(`Duplicate record: ${key}`);
    seen.add(key);
  }
}

/** Validates, sorts deterministically, and replaces the file atomically. */
export async function writeRecords(path: string, records: ObservationRecord[]): Promise<void> {
  validate(records);
  const sorted = [...records].sort(
    (a, b) =>
      a.country.localeCompare(b.country) ||
      a.indicator.localeCompare(b.indicator) ||
      a.source.localeCompare(b.source) ||
      a.source_series.localeCompare(b.source_series) ||
      a.year - b.year,
  );
  await writeFileAtomic(path, JSON.stringify(sorted, null, 2) + "\n");
}

export async function writeFileAtomic(path: string, data: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

/**
 * GET that must succeed. Transient failures (HTTP 5xx, network errors, no answer within
 * two minutes) are retried up to ten times with growing waits (at most three minutes); any other non-OK
 * status fails at once, since retrying a bad request cannot help.
 */
export async function fetchOk(url: string): Promise<Response> {
  const ATTEMPTS = 10;
  for (let attempt = 1; ; attempt++) {
    let failure: string;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (res.ok) return res;
      if (res.status < 500) throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
      failure = `HTTP ${res.status} ${res.statusText}`;
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("HTTP ")) throw e;
      failure = e instanceof Error ? e.message : String(e);
    }
    if (attempt === ATTEMPTS) throw new Error(`${failure} for ${url} (after ${ATTEMPTS} attempts)`);
    const wait = Math.min(30_000 * attempt, 180_000);
    console.log(`${failure} for ${url}; retrying in ${wait / 1000} s (attempt ${attempt + 1} of ${ATTEMPTS})`);
    await new Promise((r) => setTimeout(r, wait));
  }
}

export function summarise(records: ObservationRecord[]): string {
  const groups = new Map<string, number[]>();
  for (const r of records) {
    const k = `${r.indicator} ${r.source_series}`;
    groups.set(k, [...(groups.get(k) ?? []), r.year]);
  }
  return [...groups]
    .map(([k, ys]) => `  ${k}: ${ys.length} records, ${Math.min(...ys)}-${Math.max(...ys)}`)
    .join("\n");
}

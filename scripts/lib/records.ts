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
  | "cpi_yoy";

/** Identifier of the providing body. */
export type SourceKey = "worldbank" | "ameco" | "ksh";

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

export async function fetchOk(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
  return res;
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

/**
 * World Bank WDI ingest: fetches each series for each country, saves the raw
 * responses unmodified, and writes normalised records, one file per country.
 * Per-year footnotes are attached as `notes` from the committed extract of
 * WDIfootnote.csv (refresh it with `npm run fetch:wdi-footnotes`).
 *
 *   npm run ingest:worldbank              # the V4: HUN CZE POL SVK
 *   npm run ingest:worldbank -- CZE POL   # a subset
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  PROCESSED_DIR,
  RAW_DIR,
  countriesFromArgs,
  fetchOk,
  summarise,
  writeFileAtomic,
  writeRecords,
  type IndicatorKey,
  type ObservationRecord,
} from "./lib/records.ts";
import {
  FOOTNOTE_EXTRACT_FILE,
  FOOTNOTE_MANIFEST_FILE,
  FOOTNOTE_SERIES,
  WB_SERIES,
  parseFootnotes,
  toNote,
  type FootnoteManifest,
} from "./lib/worldbank.ts";

const SERIES = WB_SERIES;

interface WbHeader {
  page: number;
  pages: number;
  per_page: number | string;
  total: number;
  sourceid?: string;
  lastupdated?: string;
}

interface WbRow {
  indicator: { id: string; value: string };
  country: { id: string; value: string };
  countryiso3code: string;
  date: string;
  value: number | null;
  unit: string;
  obs_status: string;
  decimal: number;
}

interface WbErrorBody {
  message?: { id: string; key: string; value: string }[];
}

// No date filter: take every year the API returns.
function seriesUrl(country: string, code: string): string {
  return `https://api.worldbank.org/v2/country/${country}/indicator/${code}?format=json&per_page=1000`;
}

/**
 * The success envelope is [header, rows]. The error envelope is a one-element
 * array [{ message: [...] }] with no rows element; a query with no data comes back
 * as [header, null].
 */
function parseEnvelope(text: string, code: string): { header: WbHeader; rows: WbRow[] } {
  const body: unknown = JSON.parse(text);
  if (!Array.isArray(body) || body.length === 0) {
    throw new Error(`World Bank ${code}: unexpected response shape: ${text.slice(0, 300)}`);
  }
  const first = body[0] as WbHeader & WbErrorBody;
  if (first.message) {
    const msg = first.message.map((m) => `${m.key}: ${m.value}`).join("; ");
    throw new Error(`World Bank ${code}: API error: ${msg}`);
  }
  const rows = body[1] as WbRow[] | null | undefined;
  if (!Array.isArray(rows)) {
    throw new Error(`World Bank ${code}: no data rows (total=${first.total})`);
  }
  if (first.pages !== 1) {
    throw new Error(`World Bank ${code}: expected 1 page, got ${first.pages}; raise per_page`);
  }
  return { header: first, rows };
}

/**
 * The API's own `unit` field is empty for these series; the unit (including any
 * base year) lives only in the trailing parenthetical of the indicator name, e.g.
 * "GDP per capita, PPP (constant 2021 international $)". A series whose name has
 * no parenthetical ("Population, total") needs its unit stated in WB_SERIES.
 */
function deriveUnit(row: WbRow, unitIfUnnamed: string | undefined): string {
  if (row.unit.trim() !== "") return row.unit.trim();
  const m = /\(([^()]+)\)\s*$/.exec(row.indicator.value);
  if (m?.[1] && unitIfUnnamed !== undefined) {
    throw new Error(`"${row.indicator.value}" names its unit; remove unitIfUnnamed from WB_SERIES`);
  }
  if (m?.[1]) return m[1].trim();
  if (unitIfUnnamed !== undefined) return unitIfUnnamed;
  throw new Error(`Cannot derive unit from name "${row.indicator.value}"`);
}

function normalise(
  country: string,
  code: string,
  indicator: IndicatorKey,
  unitIfUnnamed: string | undefined,
  header: WbHeader,
  rows: WbRow[],
  footnotes: Map<string, string[]>,
): ObservationRecord[] {
  const vintage = header.lastupdated;
  if (!vintage) throw new Error(`World Bank ${code}: header has no lastupdated`);

  const records: ObservationRecord[] = [];
  // Rows arrive newest-first; order is irrelevant here because writeRecords sorts.
  for (const row of rows) {
    if (row.indicator.id !== code) throw new Error(`World Bank ${code}: row for ${row.indicator.id}`);
    if (row.countryiso3code !== country) throw new Error(`World Bank ${country} ${code}: row for ${row.countryiso3code}`);
    if (!/^\d{4}$/.test(row.date)) throw new Error(`World Bank ${code}: non-annual date "${row.date}"`);
    if (row.value === null) continue; // missing: omit, never write 0

    const year = Number(row.date);
    const texts = footnotes.get(`${country}|${code}|${year}`);
    records.push({
      country,
      indicator,
      year,
      value: row.value,
      source: "worldbank",
      source_series: code,
      unit: deriveUnit(row, unitIfUnnamed),
      vintage,
      forecast: false,
      ...(texts ? { notes: texts.map(toNote) } : {}),
    });
  }
  return records;
}

/**
 * Net migration per 1,000 population: SM.POP.NETM / SP.POP.TOTL x 1000 for the same
 * country and year, so that countries of different size can be compared. A derived
 * record (not published by the World Bank), made here so the statistics layer treats it
 * like any other series. Both inputs must share one vintage; notes on either input are
 * kept (net migration's own first), as they apply to the ratio.
 */
function netMigrationPer1000(country: string, records: ObservationRecord[]): ObservationRecord[] {
  const pick = (indicator: IndicatorKey) =>
    new Map(records.filter((r) => r.indicator === indicator).map((r) => [r.year, r]));
  const netm = pick("net_migration");
  const pop = pick("population");
  const out: ObservationRecord[] = [];
  for (const [year, m] of netm) {
    const p = pop.get(year);
    if (!p) continue; // no population that year: no ratio, never a guess
    if (m.vintage !== p.vintage) throw new Error(`${country} ${year}: net migration (${m.vintage}) and population (${p.vintage}) have different vintages`);
    const notes = [...(m.notes ?? []), ...(p.notes ?? [])];
    out.push({
      country,
      indicator: "net_migration_per_1000",
      year,
      value: (m.value / p.value) * 1000,
      source: "worldbank",
      source_series: "SM.POP.NETM.PER1000",
      unit: "per 1,000 population",
      vintage: m.vintage,
      forecast: false,
      ...(notes.length > 0 ? { notes } : {}),
    });
  }
  return out;
}

async function main(): Promise<void> {
  const countries = countriesFromArgs(process.argv.slice(2));

  // Footnotes: the extract must cover every country and series being ingested, or a
  // missing note would be indistinguishable from "no footnote".
  const manifest = JSON.parse(await readFile(FOOTNOTE_MANIFEST_FILE, "utf-8")) as FootnoteManifest;
  for (const c of countries) {
    if (!manifest.filter.countries.includes(c)) throw new Error(`Footnote extract does not cover ${c}; run npm run fetch:wdi-footnotes`);
  }
  for (const code of FOOTNOTE_SERIES) {
    if (!manifest.filter.series.includes(code)) throw new Error(`Footnote extract does not cover ${code}; run npm run fetch:wdi-footnotes`);
  }
  const footnotes = parseFootnotes(await readFile(FOOTNOTE_EXTRACT_FILE, "utf-8"));

  // Fetch and validate everything, for every country, before writing anything, so a
  // failure part-way leaves the previous raw and processed files consistent.
  const fetched: { country: string; code: string; text: string; records: ObservationRecord[] }[] = [];
  for (const country of countries) {
    for (const { code, indicator, unitIfUnnamed } of SERIES) {
      const text = await (await fetchOk(seriesUrl(country, code))).text();
      const { header, rows } = parseEnvelope(text, `${country} ${code}`);
      fetched.push({ country, code, text, records: normalise(country, code, indicator, unitIfUnnamed, header, rows, footnotes) });
    }
  }

  for (const { country, code, text } of fetched) {
    await writeFileAtomic(join(RAW_DIR, "worldbank", `${country}_${code}.json`), text);
  }
  // Footnotes for a year with no record (null value) cannot be attached; report them.
  const attached = new Set(
    fetched.flatMap((f) => f.records.filter((r) => r.notes).map((r) => `${r.country}|${r.source_series}|${r.year}`)),
  );
  for (const [key, texts] of footnotes) {
    const [c] = key.split("|");
    if (countries.includes(c!) && !attached.has(key)) console.log(`Footnote not attached (no value that year): ${key} ${JSON.stringify(texts)}`);
  }

  for (const country of countries) {
    const fetchedRecords = fetched.filter((f) => f.country === country).flatMap((f) => f.records);
    const records = [...fetchedRecords, ...netMigrationPer1000(country, fetchedRecords)];
    const out = join(PROCESSED_DIR, country, "worldbank.json");
    await writeRecords(out, records);
    console.log(`Wrote ${records.length} records to ${out}\n${summarise(records)}`);
  }
}

await main();

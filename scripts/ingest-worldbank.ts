/**
 * World Bank WDI ingest: fetches each series for one country, saves the raw
 * response unmodified, and writes normalised records.
 *
 *   npm run ingest:worldbank
 */
import { join } from "node:path";
import {
  PROCESSED_DIR,
  RAW_DIR,
  START_YEAR,
  fetchOk,
  summarise,
  writeFileAtomic,
  writeRecords,
  type IndicatorKey,
  type ObservationRecord,
} from "./lib/records.ts";

const COUNTRY = "HUN";

const SERIES: { code: string; indicator: IndicatorKey }[] = [
  { code: "NY.GDP.PCAP.PP.KD", indicator: "gdp_pc_ppp" },
  { code: "SP.DYN.TFRT.IN", indicator: "tfr" },
  { code: "SP.DYN.LE00.IN", indicator: "life_expectancy" },
];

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

function seriesUrl(code: string): string {
  const endYear = new Date().getUTCFullYear();
  return (
    `https://api.worldbank.org/v2/country/${COUNTRY}/indicator/${code}` +
    `?format=json&date=${START_YEAR}:${endYear}&per_page=1000`
  );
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
 * "GDP per capita, PPP (constant 2021 international $)".
 */
function deriveUnit(row: WbRow): string {
  if (row.unit.trim() !== "") return row.unit.trim();
  const m = /\(([^()]+)\)\s*$/.exec(row.indicator.value);
  if (!m?.[1]) throw new Error(`Cannot derive unit from name "${row.indicator.value}"`);
  return m[1].trim();
}

function normalise(code: string, indicator: IndicatorKey, header: WbHeader, rows: WbRow[]): ObservationRecord[] {
  const vintage = header.lastupdated;
  if (!vintage) throw new Error(`World Bank ${code}: header has no lastupdated`);

  const records: ObservationRecord[] = [];
  // Rows arrive newest-first; order is irrelevant here because writeRecords sorts.
  for (const row of rows) {
    if (row.indicator.id !== code) throw new Error(`World Bank ${code}: row for ${row.indicator.id}`);
    if (row.countryiso3code !== COUNTRY) throw new Error(`World Bank ${code}: row for ${row.countryiso3code}`);
    if (!/^\d{4}$/.test(row.date)) throw new Error(`World Bank ${code}: non-annual date "${row.date}"`);
    if (row.value === null) continue; // missing: omit, never write 0

    records.push({
      country: COUNTRY,
      indicator,
      year: Number(row.date),
      value: row.value,
      source: "worldbank",
      source_series: code,
      unit: deriveUnit(row),
      vintage,
      forecast: false,
    });
  }
  return records;
}

async function main(): Promise<void> {
  // Fetch and validate everything before writing anything, so a failure part-way
  // leaves the previous raw and processed files consistent with each other.
  const fetched: { code: string; text: string; records: ObservationRecord[] }[] = [];
  for (const { code, indicator } of SERIES) {
    const text = await (await fetchOk(seriesUrl(code))).text();
    const { header, rows } = parseEnvelope(text, code);
    fetched.push({ code, text, records: normalise(code, indicator, header, rows) });
  }

  for (const { code, text } of fetched) {
    await writeFileAtomic(join(RAW_DIR, "worldbank", `${COUNTRY}_${code}.json`), text);
  }
  const records = fetched.flatMap((f) => f.records);
  const out = join(PROCESSED_DIR, COUNTRY, "worldbank.json");
  await writeRecords(out, records);

  console.log(`Wrote ${records.length} records to ${out}\n${summarise(records)}`);
}

await main();

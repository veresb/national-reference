/**
 * AMECO ingest: downloads the chapter-7 bulk archive, saves it and the extracted
 * AMECO7.TXT unmodified, and writes normalised records, one file per country.
 * The archive covers all countries, so the raw files are shared, not per country.
 * The archive URL is overwritten on each AMECO release, so both raw files are
 * refreshed together.
 *
 *   npm run ingest:ameco              # the V4: HUN CZE POL SVK
 *   npm run ingest:ameco -- CZE POL   # a subset
 */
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
import { readZipEntry } from "./lib/zip.ts";

const ARCHIVE_URL = "https://ec.europa.eu/economy_finance/db_indicators/ameco/documents/ameco7.zip";
const ENTRY = "AMECO7.TXT";

// Series codes are "<ISO3>.<suffix>", e.g. HUN.3.1.0.0.RWCDC.
const SERIES: { suffix: string; indicator: IndicatorKey }[] = [
  { suffix: "3.1.0.0.RWCDC", indicator: "real_compensation_per_employee" },
  { suffix: "3.1.0.0.RWCDV", indicator: "real_compensation_per_employee" },
];

// Fixed columns of AMECO*.TXT; year columns follow.
const COL = { code: 0, country: 1, subChapter: 2, title: 3, unit: 4 } as const;

/** "(National currency: 2020 = 100)" -> "National currency: 2020 = 100" */
function cleanUnit(unit: string): string {
  const u = unit.trim();
  return u.startsWith("(") && u.endsWith(")") ? u.slice(1, -1).trim() : u;
}

function normalise(text: string, vintage: string, country: string): ObservationRecord[] {
  // Semicolon-separated, CRLF, "NA" for missing; rows may carry a trailing ";".
  const lines = text.split("\r\n").filter((l) => l !== "");
  const header = (lines[0] ?? "").split(";");
  const yearCols = header
    .map((h, i) => ({ h: h.trim(), i }))
    .filter(({ h }) => /^\d{4}$/.test(h))
    .map(({ h, i }) => ({ year: Number(h), i }));

  // AMECO publishes the current year onward as Commission forecasts, so with a
  // vintage dated 2026 the years 2026+ are forecasts and 2025 is the last actual.
  const firstForecastYear = Number(vintage.slice(0, 4));

  const records: ObservationRecord[] = [];
  for (const { suffix, indicator } of SERIES) {
    const code = `${country}.${suffix}`;
    const matches = lines.filter((l) => l.split(";", 1)[0] === code);
    if (matches.length !== 1) throw new Error(`AMECO ${code}: expected 1 row, found ${matches.length}`);
    const cells = matches[0]!.split(";");
    const unit = cleanUnit(cells[COL.unit] ?? "");

    for (const { year, i } of yearCols) {
      const cell = (cells[i] ?? "").trim();
      if (cell === "NA" || cell === "") continue; // missing: omit, never write 0
      const value = Number(cell);
      if (!Number.isFinite(value)) throw new Error(`AMECO ${code} ${year}: unparseable value "${cell}"`);
      records.push({
        country,
        indicator,
        year,
        value,
        source: "ameco",
        source_series: code,
        unit,
        vintage,
        forecast: year >= firstForecastYear,
      });
    }
  }
  return records;
}

async function main(): Promise<void> {
  const zip = Buffer.from(await (await fetchOk(ARCHIVE_URL)).arrayBuffer());
  const entry = readZipEntry(zip, ENTRY);
  // ISO-8859-1; Buffer's "latin1" is true ISO-8859-1 (TextDecoder's is windows-1252).
  const text = entry.data.toString("latin1");
  const countries = countriesFromArgs(process.argv.slice(2));
  // Parse every country before writing anything.
  const perCountry = countries.map((country) => ({ country, records: normalise(text, entry.modified, country) }));

  await writeFileAtomic(join(RAW_DIR, "ameco", "ameco7.zip"), zip);
  await writeFileAtomic(join(RAW_DIR, "ameco", ENTRY), entry.data);
  for (const { country, records } of perCountry) {
    const out = join(PROCESSED_DIR, country, "ameco.json");
    await writeRecords(out, records);
    console.log(`Wrote ${records.length} records to ${out} (vintage ${entry.modified})\n${summarise(records)}`);
  }
}

await main();

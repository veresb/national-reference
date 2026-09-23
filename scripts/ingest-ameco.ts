/**
 * AMECO ingest: downloads the chapter-7 bulk archive, saves it and the extracted
 * AMECO7.TXT unmodified, and writes normalised records. The archive URL is
 * overwritten on each AMECO release, so both raw files are refreshed together.
 *
 *   npm run ingest:ameco
 */
import { join } from "node:path";
import {
  PROCESSED_DIR,
  RAW_DIR,
  fetchOk,
  summarise,
  writeFileAtomic,
  writeRecords,
  type IndicatorKey,
  type ObservationRecord,
} from "./lib/records.ts";
import { readZipEntry } from "./lib/zip.ts";

const COUNTRY = "HUN";
const ARCHIVE_URL = "https://ec.europa.eu/economy_finance/db_indicators/ameco/documents/ameco7.zip";
const ENTRY = "AMECO7.TXT";

const SERIES: { code: string; indicator: IndicatorKey }[] = [
  { code: "HUN.3.1.0.0.RWCDC", indicator: "real_compensation_per_employee" },
  { code: "HUN.3.1.0.0.RWCDV", indicator: "real_compensation_per_employee" },
];

// Fixed columns of AMECO*.TXT; year columns follow.
const COL = { code: 0, country: 1, subChapter: 2, title: 3, unit: 4 } as const;

/** "(National currency: 2020 = 100)" -> "National currency: 2020 = 100" */
function cleanUnit(unit: string): string {
  const u = unit.trim();
  return u.startsWith("(") && u.endsWith(")") ? u.slice(1, -1).trim() : u;
}

function normalise(text: string, vintage: string): ObservationRecord[] {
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
  for (const { code, indicator } of SERIES) {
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
        country: COUNTRY,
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
  const records = normalise(entry.data.toString("latin1"), entry.modified);

  await writeFileAtomic(join(RAW_DIR, "ameco", "ameco7.zip"), zip);
  await writeFileAtomic(join(RAW_DIR, "ameco", ENTRY), entry.data);
  const out = join(PROCESSED_DIR, COUNTRY, "ameco.json");
  await writeRecords(out, records);

  console.log(`Wrote ${records.length} records to ${out} (vintage ${entry.modified})\n${summarise(records)}`);
}

await main();

/**
 * KSH ingest: STADAT table 20.1.1.63 (Reálkeresetek alakulása). Downloads the
 * table's CSV export and its HTML page (for the "last updated" date), saves both
 * unmodified, and writes normalised records. Notes the page shows but the CSV does not
 * carry (comparability lines) come from data/manual/source_notes.csv.
 *
 *   npm run ingest:ksh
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
import { applySourceNotes } from "./lib/source-notes.ts";

const COUNTRY = "HUN";
const TABLE_ID = "20.1.1.63";
const PAGE_URL = "https://www.ksh.hu/stadat_files/mun/hu/mun0191.html";
const CSV_URL = "https://www.ksh.hu/stadat_files/mun/hu/mun0191.csv";

// KSH gives no per-column codes, so every series uses the table identifier;
// the indicator key already distinguishes the columns. Columns are matched by
// their exact header text so a reordered table fails loudly instead of misreading.
const SERIES: { header: string; indicator: IndicatorKey; unit: string }[] = [
  {
    header: "Teljes munkaidőben foglalkoztatottak átlagkeresete, bruttó, Ft/fő/hó",
    indicator: "gross_earnings_monthly",
    unit: "HUF per person per month",
  },
  {
    header: "Reálkereseti index, bruttó előző év = 100,0%",
    indicator: "real_earnings_index_yoy",
    unit: "Index, previous year = 100 (year-on-year, not a level index)",
  },
  {
    header: "Fogyasztóiár-index, előző év = 100,0%",
    indicator: "cpi_yoy",
    unit: "Index, previous year = 100 (year-on-year, not a level index)",
  },
];

const HU_MONTHS = [
  "január", "február", "március", "április", "május", "június",
  "július", "augusztus", "szeptember", "október", "november", "december",
];

const latin2 = new TextDecoder("iso-8859-2");

/** Page states e.g. "Utolsó frissítés: 2026. február 27." */
function parseVintage(html: string): string {
  const m = /Utolsó frissítés:\s*(\d{4})\.\s*(\p{L}+)\s+(\d{1,2})\./u.exec(html);
  if (!m) throw new Error(`KSH ${TABLE_ID}: "Utolsó frissítés" date not found on page`);
  const month = HU_MONTHS.indexOf(m[2]!.toLowerCase()) + 1;
  if (month === 0) throw new Error(`KSH ${TABLE_ID}: unknown month "${m[2]}"`);
  return `${m[1]}-${String(month).padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
}

/**
 * Cells use a space as thousands separator ("38 900") and a decimal comma
 * ("116,8"). Returns null for an empty cell; anything else unexpected throws.
 */
function parseCell(cell: string, where: string): number | null {
  const c = cell.trim();
  if (c === "") return null;
  if (/^-?\d{1,3}( \d{3})*(,\d+)?$/.test(c) || /^-?\d+(,\d+)?$/.test(c)) {
    return Number(c.replaceAll(" ", "").replace(",", "."));
  }
  throw new Error(`KSH ${TABLE_ID} ${where}: unparseable cell "${cell}"`);
}

function normalise(csv: string, vintage: string): ObservationRecord[] {
  // Semicolon-separated, CRLF. Line 0 is the table title, line 1 the column headers.
  const lines = csv.split("\r\n").filter((l) => l.replaceAll(";", "") !== "");
  const [title, headerLine, ...rows] = lines;
  if (!title?.startsWith(`${TABLE_ID}.`)) throw new Error(`KSH: unexpected table title "${title}"`);
  const header = (headerLine ?? "").split(";");
  if (header[0] !== "Év") throw new Error(`KSH ${TABLE_ID}: first column is "${header[0]}", expected "Év"`);

  const columns = SERIES.map((s) => {
    const i = header.indexOf(s.header);
    if (i < 0) throw new Error(`KSH ${TABLE_ID}: column not found: "${s.header}"`);
    return { ...s, i };
  });

  const records: ObservationRecord[] = [];
  for (const row of rows) {
    const cells = row.split(";");
    const yearCell = cells[0] ?? "";
    if (!/^\d{4}$/.test(yearCell)) throw new Error(`KSH ${TABLE_ID}: unexpected row "${row}"`);
    const year = Number(yearCell);

    for (const { indicator, unit, i } of columns) {
      const value = parseCell(cells[i] ?? "", `${year} ${indicator}`);
      if (value === null) continue; // missing: omit, never write 0
      records.push({
        country: COUNTRY,
        indicator,
        year,
        value,
        source: "ksh",
        source_series: TABLE_ID,
        unit,
        vintage,
        forecast: false,
      });
    }
  }
  return records;
}

async function main(): Promise<void> {
  const pageBytes = new Uint8Array(await (await fetchOk(PAGE_URL)).arrayBuffer());
  const csvBytes = new Uint8Array(await (await fetchOk(CSV_URL)).arrayBuffer());

  // Both files are ISO-8859-2.
  const vintage = parseVintage(latin2.decode(pageBytes));
  const records = normalise(latin2.decode(csvBytes), vintage);
  applySourceNotes(records, "ksh");

  await writeFileAtomic(join(RAW_DIR, "ksh", "mun0191.csv"), csvBytes);
  await writeFileAtomic(join(RAW_DIR, "ksh", "mun0191.html"), pageBytes);
  const out = join(PROCESSED_DIR, COUNTRY, "ksh.json");
  await writeRecords(out, records);

  console.log(`Wrote ${records.length} records to ${out} (vintage ${vintage})\n${summarise(records)}`);
}

await main();

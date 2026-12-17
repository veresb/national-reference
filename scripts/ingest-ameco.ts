/**
 * AMECO ingest: downloads the bulk archive of every chapter we use, saves each archive
 * and its extracted AMECO<N>.TXT unmodified, and writes normalised records, one file
 * per country. A chapter's archive covers all countries, so the raw files are shared,
 * not per country. The archive URLs are overwritten on each AMECO release, so a
 * chapter's two raw files are refreshed together. Chapters are published on different
 * days, so each record carries the vintage of its own chapter.
 *
 *   npm run ingest:ameco                       # download all chapters; the V4: HUN CZE POL SVK
 *   npm run ingest:ameco -- CZE POL            # a subset of countries
 *   npm run ingest:ameco -- --download=2,3     # download only those chapters; the others are
 *                                              # read from the raw files already on disk
 *
 * The processed file is always written from all chapters.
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
import { readZipEntry } from "./lib/zip.ts";

const URL_BASE = "https://ec.europa.eu/economy_finance/db_indicators/ameco/documents";

// Series codes are "<ISO3>.<suffix>", e.g. HUN.3.1.0.0.RWCDC.
interface Series {
  chapter: number;
  suffix: string;
  indicator: IndicatorKey;
}
const SERIES: Series[] = [
  { chapter: 7, suffix: "3.1.0.0.RWCDC", indicator: "real_compensation_per_employee" },
  { chapter: 7, suffix: "3.1.0.0.RWCDV", indicator: "real_compensation_per_employee" },
  // General government, ESA 2010, % of GDP at current prices (the "319" unit variant).
  { chapter: 16, suffix: "1.0.319.0.UBLG", indicator: "gg_net_lending_gdp" },
  { chapter: 18, suffix: "1.0.319.0.UDGG", indicator: "gg_gross_debt_gdp" },
  { chapter: 16, suffix: "1.0.319.0.URTG", indicator: "gg_revenue_gdp" },
  { chapter: 16, suffix: "1.0.319.0.UUTG", indicator: "gg_expenditure_gdp" },
  { chapter: 2, suffix: "1.0.0.0.ZCPIH", indicator: "hicp_index" },
  { chapter: 13, suffix: "1.0.99.0.XNE", indicator: "eur_exchange_rate" },
];

/**
 * The one series AMECO's bulk files do not publish ready-made: gross fixed capital
 * formation as a share of GDP. It is derived here, per country and year, from two
 * published series in the same national currency (so currency changes such as the
 * Slovak koruna to euro cancel out): UIGT (chapter 3) / UVGD (chapter 6) * 100.
 * source_series is "<ISO3>.1.0.0.0.UIGT_UVGD".
 */
const RATIO = {
  numerator: { chapter: 3, suffix: "1.0.0.0.UIGT" },
  denominator: { chapter: 6, suffix: "1.0.0.0.UVGD" },
  suffix: "1.0.0.0.UIGT_UVGD",
  indicator: "gfcf_gdp" as IndicatorKey,
  unit: "Percentage of GDP at current prices (derived: UIGT / UVGD x 100, both in national currency)",
};

const CHAPTERS = [...new Set([...SERIES.map((s) => s.chapter), RATIO.numerator.chapter, RATIO.denominator.chapter])].sort(
  (a, b) => a - b,
);

// Fixed columns of AMECO*.TXT; year columns follow.
const COL = { code: 0, country: 1, subChapter: 2, title: 3, unit: 4 } as const;

/** "(National currency: 2020 = 100)" -> "National currency: 2020 = 100" */
function cleanUnit(unit: string): string {
  const u = unit.trim();
  return u.startsWith("(") && u.endsWith(")") ? u.slice(1, -1).trim() : u;
}

interface Chapter {
  /** Semicolon-separated, CRLF, "NA" for missing; rows may carry a trailing ";". */
  lines: string[];
  yearCols: { year: number; i: number }[];
  /** Modification date of AMECO<N>.TXT inside the archive: this chapter's vintage. */
  vintage: string;
}

function parseChapter(text: string, vintage: string): Chapter {
  const lines = text.split("\r\n").filter((l) => l !== "");
  const header = (lines[0] ?? "").split(";");
  const yearCols = header
    .map((h, i) => ({ h: h.trim(), i }))
    .filter(({ h }) => /^\d{4}$/.test(h))
    .map(({ h, i }) => ({ year: Number(h), i }));
  return { lines, yearCols, vintage };
}

/** One series' row: the cells, and the values by year (missing years omitted, never 0). */
function row(ch: Chapter, code: string): { unit: string; values: Map<number, number> } {
  const matches = ch.lines.filter((l) => l.split(";", 1)[0] === code);
  if (matches.length !== 1) throw new Error(`AMECO ${code}: expected 1 row, found ${matches.length}`);
  const cells = matches[0]!.split(";");
  const values = new Map<number, number>();
  for (const { year, i } of ch.yearCols) {
    const cell = (cells[i] ?? "").trim();
    if (cell === "NA" || cell === "") continue;
    const value = Number(cell);
    if (!Number.isFinite(value)) throw new Error(`AMECO ${code} ${year}: unparseable value "${cell}"`);
    values.set(year, value);
  }
  return { unit: cleanUnit(cells[COL.unit] ?? ""), values };
}

/**
 * AMECO publishes the current year onward as Commission forecasts, so with a vintage
 * dated 2026 the years 2026+ are forecasts and 2025 is the last actual year.
 */
const isForecast = (year: number, vintage: string) => year >= Number(vintage.slice(0, 4));

function normalise(chapters: Map<number, Chapter>, country: string): ObservationRecord[] {
  const ch = (n: number) => chapters.get(n)!;
  const records: ObservationRecord[] = [];
  for (const { chapter, suffix, indicator } of SERIES) {
    const code = `${country}.${suffix}`;
    const { unit, values } = row(ch(chapter), code);
    const vintage = ch(chapter).vintage;
    for (const [year, value] of values) {
      records.push({ country, indicator, year, value, source: "ameco", source_series: code, unit, vintage, forecast: isForecast(year, vintage) });
    }
  }

  const num = row(ch(RATIO.numerator.chapter), `${country}.${RATIO.numerator.suffix}`);
  const den = row(ch(RATIO.denominator.chapter), `${country}.${RATIO.denominator.suffix}`);
  if (num.unit !== den.unit) throw new Error(`${country} ${RATIO.suffix}: units differ (${num.unit} / ${den.unit})`);
  // Two chapters, two vintages; the record carries the later one, and the forecast flag follows it.
  const vintage = [ch(RATIO.numerator.chapter).vintage, ch(RATIO.denominator.chapter).vintage].sort().pop()!;
  for (const [year, n] of num.values) {
    const d = den.values.get(year);
    if (d === undefined) continue;
    records.push({
      country,
      indicator: RATIO.indicator,
      year,
      value: (n / d) * 100,
      source: "ameco",
      source_series: `${country}.${RATIO.suffix}`,
      unit: RATIO.unit,
      vintage,
      forecast: isForecast(year, vintage),
    });
  }
  return records;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const downloadArg = args.find((a) => a.startsWith("--download="));
  const download = new Set(downloadArg ? downloadArg.slice("--download=".length).split(",").map(Number) : CHAPTERS);
  for (const n of download) if (!CHAPTERS.includes(n)) throw new Error(`Chapter ${n} is not used (chapters: ${CHAPTERS.join(", ")})`);
  const countries = countriesFromArgs(args.filter((a) => !a.startsWith("--")));

  const chapters = new Map<number, Chapter>();
  const toWrite: { path: string; data: Buffer }[] = [];
  for (const n of CHAPTERS) {
    const entryName = `AMECO${n}.TXT`;
    const zipPath = join(RAW_DIR, "ameco", `ameco${n}.zip`);
    const zip = download.has(n)
      ? Buffer.from(await (await fetchOk(`${URL_BASE}/ameco${n}.zip`)).arrayBuffer())
      : await readFile(zipPath);
    const entry = readZipEntry(zip, entryName);
    // ISO-8859-1; Buffer's "latin1" is true ISO-8859-1 (TextDecoder's is windows-1252).
    chapters.set(n, parseChapter(entry.data.toString("latin1"), entry.modified));
    if (download.has(n)) {
      toWrite.push({ path: zipPath, data: zip }, { path: join(RAW_DIR, "ameco", entryName), data: entry.data });
    }
  }
  // Parse every country before writing anything.
  const perCountry = countries.map((country) => ({ country, records: normalise(chapters, country) }));

  for (const { path, data } of toWrite) await writeFileAtomic(path, data);
  for (const { country, records } of perCountry) {
    const out = join(PROCESSED_DIR, country, "ameco.json");
    await writeRecords(out, records);
    console.log(`Wrote ${records.length} records to ${out}\n${summarise(records)}`);
  }
  console.log(
    "Vintages: " + CHAPTERS.map((n) => `chapter ${n} ${chapters.get(n)!.vintage}${download.has(n) ? "" : " (not re-downloaded)"}`).join("; "),
  );
}

await main();

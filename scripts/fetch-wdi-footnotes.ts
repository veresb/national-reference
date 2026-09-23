/**
 * Fetches WDIfootnote.csv from the full WDI bulk download (range requests, only
 * that member) and saves a filtered extract: the header plus every footnote row for
 * our countries and series, each row copied exactly as in the original, in original
 * order. A manifest records where it came from and how it was filtered.
 *
 *   npm run fetch:wdi-footnotes              # the V4
 *   npm run fetch:wdi-footnotes -- HUN CZE   # a subset
 *
 * The World Bank ingest reads this extract to attach notes to records.
 */
import { createHash } from "node:crypto";
import { parseCsv, splitCsvRecords } from "./lib/csv.ts";
import { countriesFromArgs, writeFileAtomic } from "./lib/records.ts";
import {
  FOOTNOTE_EXTRACT_FILE,
  FOOTNOTE_MANIFEST_FILE,
  WB_SERIES,
  WDI_BULK_URL,
  WDI_FOOTNOTE_ENTRY,
  type FootnoteManifest,
} from "./lib/worldbank.ts";
import { readRemoteZipEntry } from "./lib/zip.ts";

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function main(): Promise<void> {
  const countries = countriesFromArgs(process.argv.slice(2));
  const series = WB_SERIES.map((s) => s.code);

  const entry = await readRemoteZipEntry(WDI_BULK_URL, WDI_FOOTNOTE_ENTRY);
  const text = entry.data.toString("utf-8");
  if (!Buffer.from(text, "utf-8").equals(entry.data)) throw new Error(`${WDI_FOOTNOTE_ENTRY} is not valid UTF-8`);

  const [header, ...records] = splitCsvRecords(text);
  if (!header || !header.replace(/^﻿/, "").startsWith("CountryCode,SeriesCode,Year,DESCRIPTION")) {
    throw new Error(`${WDI_FOOTNOTE_ENTRY}: unexpected header ${JSON.stringify(header?.slice(0, 80))}`);
  }

  const headerNoBom = header.replace(/^\uFEFF/, ""); // for parsing only; the extract keeps the original header
  const kept: string[] = [];
  for (const raw of records) {
    const [row] = parseCsv(headerNoBom + raw);
    if (!row) continue;
    if (countries.includes(row["CountryCode"] ?? "") && series.includes(row["SeriesCode"] ?? "")) kept.push(raw);
  }

  // Row by row unmodified: header + kept records, each byte-identical to the original.
  const extract = header + kept.join("");
  for (const raw of kept) {
    if (entry.data.indexOf(Buffer.from(raw, "utf-8")) < 0) throw new Error("Extract row not found verbatim in original");
  }

  const manifest: FootnoteManifest = {
    source_url: WDI_BULK_URL,
    entry: WDI_FOOTNOTE_ENTRY,
    retrieved: today(),
    archive: { size: entry.archive.size, last_modified: entry.archive.lastModified, etag: entry.archive.etag },
    original_file: {
      size: entry.data.length,
      sha256: createHash("sha256").update(entry.data).digest("hex"),
      crc32: entry.crc32.toString(16).padStart(8, "0"),
      modified: entry.modified,
    },
    filter: {
      countries,
      series,
      rule: "header kept; every record whose CountryCode is in countries and SeriesCode is in series, copied byte for byte in original order",
    },
    rows_kept: kept.length,
  };

  await writeFileAtomic(FOOTNOTE_EXTRACT_FILE, extract);
  await writeFileAtomic(FOOTNOTE_MANIFEST_FILE, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Kept ${kept.length} of ${records.length} footnote rows -> ${FOOTNOTE_EXTRACT_FILE}`);
}

await main();

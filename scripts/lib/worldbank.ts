/**
 * World Bank WDI series and per-year footnotes, shared by the API ingest and the
 * footnote fetch.
 */
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import { RAW_DIR, type IndicatorKey, type Note, type NoteCode } from "./records.ts";

export const WB_SERIES: { code: string; indicator: IndicatorKey }[] = [
  { code: "NY.GDP.PCAP.PP.KD", indicator: "gdp_pc_ppp" },
  { code: "SP.DYN.TFRT.IN", indicator: "tfr" },
  { code: "SP.DYN.LE00.IN", indicator: "life_expectancy" },
];

// The footnote API endpoint returns "Data not found", so footnotes come from the
// full WDI bulk download, which is too large to commit: only a filtered extract of
// WDIfootnote.csv is kept (see data/README.md).
export const WDI_BULK_URL = "https://databank.worldbank.org/data/download/WDI_CSV.zip";
export const WDI_FOOTNOTE_ENTRY = "WDIfootnote.csv";
export const FOOTNOTE_EXTRACT_FILE = join(RAW_DIR, "worldbank", "WDIfootnote_extract.csv");
export const FOOTNOTE_MANIFEST_FILE = join(RAW_DIR, "worldbank", "WDIfootnote_extract.manifest.json");

export interface FootnoteManifest {
  source_url: string;
  entry: string;
  retrieved: string;
  archive: { size: number; last_modified: string | null; etag: string | null };
  original_file: { size: number; sha256: string; crc32: string; modified: string };
  filter: { countries: string[]; series: string[]; rule: string };
  rows_kept: number;
}

// A sentence that is exactly one of these (ignoring case and surrounding space) gets
// the code; any other sentence makes the note also carry "other".
const SENTENCE_CODES: Record<string, NoteCode> = {
  "break in series.": "break_in_series",
  "estimated.": "estimated",
  "preliminary.": "preliminary",
};

/** Keeps the footnote text verbatim and adds normalised codes, e.g. "Estimated. Preliminary." -> [estimated, preliminary]. */
export function toNote(text: string): Note {
  const sentences = text.trim().split(/(?<=\.)\s+/).filter((s) => s !== "");
  const codes = new Set<NoteCode>();
  for (const s of sentences) codes.add(SENTENCE_CODES[s.toLowerCase()] ?? "other");
  if (codes.size === 0) codes.add("other");
  const order: NoteCode[] = ["break_in_series", "estimated", "preliminary", "other"];
  return { text, codes: order.filter((c) => codes.has(c)) };
}

/** Extract CSV -> "ISO3|series|year" -> footnote texts. */
export function parseFootnotes(csvText: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of parseCsv(csvText.replace(/^﻿/, ""))) {
    const country = r["CountryCode"] ?? "";
    const series = r["SeriesCode"] ?? "";
    const m = /^YR(\d{4})$/.exec(r["Year"] ?? "");
    const text = r["DESCRIPTION"] ?? "";
    if (!country || !series || !m || text.trim() === "") {
      throw new Error(`WDI footnote extract: unexpected row ${JSON.stringify(r)}`);
    }
    const key = `${country}|${series}|${m[1]}`;
    out.set(key, [...(out.get(key) ?? []), text]);
  }
  return out;
}

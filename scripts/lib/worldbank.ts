/**
 * World Bank WDI series and per-year footnotes, shared by the API ingest and the
 * footnote fetch.
 */
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import { RAW_DIR, type IndicatorKey, type Note, type NoteCode } from "./records.ts";

export const WB_SERIES: {
  code: string;
  indicator: IndicatorKey;
  /**
   * Unit to use only when the series name has no trailing parenthetical to take it
   * from (the API's own unit field is empty). The ingest fails if both exist.
   */
  unitIfUnnamed?: string;
  /**
   * False for a series the WDI footnote file does not cover (the Worldwide Governance
   * Indicators are a separate World Bank source): the footnote extract and its check
   * skip it, and its records carry no notes.
   */
  hasFootnotes?: false;
}[] = [
  { code: "NY.GDP.PCAP.PP.KD", indicator: "gdp_pc_ppp" },
  { code: "NY.GDP.MKTP.PP.KD", indicator: "gdp_ppp" },
  // "Population, total": the name states no unit.
  { code: "SP.POP.TOTL", indicator: "population", unitIfUnnamed: "people" },
  { code: "SP.DYN.TFRT.IN", indicator: "tfr" },
  { code: "SP.DYN.LE00.IN", indicator: "life_expectancy" },
  // Health expenditure (WHO Global Health Expenditure Database, via WDI).
  { code: "SH.XPD.CHEX.GD.ZS", indicator: "health_exp_current_gdp" },
  { code: "SH.XPD.GHED.GD.ZS", indicator: "health_exp_gov_gdp" },
  { code: "SH.XPD.PVTD.CH.ZS", indicator: "health_exp_private_share" },
  { code: "SH.XPD.OOPC.CH.ZS", indicator: "health_exp_oop_share" },
  { code: "SH.XPD.GHED.GE.ZS", indicator: "health_exp_gov_share_of_gge" },
  { code: "SH.XPD.GHED.PP.CD", indicator: "health_exp_gov_pc_ppp" },
  // Education expenditure (UNESCO Institute for Statistics, via WDI).
  { code: "SE.XPD.TOTL.GD.ZS", indicator: "edu_exp_gdp" },
  // Net migration (UN Population Division, via WDI): the name states no unit.
  { code: "SM.POP.NETM", indicator: "net_migration", unitIfUnnamed: "people" },
  // Worldwide Governance Indicators (World Bank source 3). The API's own ids carry a
  // GOV_WGI_ prefix (the bare "CC.EST" is rejected). Estimates, about -2.5 to +2.5.
  { code: "GOV_WGI_CC.EST", indicator: "wgi_corruption", hasFootnotes: false },
  { code: "GOV_WGI_RL.EST", indicator: "wgi_rule_of_law", hasFootnotes: false },
  { code: "GOV_WGI_GE.EST", indicator: "wgi_gov_effectiveness", hasFootnotes: false },
  { code: "GOV_WGI_VA.EST", indicator: "wgi_voice", hasFootnotes: false },
  { code: "GOV_WGI_RQ.EST", indicator: "wgi_reg_quality", hasFootnotes: false },
  { code: "GOV_WGI_PV.EST", indicator: "wgi_pol_stability", hasFootnotes: false },
];

/** The series whose footnotes the WDI footnote extract has to cover. */
export const FOOTNOTE_SERIES = WB_SERIES.filter((s) => s.hasFootnotes !== false).map((s) => s.code);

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
// the code.
const SENTENCE_CODES: Record<string, NoteCode> = {
  "break in series.": "break_in_series",
  "estimated.": "estimated",
  "preliminary.": "preliminary",
};

// A sentence beginning with one of these words (ignoring case) is an estimate, e.g.
// "Estimated by the government." or "Extrapolated assuming the same growth rate as
// previous 6 months.". Any sentence matching no rule makes the note carry "other".
const ESTIMATE_PREFIXES = ["estimated", "extrapolated"];

function sentenceCode(sentence: string): NoteCode {
  const lower = sentence.toLowerCase();
  const exact = SENTENCE_CODES[lower];
  if (exact) return exact;
  if (ESTIMATE_PREFIXES.some((p) => new RegExp(`^${p}\\b`).test(lower))) return "estimated";
  return "other";
}

/** Keeps the footnote text verbatim and adds normalised codes, e.g. "Estimated. Preliminary." -> [estimated, preliminary]. */
export function toNote(text: string): Note {
  const sentences = text.trim().split(/(?<=\.)\s+/).filter((s) => s !== "");
  const codes = new Set<NoteCode>();
  for (const s of sentences) codes.add(sentenceCode(s));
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

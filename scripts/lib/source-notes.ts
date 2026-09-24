/**
 * Hand-maintained source notes (data/manual/source_notes.csv): notes a source shows
 * only in a form the ingest cannot read, e.g. a comparability line drawn on a table's
 * web page but absent from its CSV export. An ingest attaches them to its records as
 * `notes`, exactly like source footnotes: the source's own text verbatim, plus codes.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import { ROOT, recordKey, type NoteCode, type ObservationRecord, type SourceKey } from "./records.ts";

export const SOURCE_NOTES_FILE = join(ROOT, "data", "manual", "source_notes.csv");

const NOTE_CODES: NoteCode[] = ["break_in_series", "estimated", "preliminary", "other"];

export interface SourceNote {
  country: string;
  indicator: string;
  source: string;
  source_series: string;
  year: number;
  codes: NoteCode[];
  text: string;
}

export function readSourceNotes(): SourceNote[] {
  return parseCsv(readFileSync(SOURCE_NOTES_FILE, "utf-8")).map((r) => {
    const year = Number(r["year"]);
    const codes = (r["codes"] ?? "").split(" ").filter((c) => c !== "") as NoteCode[];
    if (
      !r["country"] || !r["indicator"] || !r["source"] || !r["source_series"] || !Number.isInteger(year) ||
      codes.length === 0 || codes.some((c) => !NOTE_CODES.includes(c)) || !r["text"] || !r["evidence"]
    ) {
      throw new Error(`source_notes.csv: bad row ${JSON.stringify(r)}`);
    }
    return {
      country: r["country"],
      indicator: r["indicator"],
      source: r["source"],
      source_series: r["source_series"],
      year,
      codes,
      text: r["text"],
    };
  });
}

/** The key of the record a note belongs to, as in recordKey. */
export function sourceNoteKey(n: SourceNote): string {
  return [n.country, n.indicator, n.year, n.source, n.source_series].join("|");
}

/**
 * Attaches this source's hand-maintained notes to its records (in place). Every note
 * must match exactly one record, or the ingest fails: a note is never dropped silently.
 */
export function applySourceNotes(records: ObservationRecord[], source: SourceKey): void {
  const byKey = new Map(records.map((r) => [recordKey(r), r]));
  for (const n of readSourceNotes().filter((n) => n.source === source)) {
    const r = byKey.get(sourceNoteKey(n));
    if (!r) throw new Error(`source_notes.csv: no ${source} record for ${sourceNoteKey(n)}`);
    r.notes = [...(r.notes ?? []), { text: n.text, codes: n.codes }];
  }
}

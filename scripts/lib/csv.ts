/**
 * Minimal RFC 4180 parser: comma-separated, fields optionally double-quoted,
 * "" as an escaped quote, LF or CRLF line endings. Returns one object per row
 * keyed by the header line.
 */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (quoted) throw new Error("CSV: unterminated quoted field");
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((cells, n) => {
    if (cells.length !== header.length) {
      throw new Error(`CSV row ${n + 2}: ${cells.length} fields, header has ${header.length}`);
    }
    return Object.fromEntries(header.map((h, i) => [h, cells[i]!]));
  });
}

/**
 * Splits CSV text into raw records, each exactly as written (terminator included).
 * Quote-aware, so a quoted field containing line breaks stays in one record.
 */
export function splitCsvRecords(text: string): string[] {
  const records: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      quoted = !quoted; // an escaped "" toggles twice, leaving the state unchanged
    } else if (!quoted && ch === "\n") {
      records.push(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (quoted) throw new Error("CSV: unterminated quoted field");
  if (start < text.length) records.push(text.slice(start));
  return records;
}

/**
 * Rendering checks, run after the static export (`npm run build` in site/).
 *
 * Reads the generated HTML for /countries/hungary and asserts rendered values that
 * were already validated in the data layer. Provenance: previously validated
 * computed values, as displayed on the preview page, and the validated 2015 GDP per
 * capita input (31485.5675…). This checks rendering (the right record in the right
 * cell of the right table, rounded and signed as specified), not computation.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PAGE = join(import.meta.dirname, "..", "out", "countries", "hungary.html");
const html = readFileSync(PAGE, "utf-8");
const failures: string[] = [];

/** The inner HTML of the first element carrying `attr="value"` (elements of this tag are not nested). */
function inner(scope: string, tag: string, attr: string, value: string): string | undefined {
  const re = new RegExp(`<${tag}\\b[^>]*\\b${attr}="${value}"[^>]*>([\\s\\S]*?)</${tag}>`);
  return re.exec(scope)?.[1];
}

/** Visible text: tags and React's text-boundary comments removed, entities for quotes decoded. */
function text(fragment: string): string {
  return fragment
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

/** A number with an optional sign (+ or true minus) and two decimals. */
const DECIMAL2 = /[+−]?\d+\.\d{2}/;
/** A whole number with thousands separators, e.g. "31,486". */
const WHOLE = /[+−]?\d{1,3}(?:,\d{3})*(?![\d.])/;

/** Compares the first number of the given form displayed in the cell with the expected text. */
function check(label: string, fragment: string | undefined, expected: string, form: RegExp = DECIMAL2): void {
  const actual = fragment === undefined ? undefined : form.exec(text(fragment))?.[0];
  if (actual !== expected) {
    failures.push(`${label}: rendered ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  } else {
    console.log(`check: rendered ${label} = ${actual} OK`);
  }
}

const table = (id: string) => inner(html, "table", "id", id) ?? "";
const yearRow = (tableId: string, year: number) => inner(table(tableId), "tr", "data-year", String(year)) ?? "";
const cabinetRow = (key: string) => inner(table("economy-cabinets"), "tr", "data-cabinet", key) ?? "";
const cell = (row: string, name: string) => inner(row, "td", "data-cell", name);

// Economy, Standard table.
check("Standard 2015 GDP/capita", cell(yearRow("economy-standard", 2015), "std-gdp-pc"), "31,486", WHOLE);
check("Standard 2015 Level vs V4", cell(yearRow("economy-standard", 2015), "std-level"), "88.05");
// Economy, Advanced table (these two replace the checks on the former single year table).
check("Advanced 2015 Diff", cell(yearRow("economy-advanced", 2015), "adv-diff"), "−0.74");
check("Advanced 2015 Level index", cell(yearRow("economy-advanced", 2015), "adv-level"), "88.05");
// Economy, cabinet table.
check("Horn growth vs V4, t", cell(cabinetRow("HUN-1994-horn"), "growth-t"), "−2.64");
check("Horn growth vs V4, t+1", cell(cabinetRow("HUN-1994-horn"), "growth-t1"), "−1.43");
check("Bajnai growth vs V4, t", cell(cabinetRow("HUN-2009-bajnai"), "growth-t"), "−3.46");
check("Horn GDP level change", inner(cabinetRow("HUN-1994-horn"), "span", "data-cell", "level-change"), "−7.22");

if (failures.length > 0) {
  console.error(`Rendering checks failed (${PAGE}):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}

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

const PAGE = join(import.meta.dirname, "..", "out", "countries", "hungary", "index.html");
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
/** A number with an optional sign and one decimal, e.g. "+4.4". */
const DECIMAL1 = /[+\u2212]?\d+\.\d(?!\d)/;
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
const cabinetRow = (key: string, tableId = "economy-cabinets") => inner(table(tableId), "tr", "data-cabinet", key) ?? "";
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

// Labour.
check("Labour Standard 2015 gross monthly earnings", cell(yearRow("labour-standard", 2015), "ls-gross"), "247,924", WHOLE);
check("Labour Standard 2015 real earnings change", cell(yearRow("labour-standard", 2015), "ls-real"), "+4.4", DECIMAL1);
check("Labour Standard 2015 consumer prices change", cell(yearRow("labour-standard", 2015), "ls-cpi"), "\u22120.1", DECIMAL1);
check("Labour Advanced 2015 Diff RWCDC", cell(yearRow("labour-advanced", 2015), "la-diff-RWCDC"), "\u22121.44");
check("Labour cabinet Bajnai t", cell(cabinetRow("HUN-2009-bajnai", "labour-cabinets"), "comp-t"), "\u22127.03");
// Demography.
check("Demography Standard 2015 fertility", cell(yearRow("demography-standard", 2015), "ds-tfr"), "1.46");
check("Demography Standard 2015 fertility vs V4", cell(yearRow("demography-standard", 2015), "ds-tfr-idx"), "102.10");
check("Demography Standard 2015 life expectancy vs V4", cell(yearRow("demography-standard", 2015), "ds-le-idx"), "97.47");
check(
  "Demography cabinet Orbán II fertility change",
  inner(cabinetRow("HUN-2010-orban-2", "demography-cabinets"), "span", "data-cell", "tfr-level-change"),
  "+8.72",
);
// The 1960 row is in the exported HTML, inside the closed <details> element that holds the
// earlier years (1960–1989), and not in the main table (rows from 1990).
{
  const label = "Demography 1960 row exported inside the closed earlier-years details element";
  const details = /<details\b([^>]*)\bid="demography-standard-earlier"[^>]*>([\s\S]*?)<\/details>/.exec(html);
  const inDetails = details ? /<tr\b[^>]*\bdata-year="1960"/.test(details[2]!) : false;
  const closed = details ? !/\bopen\b/.test(details[0]!.slice(0, details[0]!.indexOf(">") + 1)) : false;
  const inMain = /<tr\b[^>]*\bdata-year="1960"/.test(table("demography-standard"));
  if (!inDetails || !closed || inMain) {
    failures.push(`${label}: details found ${!!details}, 1960 row inside ${inDetails}, closed ${closed}, 1960 row in main table ${inMain}`);
  } else {
    console.log(`check: ${label} OK`);
  }
}

if (failures.length > 0) {
  console.error(`Rendering checks failed (${PAGE}):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}

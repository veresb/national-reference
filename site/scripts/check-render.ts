/**
 * Rendering checks, run after the static export (`npm run build` in site/).
 *
 * Reads the generated HTML for /countries/hungary and asserts rendered values that
 * were already validated in the data layer. Provenance: previously validated
 * computed values, as displayed on the preview page. This checks rendering (the
 * right record in the right cell, rounded and signed as specified), not computation.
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

/** The first displayed number in a cell: optional sign (+ or true minus), two decimals. */
function firstNumber(cellText: string): string | undefined {
  return /[+−]?\d+\.\d{2}/.exec(cellText)?.[0];
}

function check(label: string, fragment: string | undefined, expected: string): void {
  const actual = fragment === undefined ? undefined : firstNumber(text(fragment));
  if (actual !== expected) {
    failures.push(`${label}: rendered ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  } else {
    console.log(`check: rendered ${label} = ${actual} OK`);
  }
}

const yearRow = (year: number) => inner(html, "tr", "data-year", String(year)) ?? "";
const cabinetRow = (key: string) => inner(html, "tr", "data-cabinet", key) ?? "";

check("2015 GDP growth diff", inner(yearRow(2015), "td", "data-cell", "growth-diff"), "−0.74");
check("2015 GDP level index", inner(yearRow(2015), "td", "data-cell", "level-index"), "88.05");
check("Horn growth vs V4, t", inner(cabinetRow("HUN-1994-horn"), "td", "data-cell", "growth-t"), "−2.64");
check("Horn growth vs V4, t+1", inner(cabinetRow("HUN-1994-horn"), "td", "data-cell", "growth-t1"), "−1.43");
check("Bajnai growth vs V4, t", inner(cabinetRow("HUN-2009-bajnai"), "td", "data-cell", "growth-t"), "−3.46");
check("Horn GDP level change", inner(cabinetRow("HUN-1994-horn"), "span", "data-cell", "level-change"), "−7.22");

if (failures.length > 0) {
  console.error(`Rendering checks failed (${PAGE}):\n  ${failures.join("\n  ")}`);
  process.exit(1);
}

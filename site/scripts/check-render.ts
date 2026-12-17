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
// Health: values validated in the data layer (check-computed: HUN 2015 government share
// 4.6434226 and gap -0.6476, per capita index 76.59; Bajnai gaps -0.5328 and -0.4492).
check("Health Standard 2015 government % GDP", cell(yearRow("health-standard", 2015), "hs-gov"), "4.64");
check("Health Advanced 2015 government gap", cell(yearRow("health-advanced", 2015), "ha-gov-diff"), "\u22120.65");
check("Health Advanced 2015 per capita vs V4", cell(yearRow("health-advanced", 2015), "ha-pc-idx"), "76.59");
check("Health cabinet Bajnai government gap t", cell(cabinetRow("HUN-2009-bajnai", "health-cabinets"), "gov-t"), "\u22120.53");
check("Health cabinet Bajnai government gap t+1", cell(cabinetRow("HUN-2009-bajnai", "health-cabinets"), "gov-t1"), "\u22120.45");
// Public finance and the Economy additions: values validated in the data layer by a separate
// Python script from the raw AMECO files (check-computed: HUN 2015 net lending gap +0.0113,
// debt gap +28.3466, investment gap -1.0392, inflation diff +0.3192; Bajnai net lending +2.0922
// / +0.7754, debt +37.6645, inflation +2.5603; HUF/EUR 2015 +0.4122 %).
check("Public finance Standard 2015 net lending", cell(yearRow("publicfinance-standard", 2015), "ps-nl"), "\u22122.00");
check("Public finance Standard 2015 gross debt", cell(yearRow("publicfinance-standard", 2015), "ps-debt"), "75.72");
check("Public finance Advanced 2015 net lending gap", cell(yearRow("publicfinance-advanced", 2015), "pa-nl-diff"), "+0.01");
check("Public finance Advanced 2015 debt gap", cell(yearRow("publicfinance-advanced", 2015), "pa-debt-diff"), "+28.35");
check("Public finance cabinet Bajnai net lending gap t", cell(cabinetRow("HUN-2009-bajnai", "publicfinance-cabinets"), "nl-t"), "+2.09");
check("Public finance cabinet Bajnai net lending gap t+1", cell(cabinetRow("HUN-2009-bajnai", "publicfinance-cabinets"), "nl-t1"), "+0.78");
check("Public finance cabinet Bajnai debt gap t", cell(cabinetRow("HUN-2009-bajnai", "publicfinance-cabinets"), "debt-t"), "+37.66");
check("Economy Standard 2015 investment rate", cell(yearRow("economy-extra-standard", 2015), "xs-inv"), "22.37");
check("Economy Standard 2015 inflation", cell(yearRow("economy-extra-standard", 2015), "xs-infl"), "+0.07");
check("Economy Standard 2015 HUF per EUR change", cell(yearRow("economy-extra-standard", 2015), "xs-fx-chg"), "+0.41");
check("Economy Advanced 2015 investment gap", cell(yearRow("economy-extra-advanced", 2015), "xa-inv-diff"), "\u22121.04");
check("Economy Advanced 2015 inflation diff", cell(yearRow("economy-extra-advanced", 2015), "xa-infl-diff"), "+0.32");
check("Economy cabinet Bajnai investment gap t", cell(cabinetRow("HUN-2009-bajnai", "economy-extra-cabinets"), "inv-t"), "\u22121.45");
check("Economy cabinet Bajnai inflation diff t+1", cell(cabinetRow("HUN-2009-bajnai", "economy-extra-cabinets"), "infl-t1"), "+2.24");
// Sign colouring: only the net lending gap is green/red; debt gap and inflation are plain text.
{
  const nl = cell(yearRow("publicfinance-advanced", 2015), "pa-nl-diff") ?? "";
  const debt = cell(yearRow("publicfinance-advanced", 2015), "pa-debt-diff") ?? "";
  const infl = cell(yearRow("economy-extra-advanced", 2015), "xa-infl-diff") ?? "";
  const ok = /class="pos"/.test(nl) && !/class="(pos|neg)"/.test(debt) && !/class="(pos|neg)"/.test(infl);
  if (!ok) failures.push("sign colouring: net lending gap must be coloured, debt gap and inflation diff plain");
  else console.log("check: net lending gap is coloured, debt gap and inflation diff are plain OK");
}
// Eurostat series (values validated in the data layer by check-computed, from the raw responses:
// HUN 2015 unemployment 6.6, gap -1.5; employment 70.9; Bajnai unemployment gap +0.5003 (t); Gini 28.2,
// gap +1.7667; AROPE 2019 gap +6.1667; consumption per capita 63, index 81.12).
check("Labour Standard 2015 unemployment rate", cell(yearRow("labour-standard", 2015), "ls-unemp"), "6.6", DECIMAL1);
check("Labour Standard 2015 employment rate", cell(yearRow("labour-standard", 2015), "ls-emp"), "70.9", DECIMAL1);
check("Labour rates 2015 unemployment gap", cell(yearRow("labour-rates-advanced", 2015), "nt-lr-u-diff"), "\u22121.50");
check("Labour rates cabinet Bajnai unemployment gap t", cell(cabinetRow("HUN-2009-bajnai", "labour-rates-cabinets"), "nt-lrc-u-t"), "+0.50");
check("Labour rates cabinet Bajnai unemployment gap t+1", cell(cabinetRow("HUN-2009-bajnai", "labour-rates-cabinets"), "nt-lrc-u-t1"), "+0.40");
check("Living standards Standard 2015 consumption per capita", cell(yearRow("living-standard", 2015), "ws-aic"), "63", WHOLE);
check("Living standards Standard 2015 Gini", cell(yearRow("living-standard", 2015), "ws-gini"), "28.2", DECIMAL1);
check("Living standards Advanced 2015 consumption vs V4", cell(yearRow("living-advanced", 2015), "wa-aic-idx"), "81.12");
check("Living standards Advanced 2015 Gini gap", cell(yearRow("living-advanced", 2015), "nt-wa-gini-diff"), "+1.77");
check("Living standards Advanced 2019 AROPE gap", cell(yearRow("living-advanced", 2019), "nt-wa-arope-diff"), "+6.17");
// Neutral colouring: the gap cells of a "higher is not better" measure carry no pos/neg class override
// of their own, so the stylesheet rule on data-cell="nt-*" must exist, and employment gaps must not be neutral.
{
  const label = "Neutral colouring: unemployment/Gini/AROPE gap cells are nt-*, employment gap is not";
  const nt = (html.match(/data-cell="nt-[^"]*"/g) ?? []).length;
  const emp = /data-cell="lr-e-diff"/.test(html) && !/data-cell="nt-lr-e-diff"/.test(html);
  if (nt === 0 || !emp) failures.push(`${label}: nt cells ${nt}, employment gap cell not neutral ${emp}`);
  else console.log(`check: ${label} (${nt} nt cells) OK`);
}
// Net migration (Demography), Education and governance: values validated in the data layer
// (check-computed: HUN 2015 net migration per 1,000 gap +1.0642, Bajnai +0.1717 / -0.8486;
// education gap -0.5307, Bajnai +0.4975 / +0.3221; corruption gap -0.3658, Bajnai -0.0632 /
// -0.1811; 2015 own values from the raw World Bank responses).
check("Demography Standard 2015 net migration per 1,000", cell(yearRow("demography-standard", 2015), "ds-nm-pk"), "+1.41");
check("Demography Advanced 2015 net migration gap", cell(yearRow("demography-advanced", 2015), "da-nm-diff"), "+1.06");
check("Demography cabinet Bajnai net migration gap t", cell(cabinetRow("HUN-2009-bajnai", "demography-cabinets"), "nm-t"), "+0.17");
check("Demography cabinet Bajnai net migration gap t+1", cell(cabinetRow("HUN-2009-bajnai", "demography-cabinets"), "nm-t1"), "\u22120.85");
check("Education Standard 2015 education % GDP", cell(yearRow("edugov-standard", 2015), "es-edu"), "4.49");
check("Education Standard 2015 control of corruption", cell(yearRow("edugov-standard", 2015), "es-cc"), "+0.17");
check("Education Advanced 2015 education gap", cell(yearRow("edugov-advanced", 2015), "ea-edu-diff"), "\u22120.53");
check("Education Advanced 2015 corruption gap", cell(yearRow("edugov-advanced", 2015), "ea-cc-diff"), "\u22120.37");
check("Education cabinet Bajnai education gap t", cell(cabinetRow("HUN-2009-bajnai", "edugov-cabinets"), "edu-t"), "+0.50");
check("Education cabinet Bajnai education gap t+1", cell(cabinetRow("HUN-2009-bajnai", "edugov-cabinets"), "edu-t1"), "+0.32");
check("Education cabinet Bajnai corruption gap t", cell(cabinetRow("HUN-2009-bajnai", "edugov-cabinets"), "cc-t"), "\u22120.06");
check("Education cabinet Bajnai corruption gap t+1", cell(cabinetRow("HUN-2009-bajnai", "edugov-cabinets"), "cc-t1"), "\u22120.18");
// A year the World Bank did not publish for governance (1999) shows no value, not a filled-in one.
{
  const c = cell(yearRow("edugov-standard", 1999), "es-cc");
  if (c === undefined || text(c) !== "\u2014") failures.push(`Education Standard 1999 control of corruption: rendered ${JSON.stringify(c && text(c))}, expected "\u2014"`);
  else console.log("check: rendered Education Standard 1999 control of corruption = \u2014 OK");
}
// Cabinets: formation dates and citations from the validated cabinets.csv.
function checkText(label: string, fragment: string | undefined, expected: string, mode: "equals" | "contains"): void {
  const actual = fragment === undefined ? undefined : text(fragment);
  const ok = actual !== undefined && (mode === "equals" ? actual === expected : actual.includes(expected));
  if (!ok) failures.push(`${label}: rendered ${JSON.stringify(actual)}, expected it to ${mode === "equals" ? "be" : "contain"} ${JSON.stringify(expected)}`);
  else console.log(`check: rendered ${label} ${mode === "equals" ? "=" : "contains"} ${expected} OK`);
}
const register = (key: string) => cabinetRow(key, "cabinets-register");
checkText("Cabinets Magyar formed", cell(register("HUN-2026-magyar"), "formed"), "2026-05-13", "equals");
checkText("Cabinets Magyar citation", cell(register("HUN-2026-magyar"), "source"), "76/2026", "contains");
checkText("Cabinets Orbán I formed", cell(register("HUN-1998-orban-1"), "formed"), "1998-07-08", "equals");
checkText("Cabinets Orbán I citation", cell(register("HUN-1998-orban-1"), "source"), "91/1998", "contains");
// Seat shares and party names: from ParlGov's figures (Orbán V regrouped by hand) and the saved
// Magyar-kormány revision; arithmetic by the Strategist (135/199, 141/199).
checkText("Cabinets Orbán V seat share", cell(register("HUN-2022-orban-5"), "seat-share"), "67.8%", "contains");
checkText("Cabinets Orbán V parties", cell(register("HUN-2022-orban-5"), "parties"), "Fidesz–KDNP", "equals");
checkText("Cabinets Magyar seat share", cell(register("HUN-2026-magyar"), "seat-share"), "70.9%", "contains");
checkText("Cabinets Horn parties", cell(register("HUN-1994-horn"), "parties"), "MSZP–SZDSZ", "equals");
{
  const label = "Cabinets Gyurcsány II second segment seat share with minority label";
  const segment = inner(table("cabinets-register"), "tr", "data-segment-of", "HUN-2006-gyurcsany-2") ?? "";
  const share = cell(segment, "seat-share");
  const shareText = share === undefined ? undefined : text(share);
  const minority = share !== undefined && /data-cell="minority"[^>]*>\s*minority\s*</.test(share);
  if (!shareText?.includes("49.2%") || !minority) failures.push(`${label}: rendered ${JSON.stringify(shareText)}, minority label ${minority}`);
  else console.log(`check: rendered ${label} = ${JSON.stringify(shareText)} OK`);
}
{
  const label = "Cabinets Gyurcsány II segment row";
  const segment = inner(table("cabinets-register"), "tr", "data-segment-of", "HUN-2006-gyurcsany-2");
  if (segment === undefined) failures.push(`${label}: missing`);
  else console.log(`check: rendered ${label} exists ("${text(segment).slice(0, 60)}…") OK`);
}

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

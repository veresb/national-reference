/**
 * Cabinet day allocation: for each calendar year from 1990 to the as-of year,
 * the number of days each cabinet was in office, counted through the as-of date.
 * Reads the hand-maintained data/manual/cabinets.csv; see data/README.md for the
 * boundary rule.
 *
 *   npm run build:cabinet-years -- --as-of=2026-09-23
 *
 * Without --as-of, today's date is used. The as-of date is written into the output,
 * so the same as-of always produces the same file.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseCsv } from "./lib/csv.ts";
import { PROCESSED_DIR, ROOT, writeFileAtomic } from "./lib/records.ts";

const COUNTRY = "HUN";
const FIRST_YEAR = 1990;
const MANUAL_FILE = join(ROOT, "data", "manual", "cabinets.csv");

interface Cabinet {
  key: string;
  name: string;
  start: number; // day number, inclusive
  end: number | null; // day number, inclusive; null = still in office
}

interface CabinetYear {
  country: string;
  year: number;
  cabinet_key: string;
  cabinet_name: string;
  days: number;
  /** In-year span actually counted, inclusive. */
  from: string;
  to: string;
  /** True when the year is cut off by the as-of date before 31 December. */
  partial: boolean;
}

interface CabinetYearsFile {
  as_of: string;
  records: CabinetYear[];
}

const DAY_MS = 86_400_000;

/** Whole days since 1970-01-01 (UTC), so date arithmetic is free of DST effects. */
function dayNumber(iso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`Bad date "${iso}"`);
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const t = Date.UTC(y, m - 1, d);
  if (new Date(t).toISOString().slice(0, 10) !== iso) throw new Error(`Invalid date "${iso}"`);
  return t / DAY_MS;
}

function isoDate(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Today's calendar date on this machine. */
function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** --as-of=YYYY-MM-DD or --as-of YYYY-MM-DD; defaults to today. */
function asOfArg(argv: string[]): string {
  const i = argv.findIndex((a) => a === "--as-of" || a.startsWith("--as-of="));
  if (i < 0) return todayIso();
  const value = argv[i]!.includes("=") ? argv[i]!.split("=", 2)[1] : argv[i + 1];
  if (!value) throw new Error("--as-of needs a date (YYYY-MM-DD)");
  return value;
}

/** Each cabinet ends the day before the next one is formed; the last is open-ended. */
function loadCabinets(csv: string): Cabinet[] {
  const rows = parseCsv(csv);
  const keys = new Set<string>();
  const cabinets = rows.map((r) => {
    const key = r["cabinet_key"] ?? "";
    const name = r["name"] ?? "";
    const formation = r["formation_date"] ?? "";
    if (!key || !name || !formation) throw new Error(`cabinets.csv: incomplete row ${JSON.stringify(r)}`);
    if (keys.has(key)) throw new Error(`cabinets.csv: duplicate cabinet_key ${key}`);
    keys.add(key);
    return { key, name, start: dayNumber(formation) };
  });

  cabinets.sort((a, b) => a.start - b.start);
  for (let i = 1; i < cabinets.length; i++) {
    if (cabinets[i]!.start === cabinets[i - 1]!.start) {
      throw new Error(`cabinets.csv: ${cabinets[i - 1]!.key} and ${cabinets[i]!.key} share a formation date`);
    }
  }
  return cabinets.map((c, i) => {
    const next = cabinets[i + 1];
    return { ...c, end: next ? next.start - 1 : null };
  });
}

function allocate(cabinets: Cabinet[], asOf: number): CabinetYear[] {
  const lastYear = Number(isoDate(asOf).slice(0, 4));
  const out: CabinetYear[] = [];
  for (let year = FIRST_YEAR; year <= lastYear; year++) {
    const yearStart = dayNumber(`${year}-01-01`);
    const yearEnd = Math.min(dayNumber(`${year}-12-31`), asOf);
    for (const c of cabinets) {
      // Clipping to the year also clips anything before 1990-01-01 (the Németh cabinet).
      const from = Math.max(c.start, yearStart);
      const to = Math.min(c.end ?? asOf, yearEnd);
      if (from > to) continue;
      out.push({
        country: COUNTRY,
        year,
        cabinet_key: c.key,
        cabinet_name: c.name,
        days: to - from + 1,
        from: isoDate(from),
        to: isoDate(to),
        partial: asOf < dayNumber(`${year}-12-31`),
      });
    }
  }
  return out;
}

/** Every day from 1990-01-01 through the as-of date is attributed to exactly one cabinet. */
function check(records: CabinetYear[], asOf: number): string[] {
  const problems: string[] = [];
  const first = dayNumber(`${FIRST_YEAR}-01-01`);
  const seen = new Map<number, string>();
  for (const r of records) {
    for (let d = dayNumber(r.from); d <= dayNumber(r.to); d++) {
      const prior = seen.get(d);
      if (prior) problems.push(`overlap on ${isoDate(d)}: ${prior} and ${r.cabinet_key}`);
      seen.set(d, r.cabinet_key);
    }
  }
  for (let d = first; d <= asOf; d++) {
    if (!seen.has(d)) problems.push(`uncovered day ${isoDate(d)}`);
  }

  const byYear = new Map<number, number>();
  for (const r of records) byYear.set(r.year, (byYear.get(r.year) ?? 0) + r.days);
  for (const [year, sum] of byYear) {
    if (records.some((r) => r.year === year && r.partial)) continue;
    const expected = dayNumber(`${year + 1}-01-01`) - dayNumber(`${year}-01-01`);
    if (sum !== expected) problems.push(`${year}: days sum to ${sum}, expected ${expected}`);
  }
  return problems;
}

async function main(): Promise<void> {
  const asOfIso = asOfArg(process.argv.slice(2));
  const asOf = dayNumber(asOfIso);
  if (asOf < dayNumber(`${FIRST_YEAR}-01-01`)) throw new Error(`--as-of ${asOfIso} is before ${FIRST_YEAR}-01-01`);
  const cabinets = loadCabinets(await readFile(MANUAL_FILE, "utf-8"));
  const records = allocate(cabinets, asOf);

  const problems = check(records, asOf);
  if (problems.length > 0) throw new Error(`Allocation checks failed:\n  ${problems.slice(0, 20).join("\n  ")}`);

  const out = join(PROCESSED_DIR, COUNTRY, "cabinet_years.json");
  const file: CabinetYearsFile = { as_of: asOfIso, records };
  await writeFileAtomic(out, JSON.stringify(file, null, 2) + "\n");
  const years = new Set(records.map((r) => r.year));
  console.log(
    `Wrote ${records.length} records for ${years.size} years (${FIRST_YEAR}-${asOfIso.slice(0, 4)}, ` +
      `as of ${asOfIso}) to ${out}\nChecks passed: no overlaps, no uncovered days, complete years sum to their length.`,
  );
}

await main();

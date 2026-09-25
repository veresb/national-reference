/**
 * ParlGov ingest: downloads view_cabinet.csv (all countries) unmodified with a manifest,
 * then writes Hungary's cabinets and their governing parties. The raw file is not
 * filtered; the country filter is applied here, in processing. left_right is not read.
 *
 *   npm run ingest:parlgov
 */
import { createHash } from "node:crypto";
import { join } from "node:path";
import { parseCsv } from "./lib/csv.ts";
import { RAW_DIR, fetchOk, writeFileAtomic } from "./lib/records.ts";
import { PARLGOV_CABINETS_FILE, type ParlGovCabinet } from "./lib/cabinet-parties.ts";

const COUNTRY = "HUN";
// ParlGov's own download page links this file: the continuously updated development
// version (stable releases are published separately on Harvard Dataverse).
const URL = "https://www.parlgov.org/data/parlgov-development_csv-utf-8/view_cabinet.csv";
const RAW_FILE = join(RAW_DIR, "parlgov", "view_cabinet.csv");
const MANIFEST_FILE = join(RAW_DIR, "parlgov", "view_cabinet.manifest.json");

const REQUIRED = [
  "country_name_short", "cabinet_id", "cabinet_name", "start_date", "cabinet_party",
  "party_name_short", "party_name_english", "seats", "election_seats_total",
];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function int(value: string | undefined, where: string): number {
  if (value === undefined || !/^\d+$/.test(value)) throw new Error(`ParlGov ${where}: not a whole number: "${value}"`);
  return Number(value);
}

function normalise(csv: string, country: string): ParlGovCabinet[] {
  const rows = parseCsv(csv);
  const header = Object.keys(rows[0] ?? {});
  for (const col of REQUIRED) if (!header.includes(col)) throw new Error(`ParlGov: column "${col}" missing`);

  const byId = new Map<number, ParlGovCabinet>();
  for (const r of rows) {
    if (r["country_name_short"] !== country) continue;
    const id = int(r["cabinet_id"], "cabinet_id");
    const start = r["start_date"] ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error(`ParlGov cabinet ${id}: bad start_date "${start}"`);
    const cab = byId.get(id) ?? { cabinet_id: id, cabinet_name: r["cabinet_name"] ?? "", start_date: start, parties: [] };
    if (cab.cabinet_name !== r["cabinet_name"] || cab.start_date !== start) throw new Error(`ParlGov cabinet ${id}: rows disagree on name or start`);
    if (r["cabinet_party"] === "1") {
      cab.parties.push({
        party_name_short: r["party_name_short"] ?? "",
        party_name_english: r["party_name_english"] ?? "",
        seats: int(r["seats"], `cabinet ${id} ${r["party_name_short"]} seats`),
        election_seats_total: int(r["election_seats_total"], `cabinet ${id} election_seats_total`),
      });
    } else if (r["cabinet_party"] !== "0") {
      throw new Error(`ParlGov cabinet ${id}: cabinet_party "${r["cabinet_party"]}"`);
    }
    byId.set(id, cab);
  }
  const cabinets = [...byId.values()].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.cabinet_id - b.cabinet_id);
  for (const c of cabinets) if (c.parties.length === 0) throw new Error(`ParlGov cabinet ${c.cabinet_id}: no governing party`);
  return cabinets;
}

async function main(): Promise<void> {
  const res = await fetchOk(URL);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const cabinets = normalise(text, COUNTRY);

  await writeFileAtomic(RAW_FILE, bytes);
  const manifest = {
    source_url: URL,
    dataset: "ParlGov development version (parlgov.org download page)",
    retrieved: today(),
    last_modified: res.headers.get("last-modified"),
    etag: res.headers.get("etag"),
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  await writeFileAtomic(MANIFEST_FILE, JSON.stringify(manifest, null, 2) + "\n");
  await writeFileAtomic(PARLGOV_CABINETS_FILE, JSON.stringify(cabinets, null, 2) + "\n");
  console.log(`Wrote ${cabinets.length} ${COUNTRY} cabinets to ${PARLGOV_CABINETS_FILE}`);
  for (const c of cabinets) {
    console.log(`  ${c.cabinet_id} ${c.cabinet_name} ${c.start_date}: ${c.parties.map((p) => `${p.party_name_short} ${p.seats}/${p.election_seats_total}`).join(", ")}`);
  }
}

await main();

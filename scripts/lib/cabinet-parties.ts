/**
 * The cabinet register: one entry per cabinet in data/manual/cabinets.csv with its dates,
 * days in office, formation-date citation and governing parties. Parties come from ParlGov
 * through data/manual/parlgov_cabinet_map.csv, or from data/manual/cabinet_parties_manual.csv,
 * or the map records explicitly that there is no party data. The manual file also holds
 * corrections: a party list that replaces ParlGov's for one mapped ParlGov cabinet. ParlGov splits cabinets on
 * coalition changes where our rule does not, so one of our cabinets can have several
 * ParlGov segments (e.g. Gyurcsány II and III).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseCsv } from "./csv.ts";
import { CABINET_YEARS_FILE, cabinetTerms, type CabinetYearsFile } from "./cabinet-summary.ts";
import { PROCESSED_DIR } from "./records.ts";
import { COMPUTED_DIR, MANUAL_DIR } from "./vs-peers.ts";

export const PARLGOV_CABINETS_FILE = join(PROCESSED_DIR, "HUN", "parlgov_cabinets.json");
export const CABINET_REGISTER_FILE = join(COMPUTED_DIR, "cabinet_register.json");

/** One ParlGov cabinet and its governing parties (cabinet_party = 1), as extracted. */
export interface ParlGovCabinet {
  cabinet_id: number;
  cabinet_name: string;
  start_date: string;
  parties: { party_name_short: string; party_name_english: string; seats: number; election_seats_total: number }[];
}

/** ParlGov's entry for ministers with no party affiliation; not a party, so 0 seats is expected. */
export const NO_PARTY = "none";

export interface RegisterParty {
  party_name_short: string;
  party_name_english: string;
  /** null when the source gives none (manual records). */
  seats: number | null;
}

export interface RegisterSegment {
  /** The day this party composition starts. */
  start: string;
  /** "cabinets.csv" (the cabinet's formation date) or "parlgov" (ParlGov's start_date for a later segment). */
  start_source: "cabinets.csv" | "parlgov";
  parlgov_cabinet_id: number | null;
  parlgov_cabinet_name: string | null;
  /** Largest first when seats are known; otherwise in the source's order. */
  parties: RegisterParty[];
  coalition_seats: number | null;
  election_seats_total: number | null;
  /** coalition_seats / election_seats_total * 100; null when unknown. */
  seat_share_pct: number | null;
  /** Why seat_share_pct is null, when the source has seats but they cannot be used. */
  seat_share_note?: string;
  /** Where the parties come from. */
  party_source: string;
  /** For hand-maintained parties (records and corrections): stated, derived or official. */
  party_source_tier?: "official" | "stated" | "derived";
  /** Set when a hand correction replaced ParlGov's party list: why. */
  correction_note?: string;
}

export interface RegisterEntry {
  cabinet_key: string;
  prime_minister: string;
  formation_date: string;
  /** Day before the next cabinet's formation; null while in office. */
  end_date: string | null;
  /** Days in office from 1990-01-01 through as_of (cabinet_years.json). */
  days_total: number;
  /** Formation-date tier from cabinets.csv: official, stated or derived. */
  formation_tier: "official" | "stated" | "derived";
  /** The formation-date citation, Hungarian form with an English gloss. */
  citation: string;
  /** The quoted phrase or basis behind the citation, verbatim. */
  citation_detail: string;
  party_data: "parlgov" | "manual" | "none";
  /** Set when party_data is "none": why there is no party data. */
  no_party_data_reason?: string;
  segments: RegisterSegment[];
}

export interface CabinetRegisterFile {
  as_of: string;
  records: RegisterEntry[];
}

interface MapRow {
  cabinet_key: string;
  party_data: "parlgov" | "manual" | "none";
  parlgov_cabinet_id: number | null;
  parlgov_cabinet_name: string;
  segment_start: string;
  segment_start_source: "cabinets.csv" | "parlgov";
  note: string;
}

function parseMap(text: string): MapRow[] {
  return parseCsv(text).map((r) => {
    const status = r["party_data"];
    const source = r["segment_start_source"] ?? "";
    const id = r["parlgov_cabinet_id"] ? Number(r["parlgov_cabinet_id"]) : null;
    if (!r["cabinet_key"] || (status !== "parlgov" && status !== "manual" && status !== "none")) {
      throw new Error(`parlgov_cabinet_map.csv: bad row ${JSON.stringify(r)}`);
    }
    if (status === "parlgov" && (id === null || !Number.isInteger(id) || !/^\d{4}-\d{2}-\d{2}$/.test(r["segment_start"] ?? ""))) {
      throw new Error(`parlgov_cabinet_map.csv: parlgov row needs an id and a segment start: ${JSON.stringify(r)}`);
    }
    if (status === "parlgov" && source !== "cabinets.csv" && source !== "parlgov") {
      throw new Error(`parlgov_cabinet_map.csv: segment_start_source must be cabinets.csv or parlgov: ${JSON.stringify(r)}`);
    }
    if (status !== "parlgov" && id !== null) throw new Error(`parlgov_cabinet_map.csv: ${status} row with a ParlGov id: ${JSON.stringify(r)}`);
    if (status === "none" && !r["note"]) throw new Error(`parlgov_cabinet_map.csv: "none" row needs a note saying why: ${r["cabinet_key"]}`);
    return {
      cabinet_key: r["cabinet_key"],
      party_data: status,
      parlgov_cabinet_id: id,
      parlgov_cabinet_name: r["parlgov_cabinet_name"] ?? "",
      segment_start: r["segment_start"] ?? "",
      segment_start_source: source as MapRow["segment_start_source"],
      note: r["note"] ?? "",
    };
  });
}

export interface ManualParty {
  cabinet_key: string;
  /** "record": parties for a cabinet ParlGov does not cover; "correction": replaces ParlGov's list for one ParlGov cabinet. */
  kind: "record" | "correction";
  parlgov_cabinet_id: number | null;
  party_name_short: string;
  party_name_english: string;
  seats: number | null;
  election_seats_total: number | null;
  source_tier: "official" | "stated" | "derived";
  source: string;
  note: string;
}

export function parseManual(text: string): ManualParty[] {
  const num = (v: string | undefined) => (v ? Number(v) : null);
  return parseCsv(text).map((r) => {
    const kind = r["kind"];
    const tier = r["source_tier"];
    const id = num(r["parlgov_cabinet_id"]);
    if (
      !r["cabinet_key"] || !r["party_name_short"] || !r["party_name_english"] || !r["source"] ||
      (kind !== "record" && kind !== "correction") || (tier !== "official" && tier !== "stated" && tier !== "derived") ||
      (kind === "correction") !== (id !== null) || (kind === "correction" && !r["note"])
    ) {
      throw new Error(`cabinet_parties_manual.csv: bad row ${JSON.stringify(r)}`);
    }
    return {
      cabinet_key: r["cabinet_key"],
      kind,
      parlgov_cabinet_id: id,
      party_name_short: r["party_name_short"],
      party_name_english: r["party_name_english"],
      seats: num(r["seats"]),
      election_seats_total: num(r["election_seats_total"]),
      source_tier: tier,
      source: r["source"],
      note: r["note"] ?? "",
    };
  });
}

/** Coalition seats and share; withheld when a party that is not "none" has 0 seats, since the source's seats cannot then be summed. */
function seatShare(parties: { party_name_short: string; seats: number | null }[], total: number | null) {
  if (total === null || parties.some((p) => p.seats === null)) {
    return { coalition_seats: null, seat_share_pct: null };
  }
  const zero = parties.filter((p) => p.seats === 0 && p.party_name_short !== NO_PARTY);
  if (zero.length > 0) {
    return {
      coalition_seats: null,
      seat_share_pct: null,
      seat_share_note: `ParlGov records 0 seats for governing party ${zero.map((p) => p.party_name_short).join(", ")}; the seat share is not computed.`,
    };
  }
  const seats = parties.reduce((s, p) => s + (p.seats ?? 0), 0);
  return { coalition_seats: seats, seat_share_pct: (seats / total) * 100 };
}

/** Largest first, "none" last, ties by short name; kept in source order when seats cannot be used. */
function orderParties(parties: RegisterParty[], seatsUsable: boolean): RegisterParty[] {
  if (!seatsUsable) return parties;
  return [...parties].sort(
    (a, b) =>
      Number(a.party_name_short === NO_PARTY) - Number(b.party_name_short === NO_PARTY) ||
      (b.seats ?? 0) - (a.seats ?? 0) ||
      a.party_name_short.localeCompare(b.party_name_short),
  );
}

function citationOf(r: Record<string, string>): { citation: string; detail: string } {
  const tier = r["tier"];
  if (tier === "official") {
    const decision = (r["decision_number"] ?? "").replace(/ határozat$/, "");
    return {
      citation: `Presidential Decision ${decision}, ${r["kozlony_issue"]}`,
      detail: `${r["decision_number"]}: "${r["quote"]}"`,
    };
  }
  if (tier === "stated") {
    return { citation: `Hungarian Wikipedia, ${r["wp_article"]} (revision ${r["wp_revid"]})`, detail: `"${r["quote"]}"` };
  }
  if (tier === "derived") {
    return {
      citation: `Hungarian Wikipedia, ${r["wp_article"]} (revision ${r["wp_revid"]}), inferred`,
      detail: `Most common start of office among the ministers listed (${r["derived_share"]}); an inference, not a stated date.`,
    };
  }
  throw new Error(`cabinets.csv: ${r["cabinet_key"]} has unknown tier "${tier}"`);
}

export function buildRegister(args: {
  cabinetsCsv: string;
  cabinetYears: CabinetYearsFile;
  parlgov: ParlGovCabinet[];
  mapCsv: string;
  manualCsv: string;
}): CabinetRegisterFile {
  const { cabinetsCsv, cabinetYears, parlgov, mapCsv, manualCsv } = args;
  const rowsByKey = new Map(parseCsv(cabinetsCsv).map((r) => [r["cabinet_key"]!, r]));
  const map = parseMap(mapCsv);
  const allManual = parseManual(manualCsv);
  const manual = allManual.filter((p) => p.kind === "record");
  const corrections = allManual.filter((p) => p.kind === "correction");
  for (const c of corrections) {
    if (!map.some((m) => m.cabinet_key === c.cabinet_key && m.parlgov_cabinet_id === c.parlgov_cabinet_id)) {
      throw new Error(`cabinet_parties_manual.csv: correction for ${c.cabinet_key} names ParlGov ${c.parlgov_cabinet_id}, which is not mapped to it`);
    }
  }
  const parlgovById = new Map(parlgov.map((c) => [c.cabinet_id, c]));

  // Every ParlGov cabinet is mapped exactly once, and every map row names a known cabinet.
  const used = map.filter((m) => m.parlgov_cabinet_id !== null).map((m) => m.parlgov_cabinet_id!);
  const unmapped = parlgov.filter((c) => !used.includes(c.cabinet_id));
  if (unmapped.length > 0) throw new Error(`ParlGov cabinets not in parlgov_cabinet_map.csv: ${unmapped.map((c) => `${c.cabinet_id} ${c.cabinet_name}`).join(", ")}`);
  const twice = used.filter((id, i) => used.indexOf(id) !== i);
  if (twice.length > 0) throw new Error(`ParlGov cabinets mapped more than once: ${twice.join(", ")}`);
  for (const m of map) if (!rowsByKey.has(m.cabinet_key)) throw new Error(`parlgov_cabinet_map.csv: unknown cabinet ${m.cabinet_key}`);
  for (const p of manual) if (!rowsByKey.has(p.cabinet_key)) throw new Error(`cabinet_parties_manual.csv: unknown cabinet ${p.cabinet_key}`);

  const records = cabinetTerms(cabinetsCsv, cabinetYears).map((term): RegisterEntry => {
    const row = rowsByKey.get(term.key)!;
    const rows = map.filter((m) => m.cabinet_key === term.key);
    const statuses = new Set(rows.map((m) => m.party_data));
    if (statuses.size !== 1) throw new Error(`${term.key}: needs exactly one party-data status in parlgov_cabinet_map.csv, found ${[...statuses].join(", ") || "none"}`);
    const status = [...statuses][0]!;
    const { citation, detail } = citationOf(row);
    const base = {
      cabinet_key: term.key,
      prime_minister: term.primeMinister,
      formation_date: term.formationDate,
      end_date: term.endDate,
      days_total: term.daysTotal,
      formation_tier: row["tier"] as RegisterEntry["formation_tier"],
      citation,
      citation_detail: detail,
    };

    if (status === "none") {
      if (rows.length !== 1) throw new Error(`${term.key}: a "none" entry must be a single row`);
      if (manual.some((p) => p.cabinet_key === term.key)) throw new Error(`${term.key}: "none" in the map but has manual party records`);
      return { ...base, party_data: "none", no_party_data_reason: rows[0]!.note, segments: [] };
    }

    if (status === "manual") {
      const parties = manual.filter((p) => p.cabinet_key === term.key);
      if (parties.length === 0) throw new Error(`${term.key}: "manual" in the map but no rows in cabinet_parties_manual.csv`);
      const totals = new Set(parties.map((p) => p.election_seats_total));
      const total = totals.size === 1 ? [...totals][0]! : null;
      const share = seatShare(parties, total);
      return {
        ...base,
        party_data: "manual",
        segments: [
          {
            start: term.formationDate,
            start_source: "cabinets.csv",
            parlgov_cabinet_id: null,
            parlgov_cabinet_name: null,
            parties: orderParties(
              parties.map((p) => ({ party_name_short: p.party_name_short, party_name_english: p.party_name_english, seats: p.seats })),
              share.seat_share_pct !== null,
            ),
            election_seats_total: total,
            ...share,
            party_source: [...new Set(parties.map((p) => p.source))].join(" "),
            party_source_tier: parties[0]!.source_tier,
          },
        ],
      };
    }

    // ParlGov: one segment per mapped ParlGov cabinet, in start order; the first starts on our formation date.
    const segments = rows
      .sort((a, b) => a.segment_start.localeCompare(b.segment_start))
      .map((m): RegisterSegment => {
        const pg = parlgovById.get(m.parlgov_cabinet_id!);
        if (!pg) throw new Error(`${term.key}: ParlGov cabinet ${m.parlgov_cabinet_id} not in ${PARLGOV_CABINETS_FILE}`);
        if (pg.cabinet_name !== m.parlgov_cabinet_name) {
          throw new Error(`${term.key}: map names ParlGov ${pg.cabinet_id} "${m.parlgov_cabinet_name}", ParlGov has "${pg.cabinet_name}"`);
        }
        if (m.segment_start_source === "parlgov" && m.segment_start !== pg.start_date) {
          throw new Error(`${term.key}: segment start ${m.segment_start} is marked parlgov but ParlGov ${pg.cabinet_id} starts ${pg.start_date}`);
        }
        const totals = new Set(pg.parties.map((p) => p.election_seats_total));
        if (totals.size !== 1) throw new Error(`ParlGov ${pg.cabinet_id}: parties disagree on election_seats_total`);
        const total = [...totals][0]!;
        const fix = corrections.filter((c) => c.cabinet_key === term.key && c.parlgov_cabinet_id === pg.cabinet_id);
        if (fix.length > 0) {
          // A hand correction replaces ParlGov's party list for this ParlGov cabinet only.
          if (fix.some((c) => c.election_seats_total !== total)) {
            throw new Error(`${term.key}: correction's election_seats_total differs from ParlGov ${pg.cabinet_id}'s ${total}`);
          }
          const share = seatShare(fix, total);
          return {
            start: m.segment_start,
            start_source: m.segment_start_source,
            parlgov_cabinet_id: pg.cabinet_id,
            parlgov_cabinet_name: pg.cabinet_name,
            parties: orderParties(
              fix.map((p) => ({ party_name_short: p.party_name_short, party_name_english: p.party_name_english, seats: p.seats })),
              share.seat_share_pct !== null,
            ),
            election_seats_total: total,
            ...share,
            party_source: `ParlGov cabinet ${pg.cabinet_id} (${pg.cabinet_name}), corrected by hand: ${[...new Set(fix.map((p) => p.source))].join(" ")}`,
            party_source_tier: fix[0]!.source_tier,
            correction_note: [...new Set(fix.map((p) => p.note))].join(" "),
          };
        }
        const share = seatShare(pg.parties, total);
        return {
          start: m.segment_start,
          start_source: m.segment_start_source,
          parlgov_cabinet_id: pg.cabinet_id,
          parlgov_cabinet_name: pg.cabinet_name,
          parties: orderParties(
            pg.parties.map((p) => ({ party_name_short: p.party_name_short, party_name_english: p.party_name_english, seats: p.seats })),
            share.seat_share_pct !== null,
          ),
          election_seats_total: total,
          ...share,
          party_source: `ParlGov cabinet ${pg.cabinet_id} (${pg.cabinet_name})`,
        };
      });
    if (segments[0]!.start !== term.formationDate || segments[0]!.start_source !== "cabinets.csv") {
      throw new Error(`${term.key}: first segment must start on the formation date ${term.formationDate} (source cabinets.csv)`);
    }
    for (const s of segments.slice(1)) {
      if (s.start <= term.formationDate || (term.endDate !== null && s.start > term.endDate)) {
        throw new Error(`${term.key}: segment start ${s.start} is outside the cabinet's term`);
      }
    }
    return { ...base, party_data: "parlgov", segments };
  });
  return { as_of: cabinetYears.as_of, records };
}

/** Reads every input from disk and builds the register (used by the compute script and the build check). */
export async function registerFromDisk(): Promise<CabinetRegisterFile> {
  return buildRegister({
    cabinetsCsv: await readFile(join(MANUAL_DIR, "cabinets.csv"), "utf-8"),
    cabinetYears: JSON.parse(await readFile(CABINET_YEARS_FILE, "utf-8")) as CabinetYearsFile,
    parlgov: JSON.parse(await readFile(PARLGOV_CABINETS_FILE, "utf-8")) as ParlGovCabinet[],
    mapCsv: await readFile(join(MANUAL_DIR, "parlgov_cabinet_map.csv"), "utf-8"),
    manualCsv: await readFile(join(MANUAL_DIR, "cabinet_parties_manual.csv"), "utf-8"),
  });
}

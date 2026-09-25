import type { ReactNode } from "react";
import type { Cabinet, RegisterEntry, RegisterSegment } from "../lib/data.ts";
import { fixed1, whole } from "../lib/format.ts";
import { Caption, Na, Note, TableTitle } from "./parts.tsx";
import { Th } from "./Th.tsx";

const TIER_LABELS: Record<RegisterEntry["formation_tier"], string> = {
  official: "Official",
  stated: "Stated",
  derived: "Derived",
};

/** A lettered footnote reference that links to its note below the table (plain anchors, no script). */
function Ref({ id, letter }: { id: string; letter: string }) {
  return (
    <sup>
      <a href={`#${id}`} className="text-[var(--accent)] no-underline">
        {letter}
      </a>
    </sup>
  );
}

/** Below this share (as displayed, one decimal) a cabinet is labelled a minority government. */
const MAJORITY_PCT = 50;

function PartiesCell({ segment, names }: { segment: RegisterSegment; names: Map<string, string> }) {
  const code = segment.parlgov_cabinet_id === null ? "code" : "ParlGov code";
  const title = segment.parties
    .map(
      (p) =>
        `${names.get(p.party_name_short) ?? p.party_name_short}: ${code} ${p.party_name_short}, ${p.party_name_english}` +
        (p.seats === null ? "" : ` (${p.seats} seats)`),
    )
    .join("; ");
  return (
    <td title={title} data-cell="parties">
      {segment.parties.map((p) => names.get(p.party_name_short) ?? p.party_name_short).join("–")}
    </td>
  );
}

function SeatShareCell({ segment, noteRef }: { segment: RegisterSegment; noteRef?: ReactNode }) {
  const title =
    segment.seat_share_pct === null
      ? (segment.seat_share_note ?? "Seats not recorded")
      : `${segment.coalition_seats} of ${segment.election_seats_total} seats`;
  const shown = segment.seat_share_pct === null ? null : fixed1(segment.seat_share_pct);
  return (
    <td className="num" title={title} data-cell="seat-share">
      {shown === null ? "" : `${shown}%`}
      {shown !== null && Number(shown) < MAJORITY_PCT && (
        <span className="ml-1 text-xs text-[var(--muted)]" data-cell="minority">
          minority
        </span>
      )}
      {noteRef}
    </td>
  );
}

export function CabinetsSection({
  register,
  cabinets,
  partyNames,
  asOf,
}: {
  register: RegisterEntry[];
  cabinets: Map<string, Cabinet>;
  /** ParlGov short code -> display name (party_display_names.csv). */
  partyNames: Map<string, string>;
  asOf: string;
}) {
  const partyLabel = (short: string) => partyNames.get(short) ?? short;
  // Lettered notes, in table order: why a cabinet has no party data, why a seat share is
  // withheld, and where manual party records come from.
  const notes: { id: string; letter: string; text: string }[] = [];
  const addNote = (text: string) => {
    const letter = String.fromCharCode(97 + notes.length);
    const id = `cabinets-note-${letter}`;
    notes.push({ id, letter, text });
    return <Ref id={id} letter={letter} />;
  };

  const rows = register.flatMap((r) => {
    const cab = cabinets.get(r.cabinet_key);
    if (!cab) throw new Error(`cabinets.csv has no ${r.cabinet_key}`);
    const [first, ...later] = r.segments;
    const name = cab.displayName;
    const partyRef =
      r.party_data === "none"
        ? addNote(`${name}: ${r.no_party_data_reason}`)
        : r.party_data === "manual" && first
          ? addNote(`${name}: parties from a hand-maintained record. ${first.party_source}`)
          : null;
    const shareRef = (s: RegisterSegment) =>
      s.seat_share_note
        ? addNote(`${name}: ${s.seat_share_note}`)
        : s.correction_note
          ? addNote(`${name}: parties and seats corrected by hand. ${s.correction_note} Source: ${s.party_source}`)
          : undefined;

    const main = (
      <tr key={r.cabinet_key} data-cabinet={r.cabinet_key}>
        <th scope="row" className="sticky-col font-normal" title={cab.fullName}>
          {name}
        </th>
        <td>{r.prime_minister}</td>
        {first ? (
          <PartiesCell segment={first} names={partyNames} />
        ) : (
          <td data-cell="parties">
            <Na title={r.no_party_data_reason} />
            {partyRef}
          </td>
        )}
        {first ? <SeatShareCell segment={first} noteRef={shareRef(first)} /> : <td className="num" data-cell="seat-share" />}
        <td data-cell="formed">{r.formation_date}</td>
        <td data-cell="ended">{r.end_date ?? ""}</td>
        <td className="num" data-cell="days">
          {whole(r.days_total)}
        </td>
        <td title={r.citation_detail} data-cell="source" className="min-w-[22em] !whitespace-normal">
          <span className="text-[var(--muted)]">{TIER_LABELS[r.formation_tier]}:</span> {r.citation}
          {r.party_data === "manual" ? partyRef : null}
        </td>
      </tr>
    );

    const segmentRows = later.map((s, i) => {
      const prev = i === 0 ? first! : later[i - 1]!;
      const names = (seg: RegisterSegment) => new Set(seg.parties.map((p) => p.party_name_short));
      const left = [...names(prev)].filter((p) => !names(s).has(p)).map(partyLabel);
      const joined = [...names(s)].filter((p) => !names(prev).has(p)).map(partyLabel);
      const change = [left.length ? `${left.join(", ")} left` : "", joined.length ? `${joined.join(", ")} joined` : ""].filter(Boolean).join("; ");
      return (
        <tr key={`${r.cabinet_key}-${s.start}`} data-segment-of={r.cabinet_key} className="text-[var(--muted)]">
          <th scope="row" className="sticky-col pl-5 font-normal">
            ↳ from {s.start}
          </th>
          <td>{change ? `Coalition change: ${change}` : "Coalition change"}</td>
          <PartiesCell segment={s} names={partyNames} />
          <SeatShareCell segment={s} noteRef={shareRef(s)} />
          <td data-cell="formed">{s.start}</td>
          <td />
          <td />
          <td data-cell="source">
            {s.party_source}
            {s.start_source === "parlgov" ? "; date: ParlGov" : ""}
          </td>
        </tr>
      );
    });
    return [main, ...segmentRows];
  });

  return (
    <div>
      <TableTitle first>Cabinets since 1990</TableTitle>
      <Caption>
        Governing parties from ParlGov (development version), matched to our cabinets by hand; dates from the formation sources below. Days
        as of {asOf}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="cabinets-register">
          <thead>
            <tr>
              <Th id="cr-cabinet" tip="The cabinet; hover a name for the full title." className="sticky-col">
                Cabinet
              </Th>
              <Th id="cr-pm" tip="The prime minister who led the cabinet.">
                PM
              </Th>
              <Th
                id="cr-parties"
                tip="The governing parties, largest first by seats; hover for ParlGov's code, the full English name and seats."
              >
                Parties
              </Th>
              <Th
                id="cr-share"
                tip="Seats held by the governing parties after the parliamentary election preceding the cabinet, as a share of all seats; later changes in party strength are not reflected. Below 50.0%: minority."
                className="num"
              >
                Seat share at election
              </Th>
              <Th id="cr-formed" tip="The day the cabinet was formed, when its ministers were appointed (ISO date).">
                Formed
              </Th>
              <Th id="cr-ended" tip="The day before the next cabinet was formed (ISO date); empty while in office.">
                Ended
              </Th>
              <Th id="cr-days" tip="Days in office counted from 1990-01-01, through the cabinet days' as-of date." className="num">
                Days
              </Th>
              <Th
                id="cr-source"
                tip="Where the formation date comes from: official (the President's decision in Magyar Közlöny), stated (a Wikipedia sentence) or derived (inferred from ministers' start dates). Hover for the quoted text."
                align="right"
              >
                Source
              </Th>
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
      <Note>
        Our cabinets change only when ministers are newly appointed; ParlGov also starts a new cabinet when the coalition changes. Where it
        does, the later composition is shown as an indented row (↳) with its ParlGov source. Days count only days from 1990-01-01, so the
        Németh cabinet (formed 1988) shows its days in 1990 only. &quot;—&quot;: no party data.
      </Note>
      {notes.map((n) => (
        <p key={n.id} id={n.id} className="mt-1 max-w-4xl text-xs leading-relaxed text-[var(--muted)]">
          <sup>{n.letter}</sup> {n.text}
        </p>
      ))}
    </div>
  );
}

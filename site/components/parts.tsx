/**
 * Table parts shared by the country tabs: markers, value cells and the cabinet columns.
 * Markers keep one meaning everywhere: ‡ unqualified, † reconstructed input, § source
 * notes (own or inherited), "—" no value.
 */
import type { ReactNode } from "react";
import type { Cabinet, CabinetLevelSummary, CabinetSummary, InheritedNotes, LevelVsPeers, ObservationRecord } from "../lib/data.ts";
import { MARK, fixed2, notesText, sign, signed } from "../lib/format.ts";
import { Th } from "./Th.tsx";

export function Mark({ kind, title }: { kind: keyof typeof MARK; title?: string }) {
  return (
    <span className="mark" title={title}>
      {" "}
      {MARK[kind]}
    </span>
  );
}

export function Na({ title }: { title?: string }) {
  return (
    <span className="na" title={title}>
      —
    </span>
  );
}

/**
 * A signed number. Green/red by default (above/below the peers is good/bad); `neutral`
 * for indicators where higher is not simply better (debt, spending, inflation, ...).
 */
export function Signed({ n, format = signed, neutral = false }: { n: number; format?: (n: number) => string; neutral?: boolean }) {
  return <span className={neutral ? undefined : sign(n)}>{format(n)}</span>;
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-1.5 max-w-4xl text-xs leading-relaxed text-[var(--muted)]">{children}</p>;
}

/** A table's title within a page section (the section itself has the h2). */
export function TableTitle({ children, first = false }: { children: ReactNode; first?: boolean }) {
  return <h3 className={`mb-1 text-base font-bold${first ? "" : " mt-8"}`}>{children}</h3>;
}

export function Caption({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-xs text-[var(--muted)]">{children}</p>;
}

/** "§ <label>: a. b." when there are notes; nothing otherwise. */
export function NotesList({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <Note>
      {MARK.notes} {label}: {items.join(" ")}
    </Note>
  );
}

/** Cabinets in office in a year, compact names joined, full names in the tooltip. Empty before cabinet records begin. */
export function CabinetCell({ keys, cabinets }: { keys: string[]; cabinets: Map<string, Cabinet> }) {
  const cs = keys.map((k) => {
    const c = cabinets.get(k);
    if (!c) throw new Error(`cabinets.csv has no ${k}`);
    return c;
  });
  return <td title={cs.map((c) => c.fullName).join(" / ") || undefined}>{cs.map((c) => c.displayName).join(" / ")}</td>;
}

export function YearHead({ id }: { id: string }) {
  return (
    <Th id={`${id}-year`} tip="Calendar year of the observation." className="sticky-col">
      Year
    </Th>
  );
}

export function CabinetHead({ id }: { id: string }) {
  return (
    <Th id={`${id}-cabinet`} tip="The cabinet or cabinets in office during the year; hover a name for the full title.">
      Cabinet
    </Th>
  );
}

export function YearCell({ year }: { year: number }) {
  return (
    <th scope="row" className="sticky-col font-normal">
      {year}
    </th>
  );
}

/** A raw value cell: § when the source record carries a footnote, or when `inherited` names one from an input. */
export function RawCell({
  col,
  record,
  format,
  inherited = [],
}: {
  col: string;
  record: ObservationRecord | undefined;
  format: (v: number) => ReactNode;
  inherited?: string[];
}) {
  const notes = [...(record?.notes ?? []).map((n) => n.text), ...inherited];
  return (
    <td className="num" data-cell={col}>
      {record ? (
        <>
          {format(record.value)}
          {notes.length > 0 && <Mark kind="notes" title={notes.join(" ")} />}
        </>
      ) : (
        <Na />
      )}
    </td>
  );
}

/** Source footnotes of raw records, one list item per note: "2018 HU gross earnings: <text verbatim>". */
export function rawNotes(year: number, own: string, series: [string, Map<number, ObservationRecord>][]): string[] {
  return series.flatMap(([label, s]) => (s.get(year)?.notes ?? []).map((n) => `${year} ${own} ${label}: ${n.text}`));
}

/** A value from a computed record, with † and § from the record. */
export function ComputedCell({
  col,
  value,
  record,
  label,
  year,
  bold = false,
}: {
  col: string;
  value: ReactNode;
  record: { flags: string[]; notes_inherited?: InheritedNotes[] } | undefined;
  /** The statistic's own indicator, for the notes tooltip. */
  label: string;
  /** Set when the record's inputs are all from this one year (level records). */
  year?: number;
  bold?: boolean;
}) {
  return (
    <td className={`num${bold ? " font-semibold" : ""}`} data-cell={col}>
      {record ? (
        <>
          {value}
          {record.flags.includes("reconstructed") && <Mark kind="reconstructed" title="reconstructed input" />}
          {record.notes_inherited && (
            <Mark kind="notes" title={`Inherited source notes: ${notesText(record.notes_inherited, label, year)}`} />
          )}
        </>
      ) : (
        <Na />
      )}
    </td>
  );
}

/** A level index cell (two decimals, no sign). */
export function LevelIndexCell({ col, record, label }: { col: string; record: LevelVsPeers | undefined; label: string }) {
  return <ComputedCell col={col} value={record ? fixed2(record.index) : null} record={record} label={label} year={record?.year} />;
}

// ---- cabinet tables ----------------------------------------------------------------

export function CabinetTableHead({ id }: { id: string }) {
  return (
    <>
      <Th id={`${id}-cabinet`} tip="The cabinet; hover a name for the full title." className="sticky-col">
        Cabinet
      </Th>
      <Th id={`${id}-pm`} tip="The prime minister who led the cabinet.">
        PM
      </Th>
      <Th id={`${id}-from`} tip="The day the cabinet was formed, when its ministers were appointed.">
        From
      </Th>
      <Th id={`${id}-to`} tip="The day before the next cabinet was formed.">
        To
      </Th>
    </>
  );
}

/** Cabinet | PM | From | To, from the growth summary record (which carries the dates) or the cabinet list. */
export function CabinetInfoCells({
  cabinet,
  from,
  to,
}: {
  cabinet: Cabinet;
  from: string;
  to: string | null;
}) {
  return (
    <>
      <th scope="row" className="sticky-col font-normal" title={cabinet.fullName}>
        {cabinet.displayName}
      </th>
      <td>{cabinet.primeMinister}</td>
      <td>{from}</td>
      <td>{to ?? "in office"}</td>
    </>
  );
}

/** A provisional average vs peers (growth cabinet summary), under one lag. */
export function GrowthAvgCell({
  col,
  avg,
  summary,
  daysTotal,
  label,
  extraTitle,
  neutral = false,
}: {
  col: string;
  avg: number | null;
  /** Plain colour instead of green/red (no better or worse direction); see Signed. */
  neutral?: boolean;
  summary: Pick<CabinetSummary, "flags" | "qualified" | "days_covered" | "notes_inherited">;
  daysTotal: number;
  label: string;
  extraTitle?: string;
}) {
  const { flags, qualified, days_covered: daysCovered, notes_inherited: notes } = summary;
  const title =
    `${daysCovered} of ${daysTotal} days covered` +
    (notes ? `. Inherited source notes: ${notesText(notes, label)}` : "") +
    (extraTitle ? `. ${extraTitle}` : "");
  if (avg === null)
    return (
      <td className="num" data-cell={col}>
        <Na title={title} />
      </td>
    );
  return (
    <td className={`num${qualified ? "" : " unq"}`} title={title} data-cell={col}>
      <Signed n={avg} neutral={neutral} />
      {!qualified && <Mark kind="unqualified" />}
      {flags.includes("reconstructed") && <Mark kind="reconstructed" />}
      {notes && <Mark kind="notes" />}
    </td>
  );
}

export type LevelLags = { lag0: CabinetLevelSummary; lag1: CabinetLevelSummary };

/** cabinet key -> its lag-0 and lag-1 level summary records. */
export function levelLagsByCabinet(records: CabinetLevelSummary[]): Map<string, LevelLags> {
  const partial = new Map<string, Partial<LevelLags>>();
  for (const r of records) {
    const e = partial.get(r.cabinet_key) ?? {};
    if (r.lag === 0) e.lag0 = r;
    if (r.lag === 1) e.lag1 = r;
    partial.set(r.cabinet_key, e);
  }
  const out = new Map<string, LevelLags>();
  for (const [k, e] of partial) {
    if (!e.lag0 || !e.lag1) throw new Error(`Level summary for ${k} lacks a lag`);
    out.set(k, { lag0: e.lag0, lag1: e.lag1 });
  }
  return out;
}

const levelText = (r: CabinetLevelSummary) =>
  `${r.entry_index === null ? "—" : fixed2(r.entry_index)} → ${r.exit_index === null ? "—" : fixed2(r.exit_index)} (${
    r.change === null ? "—" : signed(r.change)
  })`;

/**
 * "entry → exit (change)" under lag 0, with lag 1 and the years in the tooltip. The
 * entry, exit and change carry data-cell `<col>-entry`, `<col>-exit`, `<col>-change`.
 */
export function LevelEntryExitCell({ col, lags }: { col: string; lags: LevelLags | undefined }) {
  if (!lags) throw new Error(`No level summary for cell ${col}`);
  const { lag0, lag1 } = lags;
  const lag1Marks = (lag1.flags.includes("reconstructed") ? ` ${MARK.reconstructed}` : "") + (lag1.notes_inherited ? ` ${MARK.notes}` : "");
  const title =
    lag0.majority_years.length === 0
      ? "no majority year"
      : `t: ${lag0.entry_year} → ${lag0.exit_year}; t+1: ${lag1.entry_year} → ${lag1.exit_year}: ${levelText(lag1)}${lag1Marks}`;
  return (
    <td className={`num${lag0.qualified ? "" : " unq"}`} title={title} data-cell={col}>
      {lag0.majority_years.length === 0 ? (
        <Na />
      ) : (
        <>
          <span data-cell={`${col}-entry`}>{lag0.entry_index === null ? "—" : fixed2(lag0.entry_index)}</span>
          {" → "}
          <span data-cell={`${col}-exit`}>{lag0.exit_index === null ? "—" : fixed2(lag0.exit_index)}</span> (
          <span data-cell={`${col}-change`}>{lag0.change === null ? <Na /> : <Signed n={lag0.change} />}</span>)
          {!lag0.qualified && <Mark kind="unqualified" />}
          {lag0.flags.includes("reconstructed") && <Mark kind="reconstructed" />}
          {lag0.notes_inherited && <Mark kind="notes" />}
        </>
      )}
    </td>
  );
}

/** The cabinet-table note on the growth rules (t and t+1). */
export function GrowthRuleNote({ peerGroup }: { peerGroup: string }) {
  return (
    <Note>
      Growth columns. The same-year rule (t) assumes a cabinet&apos;s record is best reflected in the years it governed: each day in office
      in a year is weighted by that year&apos;s Diff. The following-year rule (t+1) assumes policy works with a lag: each day in office in a
      year is weighted by the next year&apos;s Diff. Neither rule is presented as the correct one; both are shown side by side. Every value is
      a provisional average vs {peerGroup}: the day-weighted mean of the yearly Diff, counting only days whose Diff year has a value. Hover
      over a value to see how many of the cabinet&apos;s days since 1990-01-01 it covers. The averages are descriptive, not causal, and are
      not the final cumulative statistic, which is not yet specified.
    </Note>
  );
}

/** The cabinet-table note on the level-difference rules (t and t+1). */
export function DiffRuleNote({ peerGroup }: { peerGroup: string }) {
  return (
    <Note>
      Gap columns. Each value is the day-weighted mean of the yearly gap to the {peerGroup} average, in percentage points: under the same-year
      rule (t) each day in office in a year is weighted by that year&apos;s gap; under the following-year rule (t+1), by the next year&apos;s gap
      (a year&apos;s spending follows the budget adopted the year before). Only days whose gap year has a value count; hover over a value to see
      how many of the cabinet&apos;s days since 1990-01-01 it covers. The averages are descriptive, not causal.
    </Note>
  );
}

/** The cabinet-table note on the majority-year rule and chaining. */
export function LevelRuleNote({ own, asOf }: { own: string; asOf: string }) {
  return (
    <Note>
      Level columns. Each year belongs to the cabinet in office for most of its days; a cabinet&apos;s entry index is {own}&apos;s level
      index in the year before its first such year and its exit index is the one in its last, so each cabinet enters where the previous one
      left and the changes (in index points) add up over the whole period. Hover for the t+1 rule (both years one later) and the years used.
      The current year&apos;s majority depends on the days counted so far (as of {asOf}).
    </Note>
  );
}

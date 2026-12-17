import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetYears, EurostatRate } from "../lib/data.ts";
import { COUNTRY_SHORT, MARK, fixed1, notesText } from "../lib/format.ts";
import {
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  ComputedCell,
  GrowthAvgCell,
  Na,
  Note,
  NotesList,
  Signed,
  TableTitle,
  YearCell,
  YearHead,
} from "./parts.tsx";
import { Th } from "./Th.tsx";

/** The cabinet-table note on the gap rules (t and t+1), for gaps in percentage points or points. */
export function GapRuleNote({ peerGroup, unit = "percentage points" }: { peerGroup: string; unit?: string }) {
  return (
    <Note>
      Gap columns. Each value is the day-weighted mean of the yearly gap to the {peerGroup} average, in {unit}: under the same-year rule
      (t) each day in office in a year is weighted by that year&apos;s gap; under the following-year rule (t+1), by the next
      year&apos;s gap, which allows for outcomes following policy with a lag. Neither rule is presented as the correct one. Only days whose
      gap year has a value count; hover over a value to see how many of the cabinet&apos;s days since 1990-01-01 it covers. The averages
      are descriptive, not causal.
    </Note>
  );
}

/**
 * Unemployment and employment rates (Eurostat, Labour Force Survey) vs the peer group: the
 * current series and the earlier series side by side, then by cabinet. Unemployment gaps
 * are shown without green/red (a higher rate is not simply "better" or "worse" for a
 * comparison of levels); employment gaps use the site's usual colours (higher = green).
 */
export function LabourRates({
  unemployment,
  employment,
  cabinets,
  cabinetYears,
  peerGroup,
  country,
}: {
  unemployment: EurostatRate;
  employment: EurostatRate;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const pg = peerGroup.key;
  const peers = peerGroup.members.filter((m) => m !== country).map((p) => COUNTRY_SHORT[p] ?? p);
  const cur = (r: EurostatRate) => new Map(r.current.records.map((x) => [x.year, x]));
  const prev = (r: EurostatRate) => new Map((r.previous?.records ?? []).map((x) => [x.year, x]));
  const u = { cur: cur(unemployment), prev: prev(unemployment) };
  const e = { cur: cur(employment), prev: prev(employment) };
  const years = [...new Set([...u.cur.keys(), ...u.prev.keys(), ...e.cur.keys(), ...e.prev.keys()])].sort((a, b) => a - b);
  const uSeries = `${unemployment.current.series} / ${unemployment.previous?.series}`;
  const vintages = [
    ...new Set([...unemployment.current.records, ...(unemployment.previous?.records ?? []), ...employment.current.records, ...(employment.previous?.records ?? [])].map((r) => r.vintage)),
  ].sort();

  const notes = years.flatMap((year) =>
    (
      [
        ["unemployment", "current", u.cur],
        ["unemployment", "earlier series", u.prev],
        ["employment", "current", e.cur],
        ["employment", "earlier series", e.prev],
      ] as const
    ).flatMap(([what, which, rows]) => {
      const r = rows.get(year);
      return r?.notes_inherited ? [`${year} ${what} (${which}): ${notesText(r.notes_inherited, `${what} rate`, year)}.`] : [];
    }),
  );

  const cab = (d: EurostatRate["current"] | undefined) => new Map((d?.byCabinet.records ?? []).map((c) => [c.cabinet_key, c]));
  const uc = cab(unemployment.current);
  const up = cab(unemployment.previous);
  const ec = cab(employment.current);
  const ep = cab(employment.previous);
  const cabinetNotes = unemployment.current.byCabinet.records.flatMap((c) => {
    const name = cabinets.get(c.cabinet_key)?.displayName ?? c.cabinet_key;
    const entries: [string, typeof c | undefined, string][] = [
      ["unemployment", uc.get(c.cabinet_key), "unemployment rate"],
      ["unemployment, earlier series", up.get(c.cabinet_key), "unemployment rate"],
      ["employment", ec.get(c.cabinet_key), "employment rate"],
      ["employment, earlier series", ep.get(c.cabinet_key), "employment rate"],
    ];
    return entries.flatMap(([what, r, label]) => [
      ...(r?.notes_inherited ? [`${name}, ${what} t: ${notesText(r.notes_inherited, label)}.`] : []),
      ...(r?.lag1.notes_inherited ? [`${name}, ${what} t+1: ${notesText(r.lag1.notes_inherited, label)}.`] : []),
    ]);
  });

  const cell = (col: string, v: number | undefined, fmt: (n: number) => string) => (
    <td className="num" data-cell={col}>
      {v === undefined ? <Na /> : fmt(v)}
    </td>
  );

  return (
    <div>
      <TableTitle>Unemployment and employment vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members ({peers.join(", ")}). Eurostat Labour Force Survey, annual:
        unemployment rate (aged 15–74, % of the labour force) and employment rate (aged 20–64, % of the population). Each rate has two
        series that overlap in 2009–2020 with different values: the current dataset ({unemployment.current.series},{" "}
        {employment.current.series}; 2009 onwards) and the earlier one ({unemployment.previous?.series}, {employment.previous?.series};
        1998–2020, previous methodology). They are shown side by side and never joined. Vintage {vintages.join(", ")}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="labour-rates-advanced">
          <thead>
            <tr>
              <YearHead id="lr" />
              <Th id="lr-u" tip={`${own}'s unemployment rate, aged 15–74, % of the labour force (current series).`} className="num">
                Unemployment {own}
              </Th>
              <Th id="lr-u-avg" tip={`The unweighted mean unemployment rate of the other ${pg} members (current series).`} className="num">
                {pg} avg
              </Th>
              <Th
                id="lr-u-diff"
                tip={`${own}'s unemployment rate minus the ${pg} average, in percentage points (current series). Not coloured: a higher rate is not scored as better or worse here.`}
                className="num"
              >
                Gap (pp)
              </Th>
              <Th
                id="lr-u-hdiff"
                tip={`The same gap from the earlier series (${unemployment.previous?.series}, 1998–2020, previous methodology).`}
                className="num"
              >
                Gap, earlier series (pp)
              </Th>
              <Th id="lr-e" tip={`${own}'s employment rate, aged 20–64, % of the population (current series).`} className="num">
                Employment {own}
              </Th>
              <Th id="lr-e-avg" tip={`The unweighted mean employment rate of the other ${pg} members (current series).`} className="num">
                {pg} avg
              </Th>
              <Th
                id="lr-e-diff"
                tip={`${own}'s employment rate minus the ${pg} average, in percentage points (current series). Green above the average, red below.`}
                className="num"
              >
                Gap (pp)
              </Th>
              <Th
                id="lr-e-hdiff"
                tip={`The same gap from the earlier series (${employment.previous?.series}, 1998–2020, previous methodology).`}
                className="num"
                align="right"
              >
                Gap, earlier series (pp)
              </Th>
            </tr>
          </thead>
          <tbody>
            {years.map((year) => {
              const [uc1, up1, ec1, ep1] = [u.cur.get(year), u.prev.get(year), e.cur.get(year), e.prev.get(year)];
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  {cell("lr-u", uc1?.own_value, fixed1)}
                  {cell("lr-u-avg", uc1?.peer_avg, fixed1)}
                  <ComputedCell col="nt-lr-u-diff" value={uc1 ? <Signed n={uc1.diff_pp} /> : null} record={uc1} label="unemployment rate" year={year} bold />
                  <ComputedCell col="nt-lr-u-hdiff" value={up1 ? <Signed n={up1.diff_pp} /> : null} record={up1} label="unemployment rate" year={year} />
                  {cell("lr-e", ec1?.own_value, fixed1)}
                  {cell("lr-e-avg", ec1?.peer_avg, fixed1)}
                  <ComputedCell col="lr-e-diff" value={ec1 ? <Signed n={ec1.diff_pp} /> : null} record={ec1} label="employment rate" year={year} bold />
                  <ComputedCell col="lr-e-hdiff" value={ep1 ? <Signed n={ep1.diff_pp} /> : null} record={ep1} label="employment rate" year={year} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        &quot;—&quot;: no value for {own} or a peer in that series. Series: {uSeries} (unemployment). The survey was revised in 2021 and
        Eurostat flags breaks in time series (§).
      </Note>
      <NotesList label="Inherited source notes" items={notes} />

      <TableTitle>Unemployment and employment vs {pg}, by cabinet</TableTitle>
      <Caption>
        Day-weighted average gap to the {pg} average. Cabinet days as of {cabinetYears.asOf}. Current series from 2009; earlier series
        1998–2020.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="labour-rates-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="lrc" />
              {(
                [
                  ["nt-lrc-u-t", "Unemployment gap, t", "unemployment rate, current series, same-year rule", false],
                  ["nt-lrc-u-t1", "t+1", "unemployment rate, current series, following-year rule", false],
                  ["nt-lrc-u-ht", "Earlier series, t", "unemployment rate, earlier series, same-year rule", false],
                  ["nt-lrc-u-ht1", "t+1", "unemployment rate, earlier series, following-year rule", false],
                  ["lrc-e-t", "Employment gap, t", "employment rate, current series, same-year rule", false],
                  ["lrc-e-t1", "t+1", "employment rate, current series, following-year rule", false],
                  ["lrc-e-ht", "Earlier series, t", "employment rate, earlier series, same-year rule", false],
                  ["lrc-e-ht1", "t+1", "employment rate, earlier series, following-year rule", true],
                ] as const
              ).map(([id, title, what, right]) => (
                <Th key={id} id={id} tip={`Day-weighted average gap to the ${pg} average, in percentage points: ${what}.`} className="num" align={right ? "right" : "left"}>
                  {title}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {unemployment.current.byCabinet.records.map((c) => {
              const cabinet = cabinets.get(c.cabinet_key);
              if (!cabinet) throw new Error(`cabinets.csv has no ${c.cabinet_key}`);
              const k = c.cabinet_key;
              const cellFor = (col: string, r: typeof c | undefined, lag: 0 | 1, label: string) => {
                if (!r) throw new Error(`Rates cabinet summary lacks ${k}`);
                const s = lag === 0 ? r : r.lag1;
                return <GrowthAvgCell col={col} avg={s.provisional_avg_vs_v4} summary={s} daysTotal={r.days_total} label={label} />;
              };
              return (
                <tr key={k} data-cabinet={k}>
                  <CabinetInfoCells cabinet={cabinet} from={c.formation_date} to={c.end_date} />
                  {cellFor("nt-lrc-u-t", uc.get(k), 0, "unemployment rate")}
                  {cellFor("nt-lrc-u-t1", uc.get(k), 1, "unemployment rate")}
                  {cellFor("nt-lrc-u-ht", up.get(k), 0, "unemployment rate")}
                  {cellFor("nt-lrc-u-ht1", up.get(k), 1, "unemployment rate")}
                  {cellFor("lrc-e-t", ec.get(k), 0, "employment rate")}
                  {cellFor("lrc-e-t1", ec.get(k), 1, "employment rate")}
                  {cellFor("lrc-e-ht", ep.get(k), 0, "employment rate")}
                  {cellFor("lrc-e-ht1", ep.get(k), 1, "employment rate")}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <GapRuleNote peerGroup={pg} />
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered under the rule; shown for completeness, not comparable
        with full terms. &quot;—&quot;: no days covered. Unemployment gaps are not coloured; a negative employment gap means a lower employment rate than the {pg}.
      </Note>
      <NotesList label="Inherited source notes" items={cabinetNotes} />
    </div>
  );
}

import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetYears, DiffStatData, ObservationRecord, PublicFinanceData } from "../lib/data.ts";
import { COUNTRY_SHORT, INDICATOR_LABELS, MARK, fixed2, notesText } from "../lib/format.ts";
import {
  CabinetCell,
  CabinetHead,
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  ComputedCell,
  DiffRuleNote,
  GrowthAvgCell,
  Na,
  Note,
  NotesList,
  RawCell,
  Signed,
  TableTitle,
  YearCell,
  YearHead,
  rawNotes,
} from "./parts.tsx";
import { Th } from "./Th.tsx";

const label = (indicator: string) => INDICATOR_LABELS[indicator] ?? indicator;

/**
 * The four statistics, in column order. Colour: only net lending is coloured green/red
 * (a higher value is a smaller deficit, an unambiguous direction). Debt, revenue and
 * expenditure are shown in the plain text colour: whether more is better depends on
 * what the money does, which the data cannot say.
 */
const COLUMNS = [
  { key: "nl", data: (d: PublicFinanceData) => d.netLendingVsPeers, title: "Net lending", neutral: false },
  { key: "debt", data: (d: PublicFinanceData) => d.debtVsPeers, title: "Gross debt", neutral: true },
  { key: "rev", data: (d: PublicFinanceData) => d.revenueVsPeers, title: "Revenue", neutral: true },
  { key: "exp", data: (d: PublicFinanceData) => d.expenditureVsPeers, title: "Expenditure", neutral: true },
] as const;

export function PublicFinanceSection({
  data,
  cabinets,
  cabinetYears,
  peerGroup,
  country,
}: {
  data: PublicFinanceData;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const peers = peerGroup.members.filter((m) => m !== country);
  const pg = peerGroup.key;
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].sort().join(", ");

  // ---- Standard ----
  const rawLabels: [string, Map<number, ObservationRecord>][] = [
    [label("gg_net_lending_gdp"), data.netLending],
    [label("gg_gross_debt_gdp"), data.debt],
    [label("gg_revenue_gdp"), data.revenue],
    [label("gg_expenditure_gdp"), data.expenditure],
  ];
  const standardYears = [...new Set(rawLabels.flatMap(([, s]) => [...s.keys()]))].sort((a, b) => a - b);
  const sourceNotes = standardYears.flatMap((year) => rawNotes(year, own, rawLabels));

  // ---- Advanced ----
  const cols = COLUMNS.map((c) => {
    const stat: DiffStatData = c.data(data);
    return { ...c, stat, byYear: new Map(stat.records.map((r) => [r.year, r])) };
  });
  const advancedYears = [...new Set(cols.flatMap((c) => [...c.byYear.keys()]))].sort((a, b) => a - b);
  const inheritedNotes = advancedYears.flatMap((year) =>
    cols.flatMap((c) => {
      const r = c.byYear.get(year);
      return r?.notes_inherited ? [`${year}: ${notesText(r.notes_inherited, label(c.stat.indicator), year)}.`] : [];
    }),
  );

  // ---- by cabinet ----
  const cabinetRows = data.netLendingVsPeers.byCabinet.records;
  const byKey = (d: DiffStatData) => new Map(d.byCabinet.records.map((r) => [r.cabinet_key, r]));
  const cabCols = cols.map((c) => ({ ...c, byCabinet: byKey(c.stat) }));
  const cabinetNotes = cabinetRows.flatMap((c) => {
    const name = cabinets.get(c.cabinet_key)?.displayName ?? c.cabinet_key;
    return cabCols.flatMap((k) => {
      const r = k.byCabinet.get(c.cabinet_key);
      return [
        ...(r?.notes_inherited ? [`${name}, ${k.title.toLowerCase()} t: ${notesText(r.notes_inherited, label(k.stat.indicator))}.`] : []),
        ...(r?.lag1.notes_inherited ? [`${name}, ${k.title.toLowerCase()} t+1: ${notesText(r.lag1.notes_inherited, label(k.stat.indicator))}.`] : []),
      ];
    });
  });

  return (
    <div>
      <TableTitle first>Standard</TableTitle>
      <Caption>
        {own}&apos;s own values, general government, ESA 2010, % of GDP at current prices. AMECO (European Commission); vintage{" "}
        {vintageOf(rawLabels.flatMap(([, s]) => [...s.values()]))}. Actual outturns only; the Commission&apos;s forecasts are not shown.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="publicfinance-standard">
          <thead>
            <tr>
              <YearHead id="ps" />
              <CabinetHead id="ps" />
              <Th
                id="ps-nl"
                tip={`${own}'s general government net lending (+) or net borrowing (−) as a percentage of GDP: the budget balance, a negative value being the deficit.`}
                className="num"
              >
                Net lending (% GDP)
              </Th>
              <Th
                id="ps-debt"
                tip={`${own}'s general government consolidated gross debt (Maastricht definition) at the end of the year, as a percentage of GDP.`}
                className="num"
              >
                Gross debt (% GDP)
              </Th>
              <Th id="ps-rev" tip={`${own}'s total general government revenue as a percentage of GDP.`} className="num">
                Revenue (% GDP)
              </Th>
              <Th id="ps-exp" tip={`${own}'s total general government expenditure as a percentage of GDP.`} className="num" align="right">
                Expenditure (% GDP)
              </Th>
            </tr>
          </thead>
          <tbody>
            {standardYears.map((year) => (
              <tr key={year} data-year={year}>
                <YearCell year={year} />
                <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
                <RawCell col="ps-nl" record={data.netLending.get(year)} format={fixed2} />
                <RawCell col="ps-debt" record={data.debt.get(year)} format={fixed2} />
                <RawCell col="ps-rev" record={data.revenue.get(year)} format={fixed2} />
                <RawCell col="ps-exp" record={data.expenditure.get(year)} format={fixed2} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>
        Net lending is positive for a surplus and negative for a deficit; it equals revenue minus expenditure. Revenue and expenditure here
        include EU transfers. Debt is a year-end stock, the others are flows for the year. &quot;—&quot;: no value.
      </Note>
      <NotesList label="Source footnotes" items={sourceNotes} />

      <TableTitle>Advanced: vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members ({peers.map((p) => COUNTRY_SHORT[p] ?? p).join(", ")}), as a gap in
        percentage points of GDP. Vintage {vintageOf(cols.flatMap((c) => c.stat.records))}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="publicfinance-advanced">
          <thead>
            <tr>
              <YearHead id="pa" />
              {cols.map((c) => [
                <Th key={`${c.key}-own`} id={`pa-${c.key}`} tip={`${own}'s ${c.title.toLowerCase()}, % of GDP.`} className="num">
                  {c.title} {own}
                </Th>,
                <Th key={`${c.key}-avg`} id={`pa-${c.key}-avg`} tip={`The unweighted mean of the other ${pg} members, % of GDP.`} className="num">
                  {pg} avg
                </Th>,
                <Th
                  key={`${c.key}-diff`}
                  id={`pa-${c.key}-diff`}
                  tip={`${own}'s value minus the ${pg} average, in percentage points of GDP.${
                    c.key === "nl" ? " Positive: a smaller deficit (or larger surplus) than the average." : ""
                  }`}
                  className="num"
                  align={c.key === "exp" ? "right" : "left"}
                >
                  Gap (pp)
                </Th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {advancedYears.map((year) => (
              <tr key={year} data-year={year}>
                <YearCell year={year} />
                {cols.map((c) => {
                  const r = c.byYear.get(year);
                  return [
                    <td key={`${c.key}-own`} className="num" data-cell={`pa-${c.key}`}>
                      {r ? fixed2(r.own_value) : <Na />}
                    </td>,
                    <td key={`${c.key}-avg`} className="num" data-cell={`pa-${c.key}-avg`}>
                      {r ? fixed2(r.peer_avg) : <Na />}
                    </td>,
                    <ComputedCell
                      key={`${c.key}-diff`}
                      col={`pa-${c.key}-diff`}
                      value={r ? <Signed n={r.diff_pp} neutral={c.neutral} /> : null}
                      record={r}
                      label={label(c.stat.indicator)}
                      year={year}
                      bold
                    />,
                  ];
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>
        Colour: only the net lending gap is green (above the average, a smaller deficit) or red; a higher debt, revenue or expenditure share is
        not good or bad in itself, so those gaps are shown in plain text. &quot;—&quot;: no value for {own} or a peer.
      </Note>
      <NotesList label="Inherited source notes" items={inheritedNotes} />

      <TableTitle>Public finance vs {pg}, by cabinet</TableTitle>
      <Caption>Cabinet days as of {cabinetYears.asOf}. Public finance data begin in 1995.</Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="publicfinance-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="pc" />
              {cabCols.map((c) => [
                <Th
                  key={`${c.key}-t`}
                  id={`pc-${c.key}-t`}
                  tip={`${c.title} (% of GDP): day-weighted average gap to the ${pg} average, each day in office weighted by that year's gap, in percentage points.`}
                  className="num"
                >
                  {c.title} gap, t
                </Th>,
                <Th
                  key={`${c.key}-t1`}
                  id={`pc-${c.key}-t1`}
                  tip={`${c.title} (% of GDP): day-weighted average gap to the ${pg} average, each day in office weighted by the next year's gap, in percentage points.`}
                  className="num"
                  align={c.key === "exp" ? "right" : "left"}
                >
                  {c.title} gap, t+1
                </Th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {cabinetRows.map((c) => {
              const cab = cabinets.get(c.cabinet_key);
              if (!cab) throw new Error(`cabinets.csv has no ${c.cabinet_key}`);
              return (
                <tr key={c.cabinet_key} data-cabinet={c.cabinet_key}>
                  <CabinetInfoCells cabinet={cab} from={c.formation_date} to={c.end_date} />
                  {cabCols.map((k) => {
                    const r = k.byCabinet.get(c.cabinet_key);
                    if (!r) throw new Error(`Public finance cabinet summaries lack ${c.cabinet_key}`);
                    return [
                      <GrowthAvgCell
                        key={`${k.key}-t`}
                        col={`${k.key}-t`}
                        avg={r.provisional_avg_vs_v4}
                        summary={r}
                        daysTotal={r.days_total}
                        label={label(k.stat.indicator)}
                        neutral={k.neutral}
                      />,
                      <GrowthAvgCell
                        key={`${k.key}-t1`}
                        col={`${k.key}-t1`}
                        avg={r.lag1.provisional_avg_vs_v4}
                        summary={r.lag1}
                        daysTotal={r.days_total}
                        label={label(k.stat.indicator)}
                        neutral={k.neutral}
                      />,
                    ];
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <DiffRuleNote peerGroup={pg} />
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered under the gap rule; shown for completeness, not
        comparable with full terms. &quot;—&quot;: no days covered. A budget balance is set by several years&apos; policy and by the cycle, so
        a cabinet&apos;s average gap is descriptive, not a measure of its own effect.
      </Note>
      <NotesList label="Inherited source notes" items={cabinetNotes} />
    </div>
  );
}

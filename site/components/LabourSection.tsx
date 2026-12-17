import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetYears, GrowthStatData, LabourData, ObservationRecord } from "../lib/data.ts";
import { COUNTRY_SHORT, MARK, fixed1, fixed2, notesText, sign, signed, whole, yoyChange } from "../lib/format.ts";
import {
  CabinetCell,
  CabinetHead,
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  ComputedCell,
  GrowthAvgCell,
  GrowthRuleNote,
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
import { LabourRates } from "./LabourRates.tsx";
import { Th } from "./Th.tsx";

const LABEL = "real compensation per employee";

/** "3.1.0.0.RWCDC" -> "RWCDC" */
const shortSeries = (series: string) => series.split(".").pop() ?? series;

const DEFLATORS: Record<string, string> = {
  RWCDC: "deflated by the private consumption deflator",
  RWCDV: "deflated by the GDP deflator",
};

export function LabourSection({
  data,
  cabinets,
  cabinetYears,
  peerGroup,
  country,
}: {
  data: LabourData;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const pg = peerGroup.key;
  const [main, ...alternatives] = data.compensation as [GrowthStatData, ...GrowthStatData[]];
  const mainName = shortSeries(main.series);
  const byYear = (s: GrowthStatData) => new Map(s.records.map((g) => [g.year, g]));
  const mainByYear = byYear(main);
  const altByYear = alternatives.map((a) => ({ name: shortSeries(a.series), rows: byYear(a) }));

  // Standard: the KSH table's years (KSH starts 1992); AMECO columns show "—" before their series start.
  const standardYears = [...data.grossEarnings.keys()].sort((a, b) => a - b);
  const advancedYears = [...new Set([...mainByYear.keys(), ...altByYear.flatMap((a) => [...a.rows.keys()])])].sort((a, b) => a - b);

  const rawLabels: [string, Map<number, ObservationRecord>][] = [
    ["gross earnings (KSH)", data.grossEarnings],
    ["real earnings index (KSH)", data.realEarningsIndex],
    ["consumer price index (KSH)", data.cpiIndex],
    ["unemployment rate (Eurostat)", data.unemployment.currentRaw],
    ["employment rate (Eurostat)", data.employment.currentRaw],
    [`real compensation (AMECO ${mainName})`, data.realCompensation],
  ];
  const sourceNotes = standardYears.flatMap((year) => rawNotes(year, own, rawLabels));
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].join(", ");
  const inheritedNotes = advancedYears.flatMap((year) =>
    [{ name: mainName, rows: mainByYear }, ...altByYear].flatMap(({ name, rows }) => {
      const g = rows.get(year);
      return g?.notes_inherited ? [`${name} ${year} (inputs ${year - 1}–${year}): ${notesText(g.notes_inherited, LABEL)}.`] : [];
    }),
  );

  // Cabinet table: the default series in the cells; the others in the tooltip.
  const altCabinets = alternatives.map((a) => ({ name: shortSeries(a.series), byKey: new Map(a.byCabinet.records.map((r) => [r.cabinet_key, r])) }));
  const altTitle = (key: string, lag: 0 | 1) =>
    altCabinets
      .map(({ name, byKey }) => {
        const r = byKey.get(key);
        const avg = lag === 0 ? r?.provisional_avg_vs_v4 : r?.lag1.provisional_avg_vs_v4;
        return `${name}: ${avg === null || avg === undefined ? "—" : signed(avg)}`;
      })
      .join("; ");
  const cabinetNotes = main.byCabinet.records.flatMap((c) => {
    const name = cabinets.get(c.cabinet_key)?.displayName ?? c.cabinet_key;
    return [
      ...(c.notes_inherited ? [`${name}, t: ${notesText(c.notes_inherited, LABEL)}.`] : []),
      ...(c.lag1.notes_inherited ? [`${name}, t+1: ${notesText(c.lag1.notes_inherited, LABEL)}.`] : []),
    ];
  });
  const compYears = main.records.length > 0 ? `${main.records[0]!.year}–${main.records[main.records.length - 1]!.year}` : "";

  return (
    <div>
      <TableTitle first>Standard</TableTitle>
      <Caption>
        {own}&apos;s own values. KSH STADAT table 20.1.1.63, vintage {vintageOf([...data.grossEarnings.values()])}; AMECO series{" "}
        {mainName}, vintage {vintageOf([...data.realCompensation.values()])} (actual values only); Eurostat Labour Force Survey rates (
        {data.unemployment.current.series}, {data.employment.current.series}), vintage{" "}
        {vintageOf([...data.unemployment.currentRaw.values(), ...data.employment.currentRaw.values()])}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="labour-standard">
          <thead>
            <tr>
              <YearHead id="ls" />
              <CabinetHead id="ls" />
              <Th
                id="ls-gross"
                tip={`Average gross monthly earnings of full-time employees in ${own}, in forints (HUF) per person per month (KSH).`}
                className="num"
              >
                Gross monthly earnings (KSH, HUF)
              </Th>
              <Th
                id="ls-real"
                tip="Change in gross real earnings (gross earnings deflated by consumer prices) on the previous year, in per cent: KSH's index (previous year = 100) minus 100, as KSH publishes it. Covers only amounts paid out of wage costs (KSH footnote b)."
                className="num"
              >
                Real earnings change (KSH)
              </Th>
              <Th
                id="ls-cpi"
                tip="Change in consumer prices on the previous year, in per cent: KSH's consumer price index (previous year = 100) minus 100, as KSH publishes it."
                className="num"
              >
                Consumer prices change (KSH)
              </Th>
              <Th
                id="ls-unemp"
                tip={`${own}'s unemployment rate, aged 15–74, as a percentage of the labour force (Eurostat, Labour Force Survey; current series from 2009).`}
                className="num"
              >
                Unemployment rate (Eurostat)
              </Th>
              <Th
                id="ls-emp"
                tip={`${own}'s employment rate, aged 20–64, as a percentage of the population (Eurostat, Labour Force Survey; current series from 2009).`}
                className="num"
              >
                Employment rate (Eurostat)
              </Th>
              <Th
                id="ls-comp"
                tip={`${own}'s real compensation per employee, total economy, ${DEFLATORS[mainName] ?? ""}, as an index with 2020 = 100 (AMECO ${mainName}).`}
                className="num"
              >
                Real compensation (AMECO {mainName}, 2020 = 100)
              </Th>
              <Th
                id="ls-comp-growth"
                tip={`${own}'s real compensation per employee growth on the previous year, in per cent (AMECO ${mainName}).`}
                className="num"
                align="right"
              >
                Real compensation growth
              </Th>
              <Th
                id="ls-diff"
                tip={`${own}'s real compensation growth minus the unweighted mean growth of the other ${pg} members, in percentage points (AMECO ${mainName}).`}
                className="num"
                align="right"
              >
                Diff vs {pg} (pp)
              </Th>
            </tr>
          </thead>
          <tbody>
            {standardYears.map((year) => {
              const g = mainByYear.get(year);
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
                  <RawCell col="ls-gross" record={data.grossEarnings.get(year)} format={whole} />
                  <RawCell col="ls-real" record={data.realEarningsIndex.get(year)} format={(v) => <span className={sign(v - 100)}>{yoyChange(v)}</span>} />
                  <RawCell col="ls-cpi" record={data.cpiIndex.get(year)} format={yoyChange} />
                  <RawCell col="ls-unemp" record={data.unemployment.currentRaw.get(year)} format={fixed1} />
                  <RawCell col="ls-emp" record={data.employment.currentRaw.get(year)} format={fixed1} />
                  <RawCell col="ls-comp" record={data.realCompensation.get(year)} format={fixed2} />
                  <td className="num" data-cell="ls-comp-growth">
                    {g ? <Signed n={g.own_growth} /> : <Na />}
                  </td>
                  <ComputedCell col="ls-diff" value={g ? <Signed n={g.diff_pp} /> : null} record={g} label={LABEL} bold />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        KSH gross earnings: the KSH table draws a line above 2018 and above 2019 in the earnings level columns (&quot;data separated by a
        line have limited comparability&quot;), marked {MARK.notes}. From 2019 the data cover all employers; earlier years cover enterprises
        with at least 5 employees, all budgetary institutions and non-profits significant for employment. &quot;—&quot;: no value (AMECO
        real compensation starts in 1995, its growth vs {pg} in 1996; the Eurostat rates in this table start in 2009, see the earlier series below).
      </Note>
      <NotesList label="Source footnotes" items={sourceNotes} />

      <TableTitle>Advanced: real compensation vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members. AMECO real compensation per employee, two deflators side by side;{" "}
        {mainName} is the default.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="labour-advanced">
          <thead>
            <tr>
              <YearHead id="la" />
              <Th id="la-growth" tip={`${own}'s real compensation per employee growth on the previous year, in per cent (AMECO ${mainName}, ${DEFLATORS[mainName] ?? ""}).`} className="num">
                Real comp. growth {own}
              </Th>
              <Th id="la-avg" tip={`The unweighted mean real compensation growth of the other ${pg} members, in per cent (AMECO ${mainName}).`} className="num">
                {pg} avg (excl. {own})
              </Th>
              <Th
                id="la-diff-main"
                tip={`${own}'s growth minus the ${pg} average, in percentage points, with compensation ${DEFLATORS[mainName] ?? ""} (AMECO ${mainName}; the default).`}
                className="num"
                align="right"
              >
                Diff {mainName} (pp, default)
              </Th>
              {altByYear.map(({ name }) => (
                <Th
                  key={name}
                  id={`la-diff-${name}`}
                  tip={`${own}'s growth minus the ${pg} average, in percentage points, with compensation ${DEFLATORS[name] ?? ""} (AMECO ${name}).`}
                  className="num"
                  align="right"
                >
                  Diff {name} (pp)
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {advancedYears.map((year) => {
              const g = mainByYear.get(year);
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  <td className="num" data-cell="la-growth">
                    {g ? <Signed n={g.own_growth} /> : <Na />}
                  </td>
                  <td className="num" data-cell="la-avg">
                    {g ? <Signed n={g.peer_avg} /> : <Na />}
                  </td>
                  <ComputedCell col={`la-diff-${mainName}`} value={g ? <Signed n={g.diff_pp} /> : null} record={g} label={LABEL} bold />
                  {altByYear.map(({ name, rows }) => {
                    const a = rows.get(year);
                    return <ComputedCell key={name} col={`la-diff-${name}`} value={a ? <Signed n={a.diff_pp} /> : null} record={a} label={LABEL} />;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <NotesList label="Inherited source notes" items={inheritedNotes} />

      <TableTitle>Real compensation vs {pg}, by cabinet</TableTitle>
      <Caption>
        AMECO {mainName}, {compYears}. Cabinet days as of {cabinetYears.asOf}. Hover a value for the{" "}
        {altCabinets.map((a) => a.name).join(", ")} value under the same rule.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="labour-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="lc" />
              <Th
                id="lc-t"
                tip={`Day-weighted average of the yearly real compensation Diff (${mainName}), each day in office weighted by that year's Diff, in percentage points.`}
                className="num"
                align="right"
              >
                Real comp. vs {pg}, t
              </Th>
              <Th
                id="lc-t1"
                tip={`Day-weighted average of the yearly real compensation Diff (${mainName}), each day in office weighted by the next year's Diff, in percentage points.`}
                className="num"
                align="right"
              >
                t+1 ({mainName})
              </Th>
            </tr>
          </thead>
          <tbody>
            {main.byCabinet.records.map((c) => {
              const cab = cabinets.get(c.cabinet_key);
              if (!cab) throw new Error(`cabinets.csv has no ${c.cabinet_key}`);
              return (
                <tr key={c.cabinet_key} data-cabinet={c.cabinet_key}>
                  <CabinetInfoCells cabinet={cab} from={c.formation_date} to={c.end_date} />
                  <GrowthAvgCell
                    col="comp-t"
                    avg={c.provisional_avg_vs_v4}
                    summary={c}
                    daysTotal={c.days_total}
                    label={LABEL}
                    extraTitle={altTitle(c.cabinet_key, 0)}
                  />
                  <GrowthAvgCell
                    col="comp-t1"
                    avg={c.lag1.provisional_avg_vs_v4}
                    summary={c.lag1}
                    daysTotal={c.days_total}
                    label={LABEL}
                    extraTitle={altTitle(c.cabinet_key, 1)}
                  />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <GrowthRuleNote peerGroup={pg} />
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered under the rule; shown for completeness, not comparable
        with full terms. &quot;—&quot;: no days covered (real compensation starts in 1996).
      </Note>
      <NotesList label="Inherited source notes" items={cabinetNotes} />

      <LabourRates
        unemployment={data.unemployment}
        employment={data.employment}
        cabinets={cabinets}
        cabinetYears={cabinetYears}
        peerGroup={peerGroup}
        country={country}
      />

      <Note>
        Compensation per employee includes employers&apos; social contributions, so changes in the employer contribution rate move it, notably
        from 2017. It is not the same measure as KSH gross real earnings (average gross earnings of full-time employees deflated by the
        consumer price index). KSH and AMECO measure different things; they are shown side by side, not reconciled.
      </Note>
    </div>
  );
}

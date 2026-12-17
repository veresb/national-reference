import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetYears, EducationGovernanceData } from "../lib/data.ts";
import { COUNTRY_SHORT, INDICATOR_LABELS, MARK, fixed2, notesText, signed } from "../lib/format.ts";
import {
  CabinetCell,
  CabinetHead,
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  ComputedCell,
  GrowthAvgCell,
  Na,
  Note,
  NotesList,
  RawCell,
  Signed,
  TableTitle,
  YearCell,
  YearHead,
} from "./parts.tsx";
import { Th } from "./Th.tsx";

const label = (indicator: string) => INDICATOR_LABELS[indicator] ?? indicator;

export function EducationGovernanceSection({
  data,
  cabinets,
  cabinetYears,
  peerGroup,
  country,
}: {
  data: EducationGovernanceData;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const peers = peerGroup.members.filter((m) => m !== country);
  const pg = peerGroup.key;
  const edu = data.educationVsPeers;
  const eduByYear = new Map(edu.records.map((r) => [r.year, r]));
  const wgi = data.governance.map((g) => ({ ...g, byYear: new Map(g.vsPeers.records.map((r) => [r.year, r])) }));

  const standardYears = [...new Set([...data.educationGdp.keys(), ...data.governance.flatMap((g) => [...g.raw.keys()])])]
    .filter((y) => y >= 1990)
    .sort((a, b) => a - b);
  const advancedYears = [...new Set([...eduByYear.keys(), ...wgi.flatMap((g) => [...g.byYear.keys()])])].sort((a, b) => a - b);
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].sort().join(", ");
  const eduVintage = vintageOf([...data.educationGdp.values()]);
  const wgiVintage = vintageOf(data.governance.flatMap((g) => [...g.raw.values()]));

  const inheritedNotes = advancedYears.flatMap((year) => [
    ...(eduByYear.get(year)?.notes_inherited
      ? [`${year}: ${notesText(eduByYear.get(year)!.notes_inherited!, label("edu_exp_gdp"), year)}.`]
      : []),
    ...wgi.flatMap((g) => {
      const r = g.byYear.get(year);
      return r?.notes_inherited ? [`${year}: ${notesText(r.notes_inherited, label(g.vsPeers.indicator), year)}.`] : [];
    }),
  ]);

  const eduCab = edu.byCabinet.records;
  const wgiCab = wgi.map((g) => ({ ...g, byCabinet: new Map(g.vsPeers.byCabinet.records.map((r) => [r.cabinet_key, r])) }));

  return (
    <div>
      <TableTitle first>Standard</TableTitle>
      <Caption>
        {own}&apos;s own values, from 1990. Education: World Bank (UNESCO Institute for Statistics), vintage {eduVintage}. Governance: World
        Bank, Worldwide Governance Indicators, vintage {wgiVintage}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="edugov-standard">
          <thead>
            <tr>
              <YearHead id="es" />
              <CabinetHead id="es" />
              <Th
                id="es-edu"
                tip={`${own}'s general government expenditure on education (current, capital and transfers), as a percentage of GDP.`}
                className="num"
              >
                Education (% GDP)
              </Th>
              {data.governance.map((g) => (
                <Th
                  key={g.key}
                  id={`es-${g.key}`}
                  tip={`${g.name} in ${own}: the Worldwide Governance Indicators estimate, in standard-normal units from about −2.5 (weak) to +2.5 (strong) governance performance; the world average is 0.`}
                  className="num"
                  align={g.key === "ps" ? "right" : "left"}
                >
                  {g.short}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {standardYears.map((year) => (
              <tr key={year} data-year={year}>
                <YearCell year={year} />
                <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
                <RawCell col="es-edu" record={data.educationGdp.get(year)} format={fixed2} />
                {data.governance.map((g) => (
                  <RawCell key={g.key} col={`es-${g.key}`} record={g.raw.get(year)} format={signed} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>
        Governance estimates are index points (about −2.5 to +2.5), not percentages. The World Bank did not publish them for 1997, 1999 and
        2001; those rows show &quot;—&quot;, as do years the source has not published yet. Education spending has gaps where UNESCO has no
        value (e.g. 1997).
      </Note>

      <TableTitle>Advanced: vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members ({peers.map((p) => COUNTRY_SHORT[p] ?? p).join(", ")}). Education
        is compared as a gap in percentage points of GDP; governance as a gap in index points. A year is shown only if {own} and every peer
        have a value. Vintage {vintageOf([...edu.records, ...wgi.flatMap((g) => g.vsPeers.records)])}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="edugov-advanced">
          <thead>
            <tr>
              <YearHead id="ea" />
              <Th id="ea-edu" tip={`${own}'s education spending, in % of GDP.`} className="num">
                Education {own} (% GDP)
              </Th>
              <Th id="ea-edu-avg" tip={`The unweighted mean of the other ${pg} members, in % of GDP.`} className="num">
                {pg} avg
              </Th>
              <Th id="ea-edu-diff" tip={`${own}'s education spending minus the ${pg} average, in percentage points of GDP.`} className="num">
                Gap (pp)
              </Th>
              {wgi.map((g) => [
                <Th
                  key={`${g.key}-avg`}
                  id={`ea-${g.key}-avg`}
                  tip={`${g.name}: the unweighted mean of the other ${pg} members, in index points.`}
                  className="num"
                >
                  {g.short} {pg} avg
                </Th>,
                <Th
                  key={`${g.key}-diff`}
                  id={`ea-${g.key}-diff`}
                  tip={`${g.name}: ${own}'s estimate minus the ${pg} average, in index points.`}
                  className="num"
                  align={g.key === "ps" ? "right" : "left"}
                >
                  {g.short} gap (pts)
                </Th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {advancedYears.map((year) => {
              const e = eduByYear.get(year);
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  <td className="num" data-cell="ea-edu">
                    {e ? fixed2(e.own_value) : <Na />}
                  </td>
                  <td className="num" data-cell="ea-edu-avg">
                    {e ? fixed2(e.peer_avg) : <Na />}
                  </td>
                  <ComputedCell
                    col="ea-edu-diff"
                    value={e ? <Signed n={e.diff_pp} /> : null}
                    record={e}
                    label={label("edu_exp_gdp")}
                    year={year}
                    bold
                  />
                  {wgi.map((g) => {
                    const r = g.byYear.get(year);
                    return [
                      <td key={`${g.key}-avg`} className="num" data-cell={`ea-${g.key}-avg`}>
                        {r ? signed(r.peer_avg) : <Na />}
                      </td>,
                      <ComputedCell
                        key={`${g.key}-diff`}
                        col={`ea-${g.key}-diff`}
                        value={r ? <Signed n={r.diff_pp} /> : null}
                        record={r}
                        label={label(g.vsPeers.indicator)}
                        year={year}
                        bold
                      />,
                    ];
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>&quot;—&quot;: no value for {own} or a peer in that year.</Note>
      <NotesList label="Inherited source notes" items={inheritedNotes} />

      <TableTitle>Education and governance vs {pg}, by cabinet</TableTitle>
      <Caption>
        Cabinet days as of {cabinetYears.asOf}. Education data begin in 1991–92 and governance data in 1996 (published every second year until
        2002), so the earliest cabinets are covered only in part.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="edugov-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="ec" />
              <Th
                id="ec-edu-t"
                tip={`Education spending (% of GDP): day-weighted average gap to the ${pg} average, each day in office weighted by that year's gap, in percentage points.`}
                className="num"
              >
                Education gap (pp), t
              </Th>
              <Th
                id="ec-edu-t1"
                tip={`Education spending (% of GDP): day-weighted average gap to the ${pg} average, each day in office weighted by the next year's gap, in percentage points.`}
                className="num"
              >
                Education gap (pp), t+1
              </Th>
              {wgi.map((g) => [
                <Th
                  key={`${g.key}-t`}
                  id={`ec-${g.key}-t`}
                  tip={`${g.name}: day-weighted average gap to the ${pg} average under the same-year rule, in index points.`}
                  className="num"
                >
                  {g.short} gap (pts), t
                </Th>,
                <Th
                  key={`${g.key}-t1`}
                  id={`ec-${g.key}-t1`}
                  tip={`${g.name}: day-weighted average gap to the ${pg} average under the following-year rule, in index points.`}
                  className="num"
                  align={g.key === "ps" ? "right" : "left"}
                >
                  {g.short} gap (pts), t+1
                </Th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {eduCab.map((c) => {
              const cab = cabinets.get(c.cabinet_key);
              if (!cab) throw new Error(`cabinets.csv has no ${c.cabinet_key}`);
              return (
                <tr key={c.cabinet_key} data-cabinet={c.cabinet_key}>
                  <CabinetInfoCells cabinet={cab} from={c.formation_date} to={c.end_date} />
                  <GrowthAvgCell col="edu-t" avg={c.provisional_avg_vs_v4} summary={c} daysTotal={c.days_total} label={label("edu_exp_gdp")} />
                  <GrowthAvgCell col="edu-t1" avg={c.lag1.provisional_avg_vs_v4} summary={c.lag1} daysTotal={c.days_total} label={label("edu_exp_gdp")} />
                  {wgiCab.map((g) => {
                    const s = g.byCabinet.get(c.cabinet_key);
                    if (!s) throw new Error(`Governance cabinet summary ${g.key} lacks ${c.cabinet_key}`);
                    return [
                      <GrowthAvgCell
                        key={`${g.key}-t`}
                        col={`${g.key}-t`}
                        avg={s.provisional_avg_vs_v4}
                        summary={s}
                        daysTotal={s.days_total}
                        label={label(g.vsPeers.indicator)}
                      />,
                      <GrowthAvgCell
                        key={`${g.key}-t1`}
                        col={`${g.key}-t1`}
                        avg={s.lag1.provisional_avg_vs_v4}
                        summary={s.lag1}
                        daysTotal={s.days_total}
                        label={label(g.vsPeers.indicator)}
                      />,
                    ];
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        Gap columns. Each value is the day-weighted mean of the yearly gap to the {pg} average, in percentage points of GDP (education) or index
        points (governance): under the same-year rule (t) each day in office in a year is weighted by that year&apos;s gap; under the
        following-year rule (t+1), by the next year&apos;s gap. Only days whose gap year has a value count; hover over a value to see how many
        of the cabinet&apos;s days since 1990-01-01 it covers. The averages are descriptive, not causal. Positive (green) means above the{" "}
        {pg} average, which is the better direction for all of these indicators.
      </Note>
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered under the gap rule; shown for completeness, not
        comparable with full terms. &quot;—&quot;: no days covered.
      </Note>
    </div>
  );
}

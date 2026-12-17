import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetYears, DiffStatData, DiffVsPeers, HealthData, ObservationRecord } from "../lib/data.ts";
import { COUNTRY_SHORT, INDICATOR_LABELS, MARK, fixed2, notesText, whole } from "../lib/format.ts";
import {
  CabinetCell,
  CabinetHead,
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  ComputedCell,
  DiffRuleNote,
  GrowthAvgCell,
  LevelEntryExitCell,
  LevelIndexCell,
  LevelRuleNote,
  Na,
  Note,
  NotesList,
  RawCell,
  Signed,
  TableTitle,
  YearCell,
  YearHead,
  levelLagsByCabinet,
  rawNotes,
} from "./parts.tsx";
import { Th } from "./Th.tsx";

const label = (indicator: string) => INDICATOR_LABELS[indicator] ?? indicator;

/** The level-difference statistics of the Advanced table, in column order. */
const DIFF_COLUMNS = [
  { key: "gov", data: (d: HealthData) => d.govGdpVsPeers, title: "Gov. (% GDP)", unit: "% of GDP" },
  { key: "che", data: (d: HealthData) => d.currentGdpVsPeers, title: "Total (% GDP)", unit: "% of GDP" },
  { key: "pvt", data: (d: HealthData) => d.privateShareVsPeers, title: "Private (% of total)", unit: "% of current health spending" },
  { key: "oop", data: (d: HealthData) => d.oopShareVsPeers, title: "Out-of-pocket (% of total)", unit: "% of current health spending" },
  { key: "gge", data: (d: HealthData) => d.govShareOfGgeVsPeers, title: "Health (% of gov. spending)", unit: "% of general government spending" },
] as const;

export function HealthSection({
  data,
  cabinets,
  cabinetYears,
  peerGroup,
  country,
}: {
  data: HealthData;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const peers = peerGroup.members.filter((m) => m !== country);
  const pg = peerGroup.key;

  // ---- Standard: Hungary's own values ----
  const rawLabels: [string, Map<number, ObservationRecord>][] = [
    [label("health_exp_current_gdp"), data.currentGdp],
    [label("health_exp_gov_gdp"), data.govGdp],
    [label("health_exp_private_share"), data.privateShare],
    [label("health_exp_oop_share"), data.oopShare],
    [label("health_exp_gov_share_of_gge"), data.govShareOfGge],
    [label("health_exp_gov_pc_ppp"), data.govPerCapita],
  ];
  const standardYears = [...new Set(rawLabels.flatMap(([, s]) => [...s.keys()]))].sort((a, b) => a - b);
  const sourceNotes = standardYears.flatMap((year) => rawNotes(year, own, rawLabels));
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].sort().join(", ");

  // ---- Advanced: vs peers ----
  const diffs = DIFF_COLUMNS.map((c) => {
    const stat: DiffStatData = c.data(data);
    return { ...c, stat, byYear: new Map(stat.records.map((r) => [r.year, r])) };
  });
  const pcByYear = new Map(data.govPerCapitaVsPeers.records.map((r) => [r.year, r]));
  const advancedYears = [...new Set([...diffs.flatMap((d) => [...d.byYear.keys()]), ...pcByYear.keys()])].sort((a, b) => a - b);
  const inheritedNotes = advancedYears.flatMap((year) => [
    ...diffs.flatMap((d) => {
      const r = d.byYear.get(year);
      return r?.notes_inherited ? [`${year}: ${notesText(r.notes_inherited, label(d.stat.indicator), year)}.`] : [];
    }),
    ...(pcByYear.get(year)?.notes_inherited
      ? [`${year}: ${notesText(pcByYear.get(year)!.notes_inherited!, label("health_exp_gov_pc_ppp"), year)}.`]
      : []),
  ]);
  const advancedVintages = vintageOf([...diffs.flatMap((d) => d.stat.records), ...data.govPerCapitaVsPeers.records]);

  // ---- by cabinet ----
  const gov = data.govGdpVsPeers.byCabinet.records;
  const byKey = (d: DiffStatData) => new Map(d.byCabinet.records.map((r) => [r.cabinet_key, r]));
  const cheByCabinet = byKey(data.currentGdpVsPeers);
  const pvtByCabinet = byKey(data.privateShareVsPeers);
  const pcLags = levelLagsByCabinet(data.govPerCapitaVsPeers.byCabinet.records);
  const cabinetNotes = gov.flatMap((c) => {
    const name = cabinets.get(c.cabinet_key)?.displayName ?? c.cabinet_key;
    const che = cheByCabinet.get(c.cabinet_key);
    const pvt = pvtByCabinet.get(c.cabinet_key);
    const pc = pcLags.get(c.cabinet_key)?.lag0.notes_inherited;
    const entry = (what: string, notes: DiffVsPeers["notes_inherited"], indicator: string) =>
      notes ? [`${name}, ${what}: ${notesText(notes, label(indicator))}.`] : [];
    return [
      ...entry("government t", c.notes_inherited, "health_exp_gov_gdp"),
      ...entry("government t+1", c.lag1.notes_inherited, "health_exp_gov_gdp"),
      ...entry("total t", che?.notes_inherited, "health_exp_current_gdp"),
      ...entry("private t", pvt?.notes_inherited, "health_exp_private_share"),
      ...entry("per capita level", pc, "health_exp_gov_pc_ppp"),
    ];
  });

  return (
    <div>
      <TableTitle first>Standard</TableTitle>
      <Caption>
        {own}&apos;s own values. World Bank (WHO Global Health Expenditure Database); vintage {vintageOf(rawLabels.flatMap(([, s]) => [...s.values()]))}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="health-standard">
          <thead>
            <tr>
              <YearHead id="hs" />
              <CabinetHead id="hs" />
              <Th
                id="hs-che"
                tip={`${own}'s current health expenditure from all sources (government, compulsory insurance, private insurance, households' out-of-pocket payments, external), as a percentage of GDP. Excludes capital spending.`}
                className="num"
              >
                Total (% GDP)
              </Th>
              <Th
                id="hs-gov"
                tip={`${own}'s domestic general government health expenditure, including compulsory social health insurance (NEAK), as a percentage of GDP.`}
                className="num"
              >
                Government (% GDP)
              </Th>
              <Th
                id="hs-pvt"
                tip={`Domestic private health expenditure (voluntary insurance, households' out-of-pocket payments, non-profits and enterprises) as a percentage of ${own}'s current health expenditure.`}
                className="num"
              >
                Private (% of total)
              </Th>
              <Th
                id="hs-oop"
                tip={`Households' direct out-of-pocket payments for health care as a percentage of ${own}'s current health expenditure. Part of private spending.`}
                className="num"
              >
                Out-of-pocket (% of total)
              </Th>
              <Th
                id="hs-gge"
                tip={`Government health expenditure as a percentage of ${own}'s general government expenditure: how much of the state's spending goes to health.`}
                className="num"
                align="right"
              >
                Health (% of gov. spending)
              </Th>
              <Th
                id="hs-pc"
                tip={`${own}'s government health expenditure per person, in current international dollars at purchasing power parity.`}
                className="num"
                align="right"
              >
                Gov. per capita (PPP $)
              </Th>
            </tr>
          </thead>
          <tbody>
            {standardYears.map((year) => (
              <tr key={year} data-year={year}>
                <YearCell year={year} />
                <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
                <RawCell col="hs-che" record={data.currentGdp.get(year)} format={fixed2} />
                <RawCell col="hs-gov" record={data.govGdp.get(year)} format={fixed2} />
                <RawCell col="hs-pvt" record={data.privateShare.get(year)} format={fixed2} />
                <RawCell col="hs-oop" record={data.oopShare.get(year)} format={fixed2} />
                <RawCell col="hs-gge" record={data.govShareOfGge.get(year)} format={fixed2} />
                <RawCell col="hs-pc" record={data.govPerCapita.get(year)} format={whole} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>
        Total = government + private (+ external funding, which is negligible in the {pg}). &quot;—&quot;: no value published yet; the
        source&apos;s most recent year can differ between series.
      </Note>
      <NotesList label="Source footnotes" items={sourceNotes} />

      <TableTitle>Advanced: vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members ({peers.map((p) => COUNTRY_SHORT[p] ?? p).join(", ")}). Shares are
        compared as a gap in percentage points; spending per capita as a level index. Vintage {advancedVintages}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="health-advanced">
          <thead>
            <tr>
              <YearHead id="ha" />
              {diffs.map((d) => [
                <Th key={`${d.key}-own`} id={`ha-${d.key}`} tip={`${own}'s value, in ${d.unit}.`} className="num">
                  {d.title} {own}
                </Th>,
                <Th key={`${d.key}-avg`} id={`ha-${d.key}-avg`} tip={`The unweighted mean of the other ${pg} members, in ${d.unit}.`} className="num">
                  {pg} avg
                </Th>,
                <Th
                  key={`${d.key}-diff`}
                  id={`ha-${d.key}-diff`}
                  tip={`${own}'s value minus the ${pg} average, in percentage points.`}
                  className="num"
                  align={d.key === "gge" ? "right" : "left"}
                >
                  Gap (pp)
                </Th>,
              ])}
              <Th
                id="ha-pc-idx"
                tip={`${own}'s government health spending per capita (PPP) as an index of the other ${pg} members' unweighted mean in the same year (${pg} = 100).`}
                className="num"
                align="right"
              >
                Gov. per capita vs {pg}
              </Th>
            </tr>
          </thead>
          <tbody>
            {advancedYears.map((year) => (
              <tr key={year} data-year={year}>
                <YearCell year={year} />
                {diffs.map((d) => {
                  const r = d.byYear.get(year);
                  return [
                    <td key={`${d.key}-own`} className="num" data-cell={`ha-${d.key}`}>
                      {r ? fixed2(r.own_value) : <Na />}
                    </td>,
                    <td key={`${d.key}-avg`} className="num" data-cell={`ha-${d.key}-avg`}>
                      {r ? fixed2(r.peer_avg) : <Na />}
                    </td>,
                    <ComputedCell
                      key={`${d.key}-diff`}
                      col={`ha-${d.key}-diff`}
                      value={r ? <Signed n={r.diff_pp} /> : null}
                      record={r}
                      label={label(d.stat.indicator)}
                      year={year}
                      bold
                    />,
                  ];
                })}
                <LevelIndexCell col="ha-pc-idx" record={pcByYear.get(year)} label={label("health_exp_gov_pc_ppp")} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>&quot;—&quot;: no value for {own} or a peer.</Note>
      <NotesList label="Inherited source notes" items={inheritedNotes} />

      <TableTitle>Health spending vs {pg}, by cabinet</TableTitle>
      <Caption>Cabinet days as of {cabinetYears.asOf}. Health spending data begin in 2000.</Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="health-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="hc" />
              <Th
                id="hc-gov-t"
                tip={`Government health spending (% of GDP): day-weighted average gap to the ${pg} average, each day in office weighted by that year's gap, in percentage points.`}
                className="num"
              >
                Gov. (% GDP) gap, t
              </Th>
              <Th
                id="hc-gov-t1"
                tip={`Government health spending (% of GDP): day-weighted average gap to the ${pg} average, each day in office weighted by the next year's gap, in percentage points.`}
                className="num"
              >
                Gov. (% GDP) gap, t+1
              </Th>
              <Th
                id="hc-che-t"
                tip={`Total current health spending (% of GDP): day-weighted average gap to the ${pg} average under the same-year rule, in percentage points.`}
                className="num"
                align="right"
              >
                Total (% GDP) gap, t
              </Th>
              <Th
                id="hc-pvt-t"
                tip={`Private share of health spending: day-weighted average gap to the ${pg} average under the same-year rule, in percentage points.`}
                className="num"
                align="right"
              >
                Private share gap, t
              </Th>
              <Th
                id="hc-pc"
                tip={`The government health spending per capita level index (${pg} = 100) when the cabinet took over and when it handed over, and the change in index points.`}
                className="num"
                align="right"
              >
                Gov. per capita: entry → exit (change)
              </Th>
            </tr>
          </thead>
          <tbody>
            {gov.map((c) => {
              const cab = cabinets.get(c.cabinet_key);
              if (!cab) throw new Error(`cabinets.csv has no ${c.cabinet_key}`);
              const che = cheByCabinet.get(c.cabinet_key);
              const pvt = pvtByCabinet.get(c.cabinet_key);
              if (!che || !pvt) throw new Error(`Health cabinet summaries lack ${c.cabinet_key}`);
              return (
                <tr key={c.cabinet_key} data-cabinet={c.cabinet_key}>
                  <CabinetInfoCells cabinet={cab} from={c.formation_date} to={c.end_date} />
                  <GrowthAvgCell col="gov-t" avg={c.provisional_avg_vs_v4} summary={c} daysTotal={c.days_total} label={label("health_exp_gov_gdp")} />
                  <GrowthAvgCell
                    col="gov-t1"
                    avg={c.lag1.provisional_avg_vs_v4}
                    summary={c.lag1}
                    daysTotal={c.days_total}
                    label={label("health_exp_gov_gdp")}
                  />
                  <GrowthAvgCell
                    col="che-t"
                    avg={che.provisional_avg_vs_v4}
                    summary={che}
                    daysTotal={che.days_total}
                    label={label("health_exp_current_gdp")}
                  />
                  <GrowthAvgCell
                    col="pvt-t"
                    avg={pvt.provisional_avg_vs_v4}
                    summary={pvt}
                    daysTotal={pvt.days_total}
                    label={label("health_exp_private_share")}
                  />
                  <LevelEntryExitCell col="pc-level" lags={pcLags.get(c.cabinet_key)} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <DiffRuleNote peerGroup={pg} />
      <LevelRuleNote own={own} asOf={cabinetYears.asOf} />
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered under the gap rule, or fewer than {QUALIFYING_DAYS} days
        in office since 1990-01-01 for the level; shown for completeness, not comparable with full terms. &quot;—&quot;: no days covered, no
        value, or no majority year. Per capita spending is in current international dollars, so the index compares {own} with its peers in
        the same year; it is not a real-terms series.
      </Note>
      <NotesList label="Inherited source notes" items={cabinetNotes} />
    </div>
  );
}

import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetYears, EurostatRate, LivingStandardsData, ObservationRecord } from "../lib/data.ts";
import { COUNTRY_SHORT, MARK, fixed1, fixed2, notesText, whole } from "../lib/format.ts";
import { GapRuleNote } from "./LabourRates.tsx";
import {
  CabinetCell,
  CabinetHead,
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  ComputedCell,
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

/**
 * Living standards (Eurostat): actual individual consumption per capita in PPS, Gini
 * coefficient and at-risk-of-poverty-or-social-exclusion (AROPE) rate. Consumption is a
 * level index and is coloured like GDP per capita (above peers = green). For Gini and AROPE
 * a higher value is not scored as better, so their gap columns are neutral: cells whose
 * data-cell starts with "nt-" are not coloured (see globals.css).
 */
export function LivingStandardsSection({
  data,
  cabinets,
  cabinetYears,
  peerGroup,
  country,
}: {
  data: LivingStandardsData;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const pg = peerGroup.key;
  const peers = peerGroup.members.filter((m) => m !== country).map((p) => COUNTRY_SHORT[p] ?? p);
  const arope = data.arope as EurostatRate & { previous: NonNullable<EurostatRate["previous"]>; previousRaw: Map<number, ObservationRecord> };
  if (!arope.previous || !arope.previousRaw) throw new Error("AROPE earlier series missing");
  const aicSeries = data.aicVsPeers.series;
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].sort().join(", ");

  // ---- Standard ----
  const rawLabels: [string, Map<number, ObservationRecord>][] = [
    ["consumption per capita (PPS)", data.aic],
    ["GDP per capita (PPS)", data.gdpPps],
    ["Gini coefficient", data.gini.currentRaw],
    ["AROPE", arope.currentRaw],
    ["AROPE, Europe 2020 definition", arope.previousRaw],
  ];
  const standardYears = [...new Set(rawLabels.flatMap(([, s]) => [...s.keys()]))].sort((a, b) => a - b);
  const sourceNotes = standardYears.flatMap((year) => rawNotes(year, own, rawLabels));

  // ---- Advanced ----
  const aicByYear = new Map(data.aicVsPeers.records.map((r) => [r.year, r]));
  const giniByYear = new Map(data.gini.current.records.map((r) => [r.year, r]));
  const aropeByYear = new Map(arope.current.records.map((r) => [r.year, r]));
  const aropePrevByYear = new Map(arope.previous.records.map((r) => [r.year, r]));
  const advancedYears = [...new Set([...aicByYear.keys(), ...giniByYear.keys(), ...aropeByYear.keys(), ...aropePrevByYear.keys()])].sort((a, b) => a - b);
  const inheritedNotes = advancedYears.flatMap((year) =>
    (
      [
        ["consumption", aicByYear.get(year), "consumption per capita"],
        ["Gini", giniByYear.get(year), "Gini coefficient"],
        ["AROPE", aropeByYear.get(year), "AROPE rate"],
        ["AROPE, Europe 2020 definition", aropePrevByYear.get(year), "AROPE rate"],
      ] as const
    ).flatMap(([what, r, label]) => (r?.notes_inherited ? [`${year} ${what}: ${notesText(r.notes_inherited, label, year)}.`] : [])),
  );
  const advancedVintages = vintageOf([...data.aicVsPeers.records, ...data.gini.current.records, ...arope.current.records, ...arope.previous.records]);

  // ---- by cabinet ----
  const aicLags = levelLagsByCabinet(data.aicVsPeers.byCabinet.records);
  const giniSummary = new Map(data.gini.current.byCabinet.records.map((r) => [r.cabinet_key, r]));
  const aropeSummary = new Map(arope.current.byCabinet.records.map((r) => [r.cabinet_key, r]));
  const aropePrevSummary = new Map(arope.previous.byCabinet.records.map((r) => [r.cabinet_key, r]));
  const cabinetNotes = data.gini.current.byCabinet.records.flatMap((c) => {
    const name = cabinets.get(c.cabinet_key)?.displayName ?? c.cabinet_key;
    const a = aropeSummary.get(c.cabinet_key);
    const ap = aropePrevSummary.get(c.cabinet_key);
    const entry = (what: string, notes: EurostatRate["current"]["byCabinet"]["records"][number]["notes_inherited"], label: string) =>
      notes ? [`${name}, ${what}: ${notesText(notes, label)}.`] : [];
    return [
      ...entry("Gini t", c.notes_inherited, "Gini coefficient"),
      ...entry("Gini t+1", c.lag1.notes_inherited, "Gini coefficient"),
      ...entry("AROPE t", a?.notes_inherited, "AROPE rate"),
      ...entry("AROPE t+1", a?.lag1.notes_inherited, "AROPE rate"),
      ...entry("AROPE Europe 2020 definition t", ap?.notes_inherited, "AROPE rate"),
      ...entry("AROPE Europe 2020 definition t+1", ap?.lag1.notes_inherited, "AROPE rate"),
      ...entry("consumption level", aicLags.get(c.cabinet_key)?.lag0.notes_inherited, "consumption per capita"),
    ];
  });

  const cell = (col: string, v: number | undefined, fmt: (n: number) => string) => (
    <td className="num" data-cell={col}>
      {v === undefined ? <Na /> : fmt(v)}
    </td>
  );

  return (
    <div>
      <TableTitle first>Standard</TableTitle>
      <Caption>
        {own}&apos;s own values. Eurostat; vintages {vintageOf(rawLabels.flatMap(([, s]) => [...s.values()]))}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="living-standard">
          <thead>
            <tr>
              <YearHead id="ws" />
              <CabinetHead id="ws" />
              <Th
                id="ws-aic"
                tip={`${own}'s actual individual consumption (what households consume, including goods and services the government provides to them such as health and education) per capita, as a volume index at purchasing power standards, EU27 (2020) = 100. Eurostat publishes whole numbers.`}
                className="num"
              >
                Consumption per capita (PPS, EU = 100)
              </Th>
              <Th
                id="ws-gdp"
                tip={`${own}'s GDP per capita as a volume index at purchasing power standards, EU27 (2020) = 100, from the same Eurostat dataset, for comparison with consumption. Whole numbers.`}
                className="num"
              >
                GDP per capita (PPS, EU = 100)
              </Th>
              <Th
                id="ws-gini"
                tip={`${own}'s Gini coefficient of equivalised disposable income, in points from 0 (perfect equality) to 100. EU-SILC: the year is the survey year; incomes refer to the previous calendar year.`}
                className="num"
              >
                Gini (points)
              </Th>
              <Th
                id="ws-arope"
                tip={`Persons at risk of poverty or social exclusion, % of ${own}'s population (the definition of the EU's 2030 target, back-calculated to 2015). The year is the survey year; incomes refer to the previous calendar year.`}
                className="num"
              >
                AROPE (%)
              </Th>
              <Th
                id="ws-arope-old"
                tip={`The same rate on the Europe 2020 definition, which Eurostat stopped at 2020 and which counts material deprivation and low work intensity differently. It is a different series: its values are not comparable with the AROPE column.`}
                className="num"
                align="right"
              >
                AROPE, Europe 2020 definition (%)
              </Th>
            </tr>
          </thead>
          <tbody>
            {standardYears.map((year) => (
              <tr key={year} data-year={year}>
                <YearCell year={year} />
                <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
                <RawCell col="ws-aic" record={data.aic.get(year)} format={whole} />
                <RawCell col="ws-gdp" record={data.gdpPps.get(year)} format={whole} />
                <RawCell col="ws-gini" record={data.gini.currentRaw.get(year)} format={fixed1} />
                <RawCell col="ws-arope" record={arope.currentRaw.get(year)} format={fixed1} />
                <RawCell col="ws-arope-old" record={arope.previousRaw.get(year)} format={fixed1} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>
        Gini and AROPE come from EU-SILC (a household survey): the year is the survey year and the incomes behind it are those of the year
        before, so the t+1 column of the cabinet table is the one that lines up with the incomes of the year in office. Consumption and GDP
        are volume indices at purchasing power standards (EU27 2020 = 100), published as whole numbers; the latest year is provisional (§).
        &quot;—&quot;: no value published for that series and year.
      </Note>
      <NotesList label="Source footnotes" items={sourceNotes} />

      <TableTitle>Advanced: vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members ({peers.join(", ")}). Consumption as a level index ({pg} = 100);
        Gini in points and poverty risk in percentage points, as a gap. Gap columns are not coloured: a higher Gini or poverty risk is
        not scored as better or worse here. Vintage {advancedVintages}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="living-advanced">
          <thead>
            <tr>
              <YearHead id="wa" />
              <Th id="wa-aic" tip={`${own}'s consumption per capita (PPS, EU = 100).`} className="num">
                Consumption {own}
              </Th>
              <Th id="wa-aic-avg" tip={`The unweighted mean of the other ${pg} members (PPS, EU = 100).`} className="num">
                {pg} avg
              </Th>
              <Th
                id="wa-aic-idx"
                tip={`${own}'s consumption per capita as an index of the other ${pg} members' unweighted mean in the same year (${pg} = 100). Green above 100, red below.`}
                className="num"
              >
                Consumption vs {pg}
              </Th>
              <Th id="wa-gini" tip={`${own}'s Gini coefficient, in points.`} className="num">
                Gini {own}
              </Th>
              <Th id="wa-gini-avg" tip={`The unweighted mean Gini coefficient of the other ${pg} members, in points.`} className="num">
                {pg} avg
              </Th>
              <Th id="wa-gini-diff" tip={`${own}'s Gini minus the ${pg} average, in points (the Gini is on a 0–100 scale). Not coloured.`} className="num">
                Gap (points)
              </Th>
              <Th id="wa-arope" tip={`${own}'s at-risk-of-poverty-or-social-exclusion rate (2030 definition), % of the population.`} className="num">
                AROPE {own}
              </Th>
              <Th id="wa-arope-avg" tip={`The unweighted mean AROPE rate of the other ${pg} members.`} className="num">
                {pg} avg
              </Th>
              <Th id="wa-arope-diff" tip={`${own}'s AROPE rate minus the ${pg} average, in percentage points. Not coloured.`} className="num">
                Gap (pp)
              </Th>
              <Th
                id="wa-arope-old-diff"
                tip={`The same gap on the Europe 2020 definition (2005–2020), a separate series, not comparable with the AROPE gap.`}
                className="num"
                align="right"
              >
                Gap, Europe 2020 def. (pp)
              </Th>
            </tr>
          </thead>
          <tbody>
            {advancedYears.map((year) => {
              const a = aicByYear.get(year);
              const g = giniByYear.get(year);
              const r = aropeByYear.get(year);
              const rp = aropePrevByYear.get(year);
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  {cell("wa-aic", a?.own_value, whole)}
                  {cell("wa-aic-avg", a?.peer_avg, fixed2)}
                  <LevelIndexCell col="wa-aic-idx" record={a} label="consumption per capita" />
                  {cell("wa-gini", g?.own_value, fixed1)}
                  {cell("wa-gini-avg", g?.peer_avg, fixed2)}
                  <ComputedCell col="nt-wa-gini-diff" value={g ? <Signed n={g.diff_pp} /> : null} record={g} label="Gini coefficient" year={year} bold />
                  {cell("wa-arope", r?.own_value, fixed1)}
                  {cell("wa-arope-avg", r?.peer_avg, fixed2)}
                  <ComputedCell col="nt-wa-arope-diff" value={r ? <Signed n={r.diff_pp} /> : null} record={r} label="AROPE rate" year={year} bold />
                  <ComputedCell col="nt-wa-arope-old-diff" value={rp ? <Signed n={rp.diff_pp} /> : null} record={rp} label="AROPE rate" year={year} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        &quot;—&quot;: no value for {own} or a peer. The two AROPE gaps overlap in 2015–2020 with different values, because the definitions
        differ; they are never joined into one series. Consumption index series {aicSeries}.
      </Note>
      <NotesList label="Inherited source notes" items={inheritedNotes} />

      <TableTitle>Living standards vs {pg}, by cabinet</TableTitle>
      <Caption>Cabinet days as of {cabinetYears.asOf}. Consumption from 1995; Gini from 2005 (survey year); AROPE from 2015 (Europe 2020 definition 2005–2020).</Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="living-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="wc" />
              <Th
                id="wc-aic"
                tip={`Consumption per capita index (${pg} = 100) when the cabinet took over and when it handed over, and the change in index points.`}
                className="num"
              >
                Consumption: entry → exit (change)
              </Th>
              {(
                [
                  ["nt-wc-gini-t", "Gini gap, t", "Gini coefficient, in points, same-year rule"],
                  ["nt-wc-gini-t1", "t+1", "Gini coefficient, in points, following-year rule"],
                  ["nt-wc-arope-t", "AROPE gap, t", "AROPE rate (2030 definition), in percentage points, same-year rule"],
                  ["nt-wc-arope-t1", "t+1", "AROPE rate (2030 definition), in percentage points, following-year rule"],
                  ["nt-wc-arope-ot", "Europe 2020 def., t", "AROPE rate (Europe 2020 definition), in percentage points, same-year rule"],
                  ["nt-wc-arope-ot1", "t+1", "AROPE rate (Europe 2020 definition), in percentage points, following-year rule"],
                ] as const
              ).map(([id, title, what], i) => (
                <Th key={id} id={id} tip={`Day-weighted average gap to the ${pg} average: ${what}. Not coloured.`} className="num" align={i === 5 ? "right" : "left"}>
                  {title}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.gini.current.byCabinet.records.map((c) => {
              const cab = cabinets.get(c.cabinet_key);
              if (!cab) throw new Error(`cabinets.csv has no ${c.cabinet_key}`);
              const k = c.cabinet_key;
              const a = aropeSummary.get(k);
              const ap = aropePrevSummary.get(k);
              if (!a || !ap) throw new Error(`Living standards cabinet summaries lack ${k}`);
              return (
                <tr key={k} data-cabinet={k}>
                  <CabinetInfoCells cabinet={cab} from={c.formation_date} to={c.end_date} />
                  <LevelEntryExitCell col="wc-aic" lags={aicLags.get(k)} />
                  <GrowthAvgCell col="nt-wc-gini-t" avg={c.provisional_avg_vs_v4} summary={c} daysTotal={c.days_total} label="Gini coefficient" />
                  <GrowthAvgCell col="nt-wc-gini-t1" avg={c.lag1.provisional_avg_vs_v4} summary={c.lag1} daysTotal={c.days_total} label="Gini coefficient" />
                  <GrowthAvgCell col="nt-wc-arope-t" avg={a.provisional_avg_vs_v4} summary={a} daysTotal={a.days_total} label="AROPE rate" />
                  <GrowthAvgCell col="nt-wc-arope-t1" avg={a.lag1.provisional_avg_vs_v4} summary={a.lag1} daysTotal={a.days_total} label="AROPE rate" />
                  <GrowthAvgCell col="nt-wc-arope-ot" avg={ap.provisional_avg_vs_v4} summary={ap} daysTotal={ap.days_total} label="AROPE rate" />
                  <GrowthAvgCell col="nt-wc-arope-ot1" avg={ap.lag1.provisional_avg_vs_v4} summary={ap.lag1} daysTotal={ap.days_total} label="AROPE rate" />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <GapRuleNote peerGroup={pg} unit="points (Gini) or percentage points (AROPE)" />
      <LevelRuleNote own={own} asOf={cabinetYears.asOf} />
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered under the gap rule, or fewer than {QUALIFYING_DAYS} days
        in office since 1990-01-01 for the level; shown for completeness, not comparable with full terms. &quot;—&quot;: no days covered,
        no value, or no majority year. Because EU-SILC incomes refer to the year before the survey, the t+1 rule is the one that matches
        the income year to the year in office. Consumption entry and exit indices are ratios of whole-number indices, so differences of a
        few hundredths of an index point are rounding in the source.
      </Note>
      <NotesList label="Inherited source notes" items={cabinetNotes} />
    </div>
  );
}

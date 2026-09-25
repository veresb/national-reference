import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetYears, EconomyData, ObservationRecord } from "../lib/data.ts";
import { COUNTRY_SHORT, INDICATOR_LABELS, MARK, billions1, millions2, notesText, whole } from "../lib/format.ts";
import {
  CabinetCell,
  CabinetHead,
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  ComputedCell,
  GrowthAvgCell,
  GrowthRuleNote,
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

const LABEL = "GDP per capita";

export function EconomySection({
  data,
  cabinets,
  cabinetYears,
  peerGroup,
  country,
}: {
  data: EconomyData;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const peers = peerGroup.members.filter((m) => m !== country);
  const pg = peerGroup.key;

  // ---- year tables ----
  const growthByYear = new Map(data.growth.map((g) => [g.year, g]));
  const levelByYear = new Map(data.level.map((l) => [l.year, l]));
  // Standard: the years GDP per capita exists. Advanced: the years either statistic exists.
  const standardYears = [...data.gdpPerCapita.keys()].sort((a, b) => a - b);
  const advancedYears = [...new Set([...growthByYear.keys(), ...levelByYear.keys()])].sort((a, b) => a - b);
  const rawLabels: [string, Map<number, ObservationRecord>][] = [
    ["population", data.population],
    ["GDP", data.gdp],
    [LABEL, data.gdpPerCapita],
  ];
  /** GDP per capita inherits the footnotes of the series it is derived from (derived_series.csv). */
  const inheritedByGdpPc = (year: number) =>
    data.gdpPerCapitaInputs.flatMap(({ indicator, series }) =>
      (series.get(year)?.notes ?? []).map((n) => `inherited from ${INDICATOR_LABELS[indicator] ?? indicator}: ${n.text}`),
    );
  const sourceNotes = standardYears.flatMap((year) => [
    ...rawNotes(year, own, rawLabels),
    ...inheritedByGdpPc(year).map((t) => `${year} ${own} ${LABEL}, ${t}`),
  ]);
  const inheritedNotes = advancedYears.flatMap((year) => {
    const l = levelByYear.get(year);
    const g = growthByYear.get(year);
    return [
      ...(l?.notes_inherited ? [`Level ${year}: ${notesText(l.notes_inherited, LABEL, year)}.`] : []),
      ...(g?.notes_inherited ? [`Growth ${year} (inputs ${year - 1}–${year}): ${notesText(g.notes_inherited, LABEL)}.`] : []),
    ];
  });
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].join(", ");
  const rawVintages = vintageOf(rawLabels.flatMap(([, series]) => [...series.values()]));

  // ---- cabinet table ----
  const levelLags = levelLagsByCabinet(data.levelByCabinet.records);
  // Per cabinet, in table order: growth t and t+1 (both shown as columns), then the level
  // under lag 0 (lag 1 is in the cell's tooltip).
  const cabinetNotes = data.growthByCabinet.records.flatMap((c) => {
    const name = cabinets.get(c.cabinet_key)?.displayName ?? c.cabinet_key;
    const level = levelLags.get(c.cabinet_key)?.lag0.notes_inherited;
    return [
      ...(c.notes_inherited ? [`${name}, growth t: ${notesText(c.notes_inherited, LABEL)}.`] : []),
      ...(c.lag1.notes_inherited ? [`${name}, growth t+1: ${notesText(c.lag1.notes_inherited, LABEL)}.`] : []),
      ...(level ? [`${name}, level: ${notesText(level, LABEL)}.`] : []),
    ];
  });

  return (
    <div>
      <TableTitle first>Standard</TableTitle>
      <Caption>
        {own}&apos;s own values. World Bank, PPP in constant 2021 international $; vintage {rawVintages}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-standard">
          <thead>
            <tr>
              <YearHead id="s" />
              <CabinetHead id="s" />
              <Th id="s-pop" tip={`${own}'s total midyear population, in millions of people.`} className="num">
                Population
              </Th>
              <Th id="s-gdp" tip={`${own}'s GDP at purchasing power parity, in billions of constant 2021 international dollars.`} className="num">
                GDP (PPP)
              </Th>
              <Th id="s-gdppc" tip={`${own}'s GDP per person at purchasing power parity, in constant 2021 international dollars.`} className="num">
                GDP/capita (PPP)
              </Th>
              <Th id="s-growth" tip={`${own}'s real GDP per capita growth on the previous year, in per cent.`} className="num" align="right">
                GDP/capita growth
              </Th>
              <Th
                id="s-level"
                tip={`${own}'s GDP per capita as an index of the other ${pg} members' unweighted mean in the same year (${pg} = 100).`}
                className="num"
                align="right"
              >
                Level vs {pg}
              </Th>
            </tr>
          </thead>
          <tbody>
            {standardYears.map((year) => {
              const g = growthByYear.get(year);
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
                  <RawCell col="std-population" record={data.population.get(year)} format={millions2} />
                  <RawCell col="std-gdp" record={data.gdp.get(year)} format={billions1} />
                  <RawCell col="std-gdp-pc" record={data.gdpPerCapita.get(year)} format={whole} inherited={inheritedByGdpPc(year)} />
                  <td className="num" data-cell="std-growth">
                    {g ? <Signed n={g.own_growth} /> : <Na />}
                  </td>
                  <LevelIndexCell col="std-level" record={levelByYear.get(year)} label={LABEL} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <NotesList label="Source footnotes" items={sourceNotes} />

      <TableTitle>Advanced: vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members ({peers.map((p) => COUNTRY_SHORT[p] ?? p).join(", ")}). Growth
        vintage {vintageOf(data.growth)}; level vintage {vintageOf(data.level)}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-advanced">
          <thead>
            <tr>
              <YearHead id="a" />
              <Th id="a-growth" tip={`${own}'s real GDP per capita growth on the previous year, in per cent.`} className="num">
                GDP/capita growth
              </Th>
              <Th id="a-avg-growth" tip={`The unweighted mean real GDP per capita growth of the other ${pg} members, in per cent.`} className="num">
                {pg} avg growth (excl. {own})
              </Th>
              <Th id="a-diff" tip={`${own}'s growth minus the ${pg} average growth, in percentage points.`} className="num">
                Diff (pp)
              </Th>
              <Th id="a-gdppc" tip={`${own}'s GDP per person at purchasing power parity, in constant 2021 international dollars.`} className="num">
                GDP/capita
              </Th>
              <Th
                id="a-avg-gdppc"
                tip={`The unweighted mean GDP per capita of the other ${pg} members, in constant 2021 international dollars (PPP).`}
                className="num"
                align="right"
              >
                {pg} avg GDP/capita (excl. {own})
              </Th>
              <Th
                id="a-level"
                tip={`${own}'s GDP per capita divided by the ${pg} average GDP per capita, times 100 (${pg} = 100).`}
                className="num"
                align="right"
              >
                Level index
              </Th>
            </tr>
          </thead>
          <tbody>
            {advancedYears.map((year) => {
              const g = growthByYear.get(year);
              const l = levelByYear.get(year);
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  <td className="num" data-cell="adv-growth">
                    {g ? <Signed n={g.own_growth} /> : <Na />}
                  </td>
                  <td className="num" data-cell="adv-avg-growth">
                    {g ? <Signed n={g.peer_avg} /> : <Na />}
                  </td>
                  <ComputedCell col="adv-diff" value={g ? <Signed n={g.diff_pp} /> : null} record={g} label={LABEL} bold />
                  <td className="num" data-cell="adv-gdp-pc">
                    {l ? whole(l.own_value) : <Na />}
                  </td>
                  <td className="num" data-cell="adv-avg-gdp-pc">
                    {l ? whole(l.peer_avg) : <Na />}
                  </td>
                  <LevelIndexCell col="adv-level" record={l} label={LABEL} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        {MARK.reconstructed} Reconstructed input: the year&apos;s comparison uses Czech or Slovak GDP per capita for 1990–1992, published
        separately by the World Bank for the Czechoslovak successor states. How those pre-1993 values were constructed is undocumented. They
        are shown, not excluded. &quot;—&quot;: no value for {own} or a peer (growth needs the year before as well).
      </Note>
      <NotesList label="Inherited source notes" items={inheritedNotes} />

      <TableTitle>GDP per capita vs {pg}, by cabinet</TableTitle>
      <Caption>Cabinet days as of {cabinetYears.asOf}.</Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="c" />
              <Th
                id="c-t"
                tip="Day-weighted average of the yearly Diff, each day in office weighted by that year's Diff, in percentage points."
                className="num"
              >
                Growth vs {pg}, t
              </Th>
              <Th
                id="c-t1"
                tip="Day-weighted average of the yearly Diff, each day in office weighted by the next year's Diff, in percentage points."
                className="num"
                align="right"
              >
                Growth vs {pg}, t+1
              </Th>
              <Th
                id="c-level"
                tip={`The GDP per capita level index (${pg} = 100) when the cabinet took over and when it handed over, and the change in index points.`}
                className="num"
                align="right"
              >
                Level: entry → exit (change)
              </Th>
            </tr>
          </thead>
          <tbody>
            {data.growthByCabinet.records.map((c) => {
              const cab = cabinets.get(c.cabinet_key);
              if (!cab) throw new Error(`cabinets.csv has no ${c.cabinet_key}`);
              return (
                <tr key={c.cabinet_key} data-cabinet={c.cabinet_key}>
                  <CabinetInfoCells cabinet={cab} from={c.formation_date} to={c.end_date} />
                  <GrowthAvgCell col="growth-t" avg={c.provisional_avg_vs_v4} summary={c} daysTotal={c.days_total} label={LABEL} />
                  <GrowthAvgCell col="growth-t1" avg={c.lag1.provisional_avg_vs_v4} summary={c.lag1} daysTotal={c.days_total} label={LABEL} />
                  <LevelEntryExitCell col="level" lags={levelLags.get(c.cabinet_key)} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <GrowthRuleNote peerGroup={pg} />
      <LevelRuleNote own={own} asOf={cabinetYears.asOf} />
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered under the growth rule, or fewer than {QUALIFYING_DAYS}{" "}
        days in office since 1990-01-01 for the level; shown for completeness, not comparable with full terms. {MARK.reconstructed} Uses a
        reconstructed year. &quot;—&quot;: no days covered, no value, or no majority year.
      </Note>
      <NotesList label="Inherited source notes" items={cabinetNotes} />
    </div>
  );
}

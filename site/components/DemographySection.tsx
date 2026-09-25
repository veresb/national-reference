import type { ReactNode } from "react";
import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetSummary, CabinetYears, DemographyData, LevelVsPeers, ObservationRecord } from "../lib/data.ts";
import { COUNTRY_SHORT, MARK, fixed1, fixed2, millions2, notesText } from "../lib/format.ts";
import {
  CabinetCell,
  CabinetHead,
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  LevelEntryExitCell,
  LevelIndexCell,
  LevelRuleNote,
  Na,
  Note,
  NotesList,
  RawCell,
  TableTitle,
  YearCell,
  YearHead,
  levelLagsByCabinet,
  rawNotes,
} from "./parts.tsx";
import { Th } from "./Th.tsx";

/** Rows from this year are in the main tables; earlier rows are in a closed <details> below each. */
const MAIN_FROM = 1990;

/**
 * The main table for rows from MAIN_FROM, then the earlier rows in a table with the same
 * columns inside a <details> element, closed by default. Plain HTML: no script needed.
 */
function SplitByYear({
  id,
  years,
  head,
  row,
}: {
  id: string;
  years: number[];
  head: ReactNode;
  row: (year: number) => ReactNode;
}) {
  const main = years.filter((y) => y >= MAIN_FROM);
  const earlier = years.filter((y) => y < MAIN_FROM);
  return (
    <>
      <div className="overflow-x-auto">
        <table className="stats" id={id}>
          <thead>{head}</thead>
          <tbody>{main.map(row)}</tbody>
        </table>
      </div>
      {earlier.length > 0 && (
        <details className="mt-2" id={`${id}-earlier`}>
          <summary className="cursor-pointer text-xs text-[var(--accent)]">
            Earlier years, {earlier[0]}–{earlier[earlier.length - 1]}
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="stats" id={`${id}-early`}>
              <thead>{head}</thead>
              <tbody>{earlier.map(row)}</tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}

export function DemographySection({
  data,
  cabinets,
  cabinetYears,
  terms,
  peerGroup,
  country,
}: {
  data: DemographyData;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  /** Cabinet terms (key, formation and end date) in order, from a cabinet summary. */
  terms: Pick<CabinetSummary, "cabinet_key" | "formation_date" | "end_date">[];
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const peers = peerGroup.members.filter((m) => m !== country);
  const pg = peerGroup.key;
  const tfrByYear = new Map(data.fertilityVsPeers.records.map((r) => [r.year, r]));
  const leByYear = new Map(data.lifeExpectancyVsPeers.records.map((r) => [r.year, r]));

  const rawLabels: [string, Map<number, ObservationRecord>][] = [
    ["population", data.population],
    ["fertility", data.fertility],
    ["life expectancy", data.lifeExpectancy],
  ];
  const standardYears = [...new Set(rawLabels.flatMap(([, s]) => [...s.keys()]))].sort((a, b) => a - b);
  const advancedYears = [...new Set([...tfrByYear.keys(), ...leByYear.keys()])].sort((a, b) => a - b);

  const sourceNotes = standardYears.flatMap((year) => rawNotes(year, own, rawLabels));
  const levelNotes = (label: string, rows: Map<number, LevelVsPeers>) =>
    advancedYears.flatMap((year) => {
      const r = rows.get(year);
      return r?.notes_inherited ? [`${year}: ${notesText(r.notes_inherited, label, year)}.`] : [];
    });
  const inheritedNotes = [...levelNotes("fertility", tfrByYear), ...levelNotes("life expectancy", leByYear)];
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].join(", ");

  const tfrLags = levelLagsByCabinet(data.fertilityVsPeers.byCabinet.records);
  const leLags = levelLagsByCabinet(data.lifeExpectancyVsPeers.byCabinet.records);
  const cabinetNotes = terms.flatMap((t) => {
    const name = cabinets.get(t.cabinet_key)?.displayName ?? t.cabinet_key;
    const tfr = tfrLags.get(t.cabinet_key)?.lag0.notes_inherited;
    const le = leLags.get(t.cabinet_key)?.lag0.notes_inherited;
    return [
      ...(tfr ? [`${name}, fertility: ${notesText(tfr, "fertility")}.`] : []),
      ...(le ? [`${name}, life expectancy: ${notesText(le, "life expectancy")}.`] : []),
    ];
  });

  const standardHead = (
    <tr>
      <YearHead id="ds" />
      <CabinetHead id="ds" />
      <Th id="ds-pop" tip={`${own}'s total midyear population, in millions of people.`} className="num">
        Population
      </Th>
      <Th
        id="ds-tfr"
        tip={`${own}'s total fertility rate: births a woman would have at current age-specific fertility rates, in births per woman.`}
        className="num"
      >
        Fertility rate
      </Th>
      <Th id="ds-le" tip={`${own}'s life expectancy at birth, both sexes, in years.`} className="num">
        Life expectancy
      </Th>
      <Th
        id="ds-tfr-idx"
        tip={`${own}'s fertility rate as an index of the other ${pg} members' unweighted mean in the same year (${pg} = 100).`}
        className="num"
        align="right"
      >
        Fertility vs {pg}
      </Th>
      <Th
        id="ds-le-idx"
        tip={`${own}'s life expectancy as an index of the other ${pg} members' unweighted mean in the same year (${pg} = 100).`}
        className="num"
        align="right"
      >
        Life expectancy vs {pg}
      </Th>
    </tr>
  );
  const standardRow = (year: number) => (
    <tr key={year} data-year={year}>
      <YearCell year={year} />
      <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
      <RawCell col="ds-pop" record={data.population.get(year)} format={millions2} />
      <RawCell col="ds-tfr" record={data.fertility.get(year)} format={fixed2} />
      <RawCell col="ds-le" record={data.lifeExpectancy.get(year)} format={fixed1} />
      <LevelIndexCell col="ds-tfr-idx" record={tfrByYear.get(year)} label="fertility" />
      <LevelIndexCell col="ds-le-idx" record={leByYear.get(year)} label="life expectancy" />
    </tr>
  );

  const advancedHead = (
    <tr>
      <YearHead id="da" />
      <Th id="da-tfr" tip={`${own}'s total fertility rate, in births per woman.`} className="num">
        Fertility {own}
      </Th>
      <Th id="da-tfr-avg" tip={`The unweighted mean fertility rate of the other ${pg} members, in births per woman.`} className="num">
        {pg} avg
      </Th>
      <Th id="da-tfr-idx" tip={`${own}'s fertility rate divided by the ${pg} average, times 100 (${pg} = 100).`} className="num">
        Index
      </Th>
      <Th id="da-le" tip={`${own}'s life expectancy at birth, in years.`} className="num">
        Life exp. {own}
      </Th>
      <Th id="da-le-avg" tip={`The unweighted mean life expectancy at birth of the other ${pg} members, in years.`} className="num" align="right">
        {pg} avg
      </Th>
      <Th id="da-le-idx" tip={`${own}'s life expectancy divided by the ${pg} average, times 100 (${pg} = 100).`} className="num" align="right">
        Index
      </Th>
    </tr>
  );
  const advancedRow = (year: number) => {
    const t = tfrByYear.get(year);
    const l = leByYear.get(year);
    return (
      <tr key={year} data-year={year}>
        <YearCell year={year} />
        <td className="num" data-cell="da-tfr">
          {t ? fixed2(t.own_value) : <Na />}
        </td>
        <td className="num" data-cell="da-tfr-avg">
          {t ? fixed2(t.peer_avg) : <Na />}
        </td>
        <LevelIndexCell col="da-tfr-idx" record={t} label="fertility" />
        <td className="num" data-cell="da-le">
          {l ? fixed1(l.own_value) : <Na />}
        </td>
        <td className="num" data-cell="da-le-avg">
          {l ? fixed1(l.peer_avg) : <Na />}
        </td>
        <LevelIndexCell col="da-le-idx" record={l} label="life expectancy" />
      </tr>
    );
  };

  return (
    <div>
      <TableTitle first>Standard</TableTitle>
      <Caption>
        {own}&apos;s own values. World Bank, vintage {vintageOf(rawLabels.flatMap(([, s]) => [...s.values()]))}. Rows from {MAIN_FROM};
        earlier years below the table.
      </Caption>
      <SplitByYear id="demography-standard" years={standardYears} head={standardHead} row={standardRow} />
      <NotesList label="Source footnotes" items={sourceNotes} />

      <TableTitle>Advanced: vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members ({peers.map((p) => COUNTRY_SHORT[p] ?? p).join(", ")}). Level
        vintage {vintageOf([...data.fertilityVsPeers.records, ...data.lifeExpectancyVsPeers.records])}.
      </Caption>
      <SplitByYear id="demography-advanced" years={advancedYears} head={advancedHead} row={advancedRow} />
      <NotesList label="Inherited source notes" items={inheritedNotes} />
      <Note>
        Before 1993, Czech and Slovak values refer to the territory of today&apos;s successor state. The World Bank cites the Czech and Slovak
        statistical offices, and Czechoslovakia collected vital statistics by constituent republic, so these values are treated as collected
        regional data, not reconstructions (a judgement, open to revision). &quot;—&quot;: no value for {own} or a peer.
      </Note>

      <TableTitle>Fertility and life expectancy vs {pg}, by cabinet</TableTitle>
      <Caption>Cabinet days as of {cabinetYears.asOf}.</Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="demography-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="dc" />
              <Th
                id="dc-tfr"
                tip={`The fertility level index (${pg} = 100) when the cabinet took over and when it handed over, and the change in index points.`}
                className="num"
                align="right"
              >
                Fertility: entry → exit (change)
              </Th>
              <Th
                id="dc-le"
                tip={`The life expectancy level index (${pg} = 100) when the cabinet took over and when it handed over, and the change in index points.`}
                className="num"
                align="right"
              >
                Life expectancy: entry → exit (change)
              </Th>
            </tr>
          </thead>
          <tbody>
            {terms.map((t) => {
              const cab = cabinets.get(t.cabinet_key);
              if (!cab) throw new Error(`cabinets.csv has no ${t.cabinet_key}`);
              return (
                <tr key={t.cabinet_key} data-cabinet={t.cabinet_key}>
                  <CabinetInfoCells cabinet={cab} from={t.formation_date} to={t.end_date} />
                  <LevelEntryExitCell col="tfr-level" lags={tfrLags.get(t.cabinet_key)} />
                  <LevelEntryExitCell col="le-level" lags={leLags.get(t.cabinet_key)} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <LevelRuleNote own={own} asOf={cabinetYears.asOf} />
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days in office since 1990-01-01; shown for completeness, not
        comparable with full terms. &quot;—&quot;: no value or no majority year.
      </Note>
      <NotesList label="Inherited source notes" items={cabinetNotes} />
    </div>
  );
}

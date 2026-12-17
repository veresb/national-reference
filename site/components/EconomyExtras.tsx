import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type { Cabinet, CabinetYears, EconomyExtraData } from "../lib/data.ts";
import { COUNTRY_SHORT, CURRENCY, INDICATOR_LABELS, MARK, fixed2, notesText } from "../lib/format.ts";
import {
  CabinetCell,
  CabinetHead,
  CabinetInfoCells,
  CabinetTableHead,
  Caption,
  ComputedCell,
  DiffRuleNote,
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
} from "./parts.tsx";
import { Th } from "./Th.tsx";

const label = (indicator: string) => INDICATOR_LABELS[indicator] ?? indicator;

/**
 * Investment, inflation and the exchange rate, shown inside the Economy section after
 * the GDP per capita tables. All gaps are in plain text colour, not green/red: a higher
 * investment rate or inflation is not simply good or bad, and the exchange rate has no
 * peer comparison at all (different currencies; Slovakia has used the euro since 2009).
 */
export function EconomyExtras({
  data,
  cabinets,
  cabinetYears,
  peerGroup,
  country,
}: {
  data: EconomyExtraData;
  cabinets: Map<string, Cabinet>;
  cabinetYears: CabinetYears;
  peerGroup: { key: string; members: string[] };
  country: string;
}) {
  const own = COUNTRY_SHORT[country] ?? country;
  const peers = peerGroup.members.filter((m) => m !== country);
  const pg = peerGroup.key;
  const cur = CURRENCY[country] ?? "national currency";
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].sort().join(", ");

  const inv = data.investmentVsPeers;
  const infl = data.inflationVsPeers;
  const invByYear = new Map(inv.records.map((r) => [r.year, r]));
  const inflByYear = new Map(infl.records.map((r) => [r.year, r]));

  const standardYears = [
    ...new Set([...data.investment.keys(), ...data.inflation.keys(), ...data.exchangeRate.keys()]),
  ].sort((a, b) => a - b);
  const advancedYears = [...new Set([...invByYear.keys(), ...inflByYear.keys()])].sort((a, b) => a - b);

  const inheritedNotes = advancedYears.flatMap((year) => [
    ...(invByYear.get(year)?.notes_inherited ? [`Investment ${year}: ${notesText(invByYear.get(year)!.notes_inherited!, label("gfcf_gdp"), year)}.`] : []),
    ...(inflByYear.get(year)?.notes_inherited
      ? [`Inflation ${year} (inputs ${year - 1}–${year}): ${notesText(inflByYear.get(year)!.notes_inherited!, label("hicp_index"))}.`]
      : []),
  ]);

  const invByCab = new Map(inv.byCabinet.records.map((r) => [r.cabinet_key, r]));
  const inflByCab = new Map(infl.byCabinet.records.map((r) => [r.cabinet_key, r]));
  const cabinetRows = infl.byCabinet.records;

  return (
    <div>
      <TableTitle>Investment, inflation and exchange rate</TableTitle>
      <Caption>
        {own}&apos;s own values. AMECO (European Commission); vintage{" "}
        {vintageOf([...data.investment.values(), ...data.exchangeRate.values(), ...data.inflation.values()])}. Actual outturns only; the
        Commission&apos;s forecasts are not shown.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-extra-standard">
          <thead>
            <tr>
              <YearHead id="xs" />
              <CabinetHead id="xs" />
              <Th
                id="xs-inv"
                tip={`${own}'s gross fixed capital formation (investment in buildings, machinery and other fixed assets, whole economy) as a percentage of GDP, both at current prices. Computed from two AMECO series.`}
                className="num"
              >
                Investment (% GDP)
              </Th>
              <Th
                id="xs-infl"
                tip={`${own}'s inflation: the year-on-year change of the Harmonised Index of Consumer Prices (annual average), in per cent.`}
                className="num"
              >
                Inflation (HICP, %)
              </Th>
              <Th id="xs-fx" tip={`The annual average exchange rate: units of ${cur} per one euro. A higher value is a weaker ${cur}.`} className="num">
                {cur} per EUR
              </Th>
              <Th
                id="xs-fx-chg"
                tip={`The year-on-year change of the ${cur} per euro rate, in per cent. Positive: the ${cur} weakened against the euro.`}
                className="num"
                align="right"
              >
                {cur}/EUR change (%)
              </Th>
            </tr>
          </thead>
          <tbody>
            {standardYears.map((year) => {
              const i = data.inflation.get(year);
              const f = data.exchangeChange.get(year);
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
                  <RawCell col="xs-inv" record={data.investment.get(year)} format={fixed2} />
                  <td className="num" data-cell="xs-infl">
                    {i ? <Signed n={i.change_pct} neutral /> : <Na />}
                  </td>
                  <RawCell col="xs-fx" record={data.exchangeRate.get(year)} format={fixed2} />
                  <td className="num" data-cell="xs-fx-chg">
                    {f ? <Signed n={f.change_pct} neutral /> : <Na />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        Inflation is computed from the HICP index (the source publishes the index, not the rate); it starts in 1996 for Hungary. No {pg}
        comparison is made for the exchange rate: the members have different currencies (and Slovakia has used the euro since 2009), so a
        gap or index would not mean anything. &quot;—&quot;: no value.
      </Note>

      <TableTitle>Investment and inflation: advanced, vs {pg}</TableTitle>
      <Caption>
        {own} compared with the unweighted mean of the other {pg} members ({peers.map((p) => COUNTRY_SHORT[p] ?? p).join(", ")}).
        Investment vintage {vintageOf(inv.records)}; inflation vintage {vintageOf(infl.records)}.
      </Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-extra-advanced">
          <thead>
            <tr>
              <YearHead id="xa" />
              <Th id="xa-inv" tip={`${own}'s investment rate, % of GDP.`} className="num">
                Investment {own}
              </Th>
              <Th id="xa-inv-avg" tip={`The unweighted mean investment rate of the other ${pg} members, % of GDP.`} className="num">
                {pg} avg
              </Th>
              <Th id="xa-inv-diff" tip={`${own}'s investment rate minus the ${pg} average, in percentage points of GDP.`} className="num">
                Gap (pp)
              </Th>
              <Th id="xa-infl" tip={`${own}'s HICP inflation, in per cent.`} className="num">
                Inflation {own}
              </Th>
              <Th id="xa-infl-avg" tip={`The unweighted mean HICP inflation of the other ${pg} members, in per cent.`} className="num">
                {pg} avg
              </Th>
              <Th
                id="xa-infl-diff"
                tip={`${own}'s inflation minus the ${pg} average, in percentage points. Positive: faster price growth than the average.`}
                className="num"
                align="right"
              >
                Diff (pp)
              </Th>
            </tr>
          </thead>
          <tbody>
            {advancedYears.map((year) => {
              const a = invByYear.get(year);
              const b = inflByYear.get(year);
              return (
                <tr key={year} data-year={year}>
                  <YearCell year={year} />
                  <td className="num" data-cell="xa-inv">
                    {a ? fixed2(a.own_value) : <Na />}
                  </td>
                  <td className="num" data-cell="xa-inv-avg">
                    {a ? fixed2(a.peer_avg) : <Na />}
                  </td>
                  <ComputedCell
                    col="xa-inv-diff"
                    value={a ? <Signed n={a.diff_pp} neutral /> : null}
                    record={a}
                    label={label("gfcf_gdp")}
                    year={year}
                    bold
                  />
                  <td className="num" data-cell="xa-infl">
                    {b ? <Signed n={b.own_growth} neutral /> : <Na />}
                  </td>
                  <td className="num" data-cell="xa-infl-avg">
                    {b ? <Signed n={b.peer_avg} neutral /> : <Na />}
                  </td>
                  <ComputedCell
                    col="xa-infl-diff"
                    value={b ? <Signed n={b.diff_pp} neutral /> : null}
                    record={b}
                    label={label("hicp_index")}
                    bold
                  />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        Gaps are in plain text colour, not green/red: a higher investment rate or faster inflation is not simply good or bad. Inflation
        needs the year before as well, and every {pg} member must have a HICP value, so the comparison starts in 1998 (Slovakia&apos;s series
        begins in 1997). &quot;—&quot;: no value for {own} or a peer.
      </Note>
      <NotesList label="Inherited source notes" items={inheritedNotes} />

      <TableTitle>Investment and inflation vs {pg}, by cabinet</TableTitle>
      <Caption>Cabinet days as of {cabinetYears.asOf}.</Caption>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-extra-cabinets">
          <thead>
            <tr>
              <CabinetTableHead id="xc" />
              <Th
                id="xc-inv-t"
                tip={`Investment rate (% of GDP): day-weighted average gap to the ${pg} average, each day in office weighted by that year's gap, in percentage points.`}
                className="num"
              >
                Investment gap, t
              </Th>
              <Th
                id="xc-inv-t1"
                tip={`Investment rate (% of GDP): day-weighted average gap to the ${pg} average, each day in office weighted by the next year's gap, in percentage points.`}
                className="num"
              >
                Investment gap, t+1
              </Th>
              <Th
                id="xc-infl-t"
                tip={`Inflation: day-weighted average of the yearly Diff to the ${pg} average, each day in office weighted by that year's Diff, in percentage points.`}
                className="num"
              >
                Inflation diff, t
              </Th>
              <Th
                id="xc-infl-t1"
                tip={`Inflation: day-weighted average of the yearly Diff to the ${pg} average, each day in office weighted by the next year's Diff, in percentage points.`}
                className="num"
                align="right"
              >
                Inflation diff, t+1
              </Th>
            </tr>
          </thead>
          <tbody>
            {cabinetRows.map((c) => {
              const cab = cabinets.get(c.cabinet_key);
              if (!cab) throw new Error(`cabinets.csv has no ${c.cabinet_key}`);
              const iv = invByCab.get(c.cabinet_key);
              const fl = inflByCab.get(c.cabinet_key);
              if (!iv || !fl) throw new Error(`Investment/inflation cabinet summaries lack ${c.cabinet_key}`);
              return (
                <tr key={c.cabinet_key} data-cabinet={c.cabinet_key}>
                  <CabinetInfoCells cabinet={cab} from={c.formation_date} to={c.end_date} />
                  <GrowthAvgCell col="inv-t" avg={iv.provisional_avg_vs_v4} summary={iv} daysTotal={iv.days_total} label={label("gfcf_gdp")} neutral />
                  <GrowthAvgCell
                    col="inv-t1"
                    avg={iv.lag1.provisional_avg_vs_v4}
                    summary={iv.lag1}
                    daysTotal={iv.days_total}
                    label={label("gfcf_gdp")}
                    neutral
                  />
                  <GrowthAvgCell col="infl-t" avg={fl.provisional_avg_vs_v4} summary={fl} daysTotal={fl.days_total} label={label("hicp_index")} neutral />
                  <GrowthAvgCell
                    col="infl-t1"
                    avg={fl.lag1.provisional_avg_vs_v4}
                    summary={fl.lag1}
                    daysTotal={fl.days_total}
                    label={label("hicp_index")}
                    neutral
                  />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <DiffRuleNote peerGroup={pg} />
      <GrowthRuleNote peerGroup={pg} />
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered; shown for completeness, not comparable with full
        terms. &quot;—&quot;: no days covered. Values are shown in plain colour, not green/red.
      </Note>
    </div>
  );
}

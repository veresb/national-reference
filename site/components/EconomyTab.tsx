import type { ReactNode } from "react";
import { QUALIFYING_DAYS } from "../../scripts/lib/qualification.ts";
import type {
  Cabinet,
  CabinetLevelSummary,
  CabinetYears,
  EconomyData,
  InheritedNotes,
  ObservationRecord,
} from "../lib/data.ts";
import { COUNTRY_SHORT, INDICATOR_LABELS, MARK, billions1, fixed2, millions2, notesText, sign, signed, whole } from "../lib/format.ts";
import { Th } from "./Th.tsx";

function Mark({ kind, title }: { kind: keyof typeof MARK; title?: string }) {
  return (
    <span className="mark" title={title}>
      {" "}
      {MARK[kind]}
    </span>
  );
}

function Na({ title }: { title?: string }) {
  return (
    <span className="na" title={title}>
      —
    </span>
  );
}

function Signed({ n }: { n: number }) {
  return <span className={sign(n)}>{signed(n)}</span>;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="mt-1.5 max-w-4xl text-xs leading-relaxed text-[var(--muted)]">{children}</p>;
}

/** Cabinets in office in a year, compact names joined, full names in the tooltip. */
function CabinetCell({ keys, cabinets }: { keys: string[]; cabinets: Map<string, Cabinet> }) {
  const cs = keys.map((k) => {
    const c = cabinets.get(k);
    if (!c) throw new Error(`cabinets.csv has no ${k}`);
    return c;
  });
  return <td title={cs.map((c) => c.fullName).join(" / ")}>{cs.map((c) => c.displayName).join(" / ")}</td>;
}

export function EconomyTab({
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
  const avgLabel = `${peerGroup.key} avg (excl. ${own})`;

  // ---- year tables ----
  const growthByYear = new Map(data.growth.map((g) => [g.year, g]));
  const levelByYear = new Map(data.level.map((l) => [l.year, l]));
  // Standard: the years GDP per capita exists. Advanced: the years either statistic exists.
  const standardYears = [...data.gdpPerCapita.keys()].sort((a, b) => a - b);
  const advancedYears = [...new Set([...growthByYear.keys(), ...levelByYear.keys()])].sort((a, b) => a - b);
  const rawLabels: [string, Map<number, ObservationRecord>][] = [
    ["population", data.population],
    ["GDP", data.gdp],
    ["GDP per capita", data.gdpPerCapita],
  ];
  /** GDP per capita inherits the footnotes of the series it is derived from (derived_series.csv). */
  const inheritedByGdpPc = (year: number) =>
    data.gdpPerCapitaInputs.flatMap(({ indicator, series }) =>
      (series.get(year)?.notes ?? []).map((n) => `inherited from ${INDICATOR_LABELS[indicator] ?? indicator}: ${n.text}`),
    );
  const sourceNotes = standardYears.flatMap((year) => [
    ...rawLabels.flatMap(([label, series]) =>
      (series.get(year)?.notes ?? []).map((n) => `${year} ${own} ${label}: ${n.text}`),
    ),
    ...inheritedByGdpPc(year).map((t) => `${year} ${own} GDP per capita, ${t}`),
  ]);
  const inheritedNotes = advancedYears.flatMap((year) => {
    const l = levelByYear.get(year);
    const g = growthByYear.get(year);
    return [
      ...(l?.notes_inherited ? [`Level ${year}: ${notesText(l.notes_inherited, "GDP per capita", year)}`] : []),
      ...(g?.notes_inherited
        ? [`Growth ${year} (inputs ${year - 1}–${year}): ${notesText(g.notes_inherited, "GDP per capita")}`]
        : []),
    ];
  });
  const vintageOf = (rows: { vintage: string }[]) => [...new Set(rows.map((r) => r.vintage))].join(", ");
  const rawVintages = vintageOf(rawLabels.flatMap(([, series]) => [...series.values()]));

  /** A raw value cell: § when the source record, or a series it is derived from, carries a footnote. */
  const rawCell = (
    col: string,
    series: Map<number, ObservationRecord>,
    year: number,
    format: (v: number) => string,
    inherited: string[] = [],
  ) => {
    const r = series.get(year);
    const notes = [...(r?.notes ?? []).map((n) => n.text), ...inherited];
    return (
      <td className="num" data-cell={col}>
        {r ? (
          <>
            {format(r.value)}
            {notes.length > 0 && <Mark kind="notes" title={notes.join(" ")} />}
          </>
        ) : (
          <Na />
        )}
      </td>
    );
  };

  const levelCell = (col: string, year: number) => {
    const l = levelByYear.get(year);
    return (
      <td className="num" data-cell={col}>
        {l ? (
          <>
            {fixed2(l.index)}
            {l.flags.includes("reconstructed") && <Mark kind="reconstructed" title="reconstructed input" />}
            {l.notes_inherited && <Mark kind="notes" title="inherited source notes" />}
          </>
        ) : (
          <Na />
        )}
      </td>
    );
  };

  // ---- cabinet table ----
  const levelRows = new Map<string, { lag0?: CabinetLevelSummary; lag1?: CabinetLevelSummary }>();
  for (const r of data.levelByCabinet.records) {
    const e = levelRows.get(r.cabinet_key) ?? {};
    if (r.lag === 0) e.lag0 = r;
    if (r.lag === 1) e.lag1 = r;
    levelRows.set(r.cabinet_key, e);
  }
  // Per cabinet, in table order: growth t and t+1 (both shown as columns), then the level
  // under lag 0 (lag 1 is in the cell's tooltip).
  const cabinetNotes = data.growthByCabinet.records.flatMap((c) => {
    const name = cabinets.get(c.cabinet_key)?.displayName ?? c.cabinet_key;
    const level = levelRows.get(c.cabinet_key)?.lag0?.notes_inherited;
    return [
      ...(c.notes_inherited ? [`${name}, growth t: ${notesText(c.notes_inherited, "GDP per capita")}`] : []),
      ...(c.lag1.notes_inherited ? [`${name}, growth t+1: ${notesText(c.lag1.notes_inherited, "GDP per capita")}`] : []),
      ...(level ? [`${name}, level: ${notesText(level, "GDP per capita")}`] : []),
    ];
  });
  const levelText = (r: CabinetLevelSummary) =>
    `${r.entry_index === null ? "—" : fixed2(r.entry_index)} → ${r.exit_index === null ? "—" : fixed2(r.exit_index)} (${
      r.change === null ? "—" : signed(r.change)
    })`;

  const avgCell = (
    col: string,
    avg: number | null,
    reconstructed: boolean,
    qualified: boolean,
    daysCovered: number,
    daysTotal: number,
    notes: InheritedNotes[] | undefined,
  ) => {
    const title =
      `${daysCovered} of ${daysTotal} days covered` +
      (notes ? `. Inherited source notes: ${notesText(notes, "GDP per capita")}` : "");
    if (avg === null)
      return (
        <td className="num" data-cell={col}>
          <Na title={title} />
        </td>
      );
    return (
      <td className={`num${qualified ? "" : " unq"}`} title={title} data-cell={col}>
        <Signed n={avg} />
        {!qualified && <Mark kind="unqualified" />}
        {reconstructed && <Mark kind="reconstructed" />}
        {notes && <Mark kind="notes" />}
      </td>
    );
  };

  return (
    <div>
      <h2 className="mb-1 text-base font-bold">Standard</h2>
      <p className="mb-2 text-xs text-[var(--muted)]">
        {own}&apos;s own values. World Bank, PPP in constant 2021 international $; vintage {rawVintages}.
      </p>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-standard">
          <thead>
            <tr>
              <Th id="s-year" tip="Calendar year of the observation." className="sticky-col">
                Year
              </Th>
              <Th id="s-cabinet" tip="The cabinet or cabinets in office during the year; hover a name for the full title.">
                Cabinet
              </Th>
              <Th id="s-pop" tip={`${own}'s total midyear population, in millions of people.`} className="num">
                Population
              </Th>
              <Th
                id="s-gdp"
                tip={`${own}'s GDP at purchasing power parity, in billions of constant 2021 international dollars.`}
                className="num"
              >
                GDP (PPP)
              </Th>
              <Th
                id="s-gdppc"
                tip={`${own}'s GDP per person at purchasing power parity, in constant 2021 international dollars.`}
                className="num"
              >
                GDP/capita (PPP)
              </Th>
              <Th id="s-growth" tip={`${own}'s real GDP per capita growth on the previous year, in per cent.`} className="num" align="right">
                GDP/capita growth
              </Th>
              <Th
                id="s-level"
                tip={`${own}'s GDP per capita as an index of the other ${peerGroup.key} members' unweighted mean in the same year (${peerGroup.key} = 100).`}
                className="num"
                align="right"
              >
                Level vs {peerGroup.key}
              </Th>
            </tr>
          </thead>
          <tbody>
            {standardYears.map((year) => {
              const g = growthByYear.get(year);
              return (
                <tr key={year} data-year={year}>
                  <th scope="row" className="sticky-col font-normal">
                    {year}
                  </th>
                  <CabinetCell keys={cabinetYears.byYear.get(year) ?? []} cabinets={cabinets} />
                  {rawCell("std-population", data.population, year, millions2)}
                  {rawCell("std-gdp", data.gdp, year, billions1)}
                  {rawCell("std-gdp-pc", data.gdpPerCapita, year, whole, inheritedByGdpPc(year))}
                  <td className="num" data-cell="std-growth">
                    {g ? <Signed n={g.own_growth} /> : <Na />}
                  </td>
                  {levelCell("std-level", year)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sourceNotes.length > 0 && (
        <Note>
          {MARK.notes} Source footnotes: {sourceNotes.join(" ")}
        </Note>
      )}

      <h2 className="mb-1 mt-8 text-base font-bold">Advanced: vs {peerGroup.key}</h2>
      <p className="mb-2 text-xs text-[var(--muted)]">
        {own} compared with the unweighted mean of the other {peerGroup.key} members ({peers.map((p) => COUNTRY_SHORT[p] ?? p).join(", ")}).
        Growth vintage {vintageOf(data.growth)}; level vintage {vintageOf(data.level)}.
      </p>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-advanced">
          <thead>
            <tr>
              <Th id="a-year" tip="Calendar year of the observation." className="sticky-col">
                Year
              </Th>
              <Th id="a-growth" tip={`${own}'s real GDP per capita growth on the previous year, in per cent.`} className="num">
                GDP/capita growth
              </Th>
              <Th
                id="a-avg-growth"
                tip={`The unweighted mean real GDP per capita growth of the other ${peerGroup.key} members, in per cent.`}
                className="num"
              >
                {peerGroup.key} avg growth (excl. {own})
              </Th>
              <Th id="a-diff" tip={`${own}'s growth minus the ${peerGroup.key} average growth, in percentage points.`} className="num">
                Diff (pp)
              </Th>
              <Th
                id="a-gdppc"
                tip={`${own}'s GDP per person at purchasing power parity, in constant 2021 international dollars.`}
                className="num"
              >
                GDP/capita
              </Th>
              <Th
                id="a-avg-gdppc"
                tip={`The unweighted mean GDP per capita of the other ${peerGroup.key} members, in constant 2021 international dollars (PPP).`}
                className="num"
                align="right"
              >
                {peerGroup.key} avg GDP/capita (excl. {own})
              </Th>
              <Th
                id="a-level"
                tip={`${own}'s GDP per capita divided by the ${peerGroup.key} average GDP per capita, times 100 (${peerGroup.key} = 100).`}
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
                  <th scope="row" className="sticky-col font-normal">
                    {year}
                  </th>
                  <td className="num" data-cell="adv-growth">
                    {g ? <Signed n={g.own_growth} /> : <Na />}
                  </td>
                  <td className="num" data-cell="adv-avg-growth">
                    {g ? <Signed n={g.peer_avg} /> : <Na />}
                  </td>
                  <td className="num font-semibold" data-cell="adv-diff">
                    {g ? (
                      <>
                        <Signed n={g.diff_pp} />
                        {g.flags.includes("reconstructed") && <Mark kind="reconstructed" title="reconstructed input" />}
                        {g.notes_inherited && <Mark kind="notes" title="inherited source notes" />}
                      </>
                    ) : (
                      <Na />
                    )}
                  </td>
                  <td className="num" data-cell="adv-gdp-pc">
                    {l ? whole(l.own_value) : <Na />}
                  </td>
                  <td className="num" data-cell="adv-avg-gdp-pc">
                    {l ? whole(l.peer_avg) : <Na />}
                  </td>
                  {levelCell("adv-level", year)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        {MARK.reconstructed} Reconstructed input: the year&apos;s comparison uses Czech or Slovak GDP per capita for 1990–1992, published
        separately by the World Bank for the Czechoslovak successor states. How those pre-1993 values were constructed is undocumented.
        They are shown, not excluded. &quot;—&quot;: no value for {own} or a peer (growth needs the year before as well).
      </Note>
      {inheritedNotes.length > 0 && (
        <Note>
          {MARK.notes} Inherited source notes: {inheritedNotes.join(". ")}.
        </Note>
      )}

      <h2 className="mb-1 mt-8 text-base font-bold">GDP per capita vs {peerGroup.key}, by cabinet</h2>
      <p className="mb-2 text-xs text-[var(--muted)]">Cabinet days as of {cabinetYears.asOf}.</p>
      <div className="overflow-x-auto">
        <table className="stats" id="economy-cabinets">
          <thead>
            <tr>
              <Th id="c-cabinet" tip="The cabinet; hover a name for the full title." className="sticky-col">
                Cabinet
              </Th>
              <Th id="c-pm" tip="The prime minister who led the cabinet.">
                PM
              </Th>
              <Th id="c-from" tip="The day the cabinet was formed, when its ministers were appointed.">
                From
              </Th>
              <Th id="c-to" tip="The day before the next cabinet was formed.">
                To
              </Th>
              <Th
                id="c-t"
                tip={`Day-weighted average of the yearly Diff, each day in office weighted by that year's Diff, in percentage points.`}
                className="num"
              >
                Growth vs {peerGroup.key}, t
              </Th>
              <Th
                id="c-t1"
                tip={`Day-weighted average of the yearly Diff, each day in office weighted by the next year's Diff, in percentage points.`}
                className="num"
                align="right"
              >
                Growth vs {peerGroup.key}, t+1
              </Th>
              <Th
                id="c-level"
                tip={`The GDP per capita level index (${peerGroup.key} = 100) when the cabinet took over and when it handed over, and the change in index points.`}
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
              const lv = levelRows.get(c.cabinet_key);
              if (!lv?.lag0 || !lv.lag1) throw new Error(`No level summary for ${c.cabinet_key}`);
              const { lag0, lag1 } = lv;
              const lag1Marks =
                (lag1.flags.includes("reconstructed") ? ` ${MARK.reconstructed}` : "") + (lag1.notes_inherited ? ` ${MARK.notes}` : "");
              const levelTitle =
                lag0.majority_years.length === 0
                  ? "no majority year"
                  : `t: ${lag0.entry_year} → ${lag0.exit_year}; t+1: ${lag1.entry_year} → ${lag1.exit_year}: ${levelText(lag1)}${lag1Marks}`;
              return (
                <tr key={c.cabinet_key} data-cabinet={c.cabinet_key}>
                  <th scope="row" className="sticky-col font-normal" title={cab.fullName}>
                    {cab.displayName}
                  </th>
                  <td>{c.prime_minister}</td>
                  <td>{c.formation_date}</td>
                  <td>{c.end_date ?? "in office"}</td>
                  {avgCell(
                    "growth-t",
                    c.provisional_avg_vs_v4,
                    c.flags.includes("reconstructed"),
                    c.qualified,
                    c.days_covered,
                    c.days_total,
                    c.notes_inherited,
                  )}
                  {avgCell(
                    "growth-t1",
                    c.lag1.provisional_avg_vs_v4,
                    c.lag1.flags.includes("reconstructed"),
                    c.lag1.qualified,
                    c.lag1.days_covered,
                    c.days_total,
                    c.lag1.notes_inherited,
                  )}
                  <td className={`num${lag0.qualified ? "" : " unq"}`} title={levelTitle} data-cell="level">
                    {lag0.majority_years.length === 0 ? (
                      <Na />
                    ) : (
                      <>
                        <span data-cell="level-entry">{lag0.entry_index === null ? "—" : fixed2(lag0.entry_index)}</span>
                        {" → "}
                        <span data-cell="level-exit">{lag0.exit_index === null ? "—" : fixed2(lag0.exit_index)}</span>{" "}
                        (
                        <span data-cell="level-change">
                          {lag0.change === null ? <Na /> : <Signed n={lag0.change} />}
                        </span>
                        )
                        {!lag0.qualified && <Mark kind="unqualified" />}
                        {lag0.flags.includes("reconstructed") && <Mark kind="reconstructed" />}
                        {lag0.notes_inherited && <Mark kind="notes" />}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>
        Growth columns. The same-year rule (t) assumes a cabinet&apos;s record is best reflected in the years it governed: each day in
        office in a year is weighted by that year&apos;s Diff. The following-year rule (t+1) assumes policy works with a lag: each day in
        office in a year is weighted by the next year&apos;s Diff. Neither rule is presented as the correct one; both are shown side by
        side. Every value is a provisional average vs {peerGroup.key}: the day-weighted mean of the yearly Diff, counting only days whose
        Diff year has a value. Hover over a value to see how many of the cabinet&apos;s days since 1990-01-01 it covers. The averages are
        descriptive, not causal, and are not the final cumulative statistic, which is not yet specified.
      </Note>
      <Note>
        Level column. Each year belongs to the cabinet in office for most of its days; a cabinet&apos;s entry index is {own}&apos;s level
        index in the year before its first such year and its exit index is the one in its last, so each cabinet enters where the previous
        one left and the changes (in index points) add up over the whole period. Hover for the t+1 rule (both years one later) and the
        years used. The current year&apos;s majority depends on the days counted so far (as of {cabinetYears.asOf}).
      </Note>
      <Note>
        {MARK.unqualified} <em>Italic</em>: fewer than {QUALIFYING_DAYS} days covered under the growth rule, or fewer than{" "}
        {QUALIFYING_DAYS} days in office since 1990-01-01 for the level; shown for completeness, not comparable with full terms.{" "}
        {MARK.reconstructed} Uses a reconstructed year. &quot;—&quot;: no days covered, no value, or no majority year.
        {cabinetNotes.length > 0 && (
          <>
            {" "}
            {MARK.notes} Inherited source notes: {cabinetNotes.join(". ")}.
          </>
        )}
      </Note>
    </div>
  );
}

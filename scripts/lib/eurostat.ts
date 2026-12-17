/**
 * Eurostat dissemination API (JSON-stat 2.0): the series we ingest and a parser for the
 * response. One request per dataset, filtered server-side to the V4 and to the dimensions
 * we need, so every country in a series shares one vintage.
 */
import type { IndicatorKey, Note, NoteCode } from "./records.ts";

export const EUROSTAT_API = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";

/** Eurostat geo code -> ISO3. */
export const GEO_TO_ISO3: Record<string, string> = { HU: "HUN", CZ: "CZE", PL: "POL", SK: "SVK" };

export interface EurostatSeries {
  indicator: IndicatorKey;
  /** Our series code: the dataset, plus the category when one response holds several series. */
  source_series: string;
  unit: string;
  /** Dimension -> category that picks this series out of the response. */
  select: Record<string, string>;
}

export interface EurostatRequest {
  dataset: string;
  /** Server-side filters (dimension -> categories); geo is added by the ingest. */
  filters: Record<string, string[]>;
  series: EurostatSeries[];
}

export const EUROSTAT_REQUESTS: EurostatRequest[] = [
  // Labour. Both are Labour Force Survey series. The current datasets start in 2009 for
  // the V4 (the 2021 survey regulation's revision); the "_h" datasets hold the earlier
  // 1992-2020 history on the previous methodology. They overlap 2009-2020 with different
  // values, so they are kept as separate series, never spliced.
  {
    dataset: "une_rt_a",
    filters: { age: ["Y15-74"], sex: ["T"], unit: ["PC_ACT"] },
    series: [
      {
        indicator: "unemployment_rate",
        source_series: "une_rt_a",
        unit: "% of labour force, aged 15-74",
        select: { age: "Y15-74", sex: "T", unit: "PC_ACT" },
      },
    ],
  },
  {
    dataset: "une_rt_a_h",
    filters: { age: ["Y15-74"], sex: ["T"], unit: ["PC_ACT"] },
    series: [
      {
        indicator: "unemployment_rate",
        source_series: "une_rt_a_h",
        unit: "% of labour force, aged 15-74",
        select: { age: "Y15-74", sex: "T", unit: "PC_ACT" },
      },
    ],
  },
  {
    dataset: "lfsi_emp_a",
    filters: { age: ["Y20-64"], sex: ["T"], indic_em: ["EMP_LFS"], unit: ["PC_POP"] },
    series: [
      {
        indicator: "employment_rate",
        source_series: "lfsi_emp_a",
        unit: "% of population, aged 20-64",
        select: { age: "Y20-64", sex: "T", indic_em: "EMP_LFS", unit: "PC_POP" },
      },
    ],
  },
  {
    dataset: "lfsi_emp_a_h",
    filters: { age: ["Y20-64"], sex: ["T"], indic_em: ["EMP_LFS"], unit: ["PC_POP"] },
    series: [
      {
        indicator: "employment_rate",
        source_series: "lfsi_emp_a_h",
        unit: "% of population, aged 20-64",
        select: { age: "Y20-64", sex: "T", indic_em: "EMP_LFS", unit: "PC_POP" },
      },
    ],
  },
  // Living standards: price level and real expenditure per capita in PPS (EU27_2020 = 100).
  // Whole numbers, as Eurostat publishes them.
  {
    dataset: "prc_ppp_ind_1",
    filters: { indic_ppp: ["VI_PPS_EU27_2020_HAB"], ppp_cat18: ["A01", "GDP"] },
    series: [
      {
        indicator: "aic_pc_pps_eu",
        source_series: "prc_ppp_ind_1.A01",
        unit: "Index, EU27 (2020) = 100: actual individual consumption per capita in PPS",
        select: { indic_ppp: "VI_PPS_EU27_2020_HAB", ppp_cat18: "A01" },
      },
      {
        indicator: "gdp_pc_pps_eu",
        source_series: "prc_ppp_ind_1.GDP",
        unit: "Index, EU27 (2020) = 100: GDP per capita in PPS",
        select: { indic_ppp: "VI_PPS_EU27_2020_HAB", ppp_cat18: "GDP" },
      },
    ],
  },
  // Inequality and poverty (EU-SILC; the year is the survey year, incomes refer to the year before).
  {
    dataset: "ilc_di12",
    filters: { age: ["TOTAL"], statinfo: ["GINI_HND"] },
    series: [
      {
        indicator: "gini",
        source_series: "ilc_di12",
        unit: "Gini coefficient of equivalised disposable income, points (0-100)",
        select: { age: "TOTAL", statinfo: "GINI_HND" },
      },
    ],
  },
  {
    dataset: "ilc_peps01n",
    filters: { age: ["TOTAL"], sex: ["T"], unit: ["PC"] },
    series: [
      {
        indicator: "arope",
        source_series: "ilc_peps01n",
        unit: "% of persons, all ages (2030 definition)",
        select: { age: "TOTAL", sex: "T", unit: "PC" },
      },
    ],
  },
  {
    dataset: "ilc_peps01",
    filters: { age: ["TOTAL"], sex: ["T"], unit: ["PC"] },
    series: [
      {
        indicator: "arope",
        source_series: "ilc_peps01",
        unit: "% of persons, all ages (Europe 2020 definition)",
        select: { age: "TOTAL", sex: "T", unit: "PC" },
      },
    ],
  },
];

export function requestUrl(req: EurostatRequest, geos: string[]): string {
  const params = [
    "format=JSON",
    "lang=EN",
    ...geos.map((g) => `geo=${g}`),
    ...Object.entries(req.filters).flatMap(([dim, cats]) => cats.map((c) => `${dim}=${c}`)),
  ];
  return `${EUROSTAT_API}/${req.dataset}?${params.join("&")}`;
}

interface JsonStat {
  version?: string;
  class?: string;
  updated?: string;
  value?: Record<string, number | null>;
  status?: Record<string, string>;
  id?: string[];
  size?: number[];
  dimension?: Record<string, { category: { index: Record<string, number> } }>;
  extension?: { status?: { label?: Record<string, string> } };
  error?: unknown;
}

export interface ParsedObservation {
  geo: string;
  year: number;
  value: number;
  /** Eurostat status flag(s), e.g. "b", "p", "be"; absent when the value is unflagged. */
  flag?: string;
}

export interface ParsedSeries {
  indicator: IndicatorKey;
  source_series: string;
  unit: string;
  observations: ParsedObservation[];
}

export interface ParsedResponse {
  /** The dataset's own update date (YYYY-MM-DD, as written in the response). */
  vintage: string;
  /** Flag -> Eurostat's label for it, as given in the response. */
  flagLabels: Record<string, string>;
  series: ParsedSeries[];
}

/** JSON-stat dataset -> the observations of each requested series. */
export function parseResponse(text: string, req: EurostatRequest): ParsedResponse {
  const d = JSON.parse(text) as JsonStat;
  const where = `Eurostat ${req.dataset}`;
  if (d.error || d.class !== "dataset" || !d.id || !d.size || !d.dimension || !d.value) {
    throw new Error(`${where}: unexpected response: ${text.slice(0, 300)}`);
  }
  const vintage = /^(\d{4}-\d{2}-\d{2})T/.exec(d.updated ?? "")?.[1];
  if (!vintage) throw new Error(`${where}: no usable "updated" (${d.updated})`);
  const ids = d.id;
  const cats = ids.map((id) => {
    const index = d.dimension![id]!.category.index;
    const byPos: string[] = [];
    for (const [code, pos] of Object.entries(index)) byPos[pos] = code;
    return byPos;
  });
  const dimOf = (name: string) => {
    const i = ids.indexOf(name);
    if (i < 0) throw new Error(`${where}: no dimension ${name}`);
    return i;
  };
  const geoDim = dimOf("geo");
  const timeDim = dimOf("time");
  const flagLabels = d.extension?.status?.label ?? {};

  const series = req.series.map((s): ParsedSeries => {
    // Every dimension other than geo and time must be pinned to one category.
    const pinned = new Map<number, string>();
    for (const [dim, code] of Object.entries(s.select)) pinned.set(dimOf(dim), code);
    ids.forEach((id, i) => {
      if (i === geoDim || i === timeDim || id === "freq") return;
      if (!pinned.has(i)) throw new Error(`${where} ${s.source_series}: dimension ${id} is not pinned`);
    });
    const observations: ParsedObservation[] = [];
    for (const [key, v] of Object.entries(d.value!)) {
      if (v === null) continue;
      let p = Number(key);
      const coords: number[] = [];
      for (let i = ids.length - 1; i >= 0; i--) {
        coords[i] = p % d.size![i]!;
        p = Math.floor(p / d.size![i]!);
      }
      if ([...pinned].some(([i, code]) => cats[i]![coords[i]!] !== code)) continue;
      const flag = d.status?.[key];
      observations.push({
        geo: cats[geoDim]![coords[geoDim]!]!,
        year: Number(cats[timeDim]![coords[timeDim]!]),
        value: v,
        ...(flag ? { flag } : {}),
      });
    }
    return { indicator: s.indicator, source_series: s.source_series, unit: s.unit, observations };
  });
  return { vintage, flagLabels, series };
}

const FLAG_CODES: Record<string, NoteCode> = { b: "break_in_series", e: "estimated", p: "preliminary" };

/**
 * A status flag as a note: Eurostat's own label for it verbatim as the text; codes b ->
 * break_in_series, e -> estimated, p -> preliminary, any other flag letter -> other.
 */
export function flagNote(flag: string, labels: Record<string, string>): Note {
  const text = labels[flag];
  if (!text) throw new Error(`Eurostat status flag "${flag}" has no label in the response`);
  const codes = new Set<NoteCode>([...flag].map((c) => FLAG_CODES[c] ?? "other"));
  const order: NoteCode[] = ["break_in_series", "estimated", "preliminary", "other"];
  return { text, codes: order.filter((c) => codes.has(c)) };
}

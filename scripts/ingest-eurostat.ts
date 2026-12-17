/**
 * Eurostat ingest: fetches each dataset (JSON-stat), one request at a time, filtered
 * server-side to the V4 and to the dimensions we need; saves the raw responses
 * unmodified and writes normalised records, one file per country. Eurostat status flags
 * (b break in time series, e estimated, p provisional) become record notes.
 *
 *   npm run ingest:eurostat              # the V4: HUN CZE POL SVK
 *   npm run ingest:eurostat -- CZE POL   # a subset
 */
import { join } from "node:path";
import {
  PROCESSED_DIR,
  RAW_DIR,
  countriesFromArgs,
  fetchOk,
  summarise,
  writeFileAtomic,
  writeRecords,
  type ObservationRecord,
} from "./lib/records.ts";
import { EUROSTAT_REQUESTS, GEO_TO_ISO3, flagNote, parseResponse, requestUrl } from "./lib/eurostat.ts";

const ISO3_TO_GEO = Object.fromEntries(Object.entries(GEO_TO_ISO3).map(([g, i]) => [i, g]));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const countries = countriesFromArgs(process.argv.slice(2));
  const geos = countries.map((c) => {
    const g = ISO3_TO_GEO[c];
    if (!g) throw new Error(`No Eurostat geo code for ${c}`);
    return g;
  });

  // Strictly sequential, with a pause between requests. Everything is fetched and parsed
  // before anything is written, so a failure part-way leaves the previous files consistent.
  const fetched: { dataset: string; text: string; records: ObservationRecord[] }[] = [];
  for (const req of EUROSTAT_REQUESTS) {
    if (fetched.length > 0) await sleep(2000);
    const text = await (await fetchOk(requestUrl(req, geos))).text();
    const parsed = parseResponse(text, req);
    const records: ObservationRecord[] = [];
    for (const s of parsed.series) {
      for (const o of s.observations) {
        const country = GEO_TO_ISO3[o.geo];
        if (!country || !countries.includes(country)) throw new Error(`Eurostat ${req.dataset}: unexpected geo ${o.geo}`);
        records.push({
          country,
          indicator: s.indicator,
          year: o.year,
          value: o.value,
          source: "eurostat",
          source_series: s.source_series,
          unit: s.unit,
          vintage: parsed.vintage,
          forecast: false,
          ...(o.flag ? { notes: [flagNote(o.flag, parsed.flagLabels)] } : {}),
        });
      }
    }
    fetched.push({ dataset: req.dataset, text, records });
  }

  for (const { dataset, text } of fetched) {
    await writeFileAtomic(join(RAW_DIR, "eurostat", `${dataset}.json`), text);
  }
  for (const country of countries) {
    const records = fetched.flatMap((f) => f.records.filter((r) => r.country === country));
    const out = join(PROCESSED_DIR, country, "eurostat.json");
    await writeRecords(out, records);
    console.log(`Wrote ${records.length} records to ${out}\n${summarise(records)}`);
  }
}

await main();

/**
 * Build-time checks for computed statistics (run by `npm run build`).
 *
 * 1. Recomputes growth versus peers from the processed inputs and requires the
 *    committed data/processed/computed/growth_vs_peers.json to match exactly, so a
 *    stale output file fails the build.
 * 2. Known-value check on the arithmetic (below).
 */
import { readFile } from "node:fs/promises";
import { GROWTH_VS_PEERS_FILE, computeFromDisk } from "./lib/growth.ts";

const failures: string[] = [];

const { results } = await computeFromDisk();
const expectedFile = JSON.stringify(results, null, 2) + "\n";
const actualFile = await readFile(GROWTH_VS_PEERS_FILE, "utf-8").catch(() => "");
if (actualFile !== expectedFile) {
  failures.push(`${GROWTH_VS_PEERS_FILE} is missing or stale; run npm run compute:growth-vs-peers`);
}

// Known value: Hungary, 2015, V4 peer group, diff_pp = -0.7439 (tolerance 0.0001).
// Provenance: computed by hand by the Strategist from the four countries' gdp_pc_ppp
// values for 2014 and 2015 as stored in the processed files. It checks the
// arithmetic, not the data; the Coordinator is separately checking those input values
// against the World Bank website.
const EXPECTED = { country: "HUN", year: 2015, peer_group: "V4", diff_pp: -0.7439, tolerance: 0.0001 };
const row = results.find(
  (r) => r.country === EXPECTED.country && r.year === EXPECTED.year && r.peer_group === EXPECTED.peer_group,
);
if (!row) {
  failures.push(`no growth_vs_peers record for ${EXPECTED.country} ${EXPECTED.year} ${EXPECTED.peer_group}`);
} else if (Math.abs(row.diff_pp - EXPECTED.diff_pp) > EXPECTED.tolerance) {
  failures.push(
    `${EXPECTED.country} ${EXPECTED.year} ${EXPECTED.peer_group}: diff_pp ${row.diff_pp}, expected ${EXPECTED.diff_pp} ± ${EXPECTED.tolerance}`,
  );
} else {
  console.log(
    `check: ${EXPECTED.country} ${EXPECTED.year} ${EXPECTED.peer_group} diff_pp = ${row.diff_pp} ` +
      `(expected ${EXPECTED.diff_pp} ± ${EXPECTED.tolerance}) OK`,
  );
}

if (failures.length > 0) {
  console.error(`Computed-data checks failed:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
console.log("check: growth_vs_peers.json matches a fresh computation OK");

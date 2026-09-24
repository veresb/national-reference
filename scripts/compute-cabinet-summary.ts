/**
 * Provisional average vs V4 per Hungarian cabinet (day-weighted diff_pp, lags 0
 * and 1), one file per statistic in GROWTH_STATS. See data/README.md.
 *
 *   npm run compute:cabinet-summary
 */
import { summariseFromDisk } from "./lib/cabinet-summary.ts";
import { GROWTH_STATS } from "./lib/vs-peers.ts";
import { writeFileAtomic } from "./lib/records.ts";

for (const stat of GROWTH_STATS) {
  const summary = await summariseFromDisk(stat);
  await writeFileAtomic(stat.cabinetSummaryFile, JSON.stringify(summary, null, 2) + "\n");
  console.log(
    `${stat.indicator} ${stat.series}: ${summary.records.length} cabinets (as of ${summary.as_of}) -> ${stat.cabinetSummaryFile}`,
  );
}

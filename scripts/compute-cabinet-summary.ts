/**
 * One summary per Hungarian cabinet for every statistic in PEER_STATS: the
 * provisional average vs V4 for growth statistics (day-weighted diff_pp), entry and
 * exit index for level statistics; lags 0 and 1. See data/README.md.
 *
 *   npm run compute:cabinet-summary
 */
import { summariseFromDisk } from "./lib/cabinet-summary.ts";
import { PEER_STATS } from "./lib/vs-peers.ts";
import { writeFileAtomic } from "./lib/records.ts";

for (const stat of PEER_STATS) {
  const summary = await summariseFromDisk(stat);
  await writeFileAtomic(stat.cabinetSummaryFile, JSON.stringify(summary, null, 2) + "\n");
  console.log(
    `${stat.type} ${stat.indicator} ${stat.series}: ${summary.records.length} records (as of ${summary.as_of}) -> ${stat.cabinetSummaryFile}`,
  );
}

/**
 * Computes every statistic in PEER_STATS (growth versus peers, level index versus
 * peers and level difference versus peers; one file per statistic, indicator and
 * series; plus own year-on-year changes without comparison) and the indexes naming
 * the default series. See data/README.md.
 *
 *   npm run compute:vs-peers
 */
import {
  DIFF_STATS_INDEX_FILE,
  GROWTH_STATS_INDEX_FILE,
  LEVEL_STATS_INDEX_FILE,
  PEER_STATS,
  computeFromDisk,
  diffStatsIndex,
  growthStatsIndex,
  levelStatsIndex,
  OWN_CHANGES,
  OWN_CHANGES_INDEX_FILE,
  ownChangesIndex,
  ownChangeFromDisk,
} from "./lib/vs-peers.ts";
import { writeFileAtomic } from "./lib/records.ts";

async function main(): Promise<void> {
  for (const stat of PEER_STATS) {
    const { results, skipped } = await computeFromDisk(stat);
    await writeFileAtomic(stat.file, JSON.stringify(results, null, 2) + "\n");
    const years = results.map((r) => r.year);
    console.log(
      `${stat.type} ${stat.indicator} ${stat.source} ${stat.series}${stat.isDefault ? " (default)" : ""}: ` +
        `${results.length} records, ${Math.min(...years)}-${Math.max(...years)} -> ${stat.file}`,
    );
    const byYear = new Map<number, string[]>();
    for (const s of skipped) byYear.set(s.year, [...(byYear.get(s.year) ?? []), `${s.country}: ${s.reason}`]);
    for (const [year, reasons] of [...byYear].sort((a, b) => a[0] - b[0])) {
      console.log(`  skipped ${year}: ${reasons.join("; ")}`);
    }
  }
  for (const spec of OWN_CHANGES) {
    const results = await ownChangeFromDisk(spec);
    await writeFileAtomic(spec.file, JSON.stringify(results, null, 2) + "\n");
    console.log(`own change ${spec.indicator} ${spec.series}: ${results.length} records -> ${spec.file}`);
  }
  await writeFileAtomic(OWN_CHANGES_INDEX_FILE, JSON.stringify(ownChangesIndex(), null, 2) + "\n");
  await writeFileAtomic(GROWTH_STATS_INDEX_FILE, JSON.stringify(growthStatsIndex(), null, 2) + "\n");
  await writeFileAtomic(LEVEL_STATS_INDEX_FILE, JSON.stringify(levelStatsIndex(), null, 2) + "\n");
  await writeFileAtomic(DIFF_STATS_INDEX_FILE, JSON.stringify(diffStatsIndex(), null, 2) + "\n");
}

await main();

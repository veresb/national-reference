/**
 * Computes every growth-vs-peers statistic in GROWTH_STATS (one file per indicator
 * and series) plus the index naming the default series. See data/README.md.
 *
 *   npm run compute:growth-vs-peers
 */
import { GROWTH_STATS, GROWTH_STATS_INDEX_FILE, computeFromDisk, growthStatsIndex } from "./lib/growth.ts";
import { writeFileAtomic } from "./lib/records.ts";

async function main(): Promise<void> {
  for (const stat of GROWTH_STATS) {
    const { results, skipped } = await computeFromDisk(stat);
    await writeFileAtomic(stat.file, JSON.stringify(results, null, 2) + "\n");
    const years = results.map((r) => r.year);
    console.log(
      `${stat.indicator} ${stat.source} ${stat.series}${stat.isDefault ? " (default)" : ""}: ` +
        `${results.length} records, ${Math.min(...years)}-${Math.max(...years)} -> ${stat.file}`,
    );
    const byYear = new Map<number, string[]>();
    for (const s of skipped) byYear.set(s.year, [...(byYear.get(s.year) ?? []), `${s.country}: ${s.reason}`]);
    for (const [year, reasons] of [...byYear].sort((a, b) => a[0] - b[0])) {
      console.log(`  skipped ${year}: ${reasons.join("; ")}`);
    }
  }
  await writeFileAtomic(GROWTH_STATS_INDEX_FILE, JSON.stringify(growthStatsIndex(), null, 2) + "\n");
}

await main();

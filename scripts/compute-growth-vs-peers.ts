/**
 * Computes GDP per capita growth versus the V4 peer average and writes
 * data/processed/computed/growth_vs_peers.json. See data/README.md.
 *
 *   npm run compute:growth-vs-peers
 */
import { GROWTH_VS_PEERS_FILE, computeFromDisk } from "./lib/growth.ts";
import { writeFileAtomic } from "./lib/records.ts";

async function main(): Promise<void> {
  const { results, skipped } = await computeFromDisk();
  await writeFileAtomic(GROWTH_VS_PEERS_FILE, JSON.stringify(results, null, 2) + "\n");

  console.log(`Wrote ${results.length} records to ${GROWTH_VS_PEERS_FILE}`);
  console.log(`Skipped ${skipped.length}:`);
  for (const s of skipped) console.log(`  ${s.country} ${s.year}: ${s.reason}`);
}

await main();

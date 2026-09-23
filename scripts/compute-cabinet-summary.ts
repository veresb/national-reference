/**
 * Provisional average vs V4 per Hungarian cabinet (day-weighted diff_pp). Writes
 * data/processed/computed/cabinet_summary_vs_peers.json. See data/README.md.
 *
 *   npm run compute:cabinet-summary
 */
import { CABINET_SUMMARY_FILE, summariseFromDisk } from "./lib/cabinet-summary.ts";
import { writeFileAtomic } from "./lib/records.ts";

const summary = await summariseFromDisk();
await writeFileAtomic(CABINET_SUMMARY_FILE, JSON.stringify(summary, null, 2) + "\n");
console.log(`Wrote ${summary.records.length} cabinets (as of ${summary.as_of}) to ${CABINET_SUMMARY_FILE}`);

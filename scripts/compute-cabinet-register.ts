/**
 * The cabinet register (dates, days, formation citation, governing parties) for the
 * Cabinets section, from cabinets.csv, cabinet_years.json, the ParlGov extract,
 * parlgov_cabinet_map.csv and cabinet_parties_manual.csv. See data/README.md.
 *
 *   npm run compute:cabinet-register
 */
import { CABINET_REGISTER_FILE, registerFromDisk } from "./lib/cabinet-parties.ts";
import { writeFileAtomic } from "./lib/records.ts";

const register = await registerFromDisk();
await writeFileAtomic(CABINET_REGISTER_FILE, JSON.stringify(register, null, 2) + "\n");
console.log(`Wrote ${register.records.length} cabinets (as of ${register.as_of}) to ${CABINET_REGISTER_FILE}`);

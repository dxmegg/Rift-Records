// node --no-warnings scripts/check-source-capabilities.mjs
import assert from "node:assert/strict";
import {
  SOURCE_CAPABILITIES,
  SMART_FILL_ORDER,
  canFill,
} from "../src/shared/source-capabilities.ts";
import { SOURCE_MODES } from "../src/shared/data-download.ts";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM } from "../src/shared/queues.ts";

// Every source the downloader knows has a row
assert.deepEqual(Object.keys(SOURCE_CAPABILITIES).sort(), Object.keys(SOURCE_MODES).sort());
for (const [source, row] of Object.entries(SOURCE_CAPABILITIES)) assert.equal(row.source, source);
// Match-V5 has no Mayhem; the history service and Match-V5 do not hold custom Mayhem
for (const queue of MAYHEM_QUEUE_IDS) assert.equal(canFill("match-v5", queue), false);
assert.equal(canFill("sgp-single", 2400), true);
for (const source of ["sgp-bulk", "sgp-single", "match-v5", "match-v5-ids"])
  assert.equal(canFill(source, QUEUE_ID_MAYHEM_CUSTOM), false);
assert.equal(canFill("match-v5", 450), true);
// Smart fill only uses sources that can fill gaps, Match-V5 before the client's timeline (D1)
for (const source of SMART_FILL_ORDER) assert.ok(SOURCE_MODES[source].includes("missing"));
assert.deepEqual(SMART_FILL_ORDER, ["sgp-bulk", "sgp-single", "match-v5", "lcu-timeline"]);

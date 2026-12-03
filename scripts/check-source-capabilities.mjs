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

// ---- smart fill ----
import { smartFillSteps, splitSmartFill } from "../src/shared/source-capabilities.ts";

assert.deepEqual(
  smartFillSteps(),
  SMART_FILL_ORDER.map((source) => ({ source, mode: "missing" })),
);
const games = [
  { game_id: 1, queue_id: 2400 }, // on the service's list
  { game_id: 2, queue_id: 2400 }, // not listed: one by one
  { game_id: 3, queue_id: 450 }, // not listed, Match-V5 serves ARAM: a fallback
  { game_id: 4, queue_id: 3270 }, // custom Mayhem: only the client's timeline is left
];
const split = splitSmartFill(games, new Set([1, 99]), 5);
const by = Object.fromEntries(split.bySource.map((s) => [s.source, s]));
assert.equal(by["sgp-bulk"].games, 1);
assert.equal(by["sgp-single"].games, 2);
assert.deepEqual([by["match-v5"].games, by["match-v5"].fallback], [0, 1]);
assert.equal(by["lcu-timeline"].games, 1);
assert.deepEqual(split.unrecoverable, [
  { reason: "A source answered earlier that it does not have them", games: 5 },
]);
// Every missing game is either planned for a source or counted as lost
const planned = split.bySource.reduce((sum, s) => sum + s.games, 0);
const lost = split.unrecoverable.reduce((sum, u) => sum + u.games, 0);
assert.equal(planned + lost, split.total);
assert.equal(split.total, games.length + 5);
// Nothing set aside: no line for it
assert.deepEqual(splitSmartFill([], new Set(), 0).unrecoverable, []);

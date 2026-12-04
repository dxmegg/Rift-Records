// node --no-warnings scripts/check-coverage.mjs
import assert from "node:assert/strict";
import { coverageRows } from "../src/shared/coverage.ts";

const rows = coverageRows([
  { queueId: 450, games: 0, checks: [] },
  {
    queueId: 2400,
    games: 3,
    checks: [
      { id: "timeline", expected: 3, missing: 1 },
      { id: "bans", expected: 0, missing: 0 },
      { id: "score", expected: 3, missing: 0 },
    ],
  },
  { queueId: 420, games: 10, checks: [{ id: "timeline", expected: 10, missing: 0 }] },
]);

// No games in a queue → no row; the biggest queue first
assert.deepEqual(
  rows.map((row) => row.queueId),
  [420, 2400],
);
const mayhem = rows[1];
// Percent with the count it comes from, one decimal
assert.deepEqual(mayhem.cells.timeline, { have: 2, of: 3, percent: 66.7 });
// The check applies to no game of the queue → n/a, not 0%
assert.equal(mayhem.cells.bans, null);
// A check the scan did not count is n/a too; checks outside the matrix are left out
assert.equal(mayhem.cells.raw, null);
assert.ok(!("score" in mayhem.cells));
assert.deepEqual(rows[0].cells.timeline, { have: 10, of: 10, percent: 100 });

console.log("coverage checks passed");

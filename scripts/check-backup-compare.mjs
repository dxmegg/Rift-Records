// node --no-warnings scripts/check-backup-compare.mjs
import assert from "node:assert/strict";
import { compareCounts, gamesApart } from "../src/shared/backup-compare.ts";

const rows = compareCounts(
  { games: 100, match_teams: 200, old_table: 5, settings: 10 },
  { games: 103, match_teams: 180, new_table: 7, settings: 10 },
);

// Biggest difference first, signed as current minus backup; a table on one side only is null there
assert.deepEqual(rows, [
  { table: "match_teams", backup: 200, current: 180, diff: -20 },
  { table: "new_table", backup: null, current: 7, diff: null },
  { table: "old_table", backup: 5, current: null, diff: null },
  { table: "games", backup: 100, current: 103, diff: 3 },
  { table: "settings", backup: 10, current: 10, diff: 0 },
]);

// Games on one side only, sorted
assert.deepEqual(gamesApart([5, 1, 2, 3], [3, 4, 2, 6]), {
  onlyBackup: [1, 5],
  onlyCurrent: [4, 6],
});

console.log("backup compare checks passed");

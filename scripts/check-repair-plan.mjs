// node --no-warnings scripts/check-repair-plan.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { DEEP_CHECKS } from "../src/shared/deep-scan.ts";
import { REPAIR_FOR, buildRepairPlan } from "../src/shared/repair-plan.ts";

const byId = (plan) => Object.fromEntries(plan.map((action) => [action.id, action]));
const none = new Set();

// Nothing found, nothing to do
assert.deepEqual(buildRepairPlan([], none, none), []);

// A game in two checks of the same action counts once
const twice = byId(
  buildRepairPlan(
    [
      { check: "teams", gameIds: [1, 2] },
      { check: "bans", gameIds: [2, 3] },
    ],
    new Set([1, 2, 3]),
    none,
  ),
);
assert.deepEqual(twice["rebuild-local"].games, [1, 2, 3]);
assert.equal(twice["rebuild-local"].needsBackup, true);

// Teams without the stored game have to be downloaded
const noRaw = byId(buildRepairPlan([{ check: "teams", gameIds: [1, 2] }], new Set([1]), none));
assert.deepEqual(noRaw["rebuild-local"].games, [1]);
assert.deepEqual(noRaw.download.games, [2]);

// The timeline rebuilds from a stored timeline, else downloads
const timeline = byId(
  buildRepairPlan([{ check: "timeline", gameIds: [5, 6] }], new Set([5, 6]), new Set([5])),
);
assert.deepEqual(timeline["rebuild-local"].games, [5]);
assert.deepEqual(timeline.download.games, [6]);

// Champions cannot be fixed here, with a note and no backup
// A stored game without teams (saved by the old Riot sync) cannot rebuild teams or bans
const noTeams = byId(
  buildRepairPlan(
    [
      { check: "teams", gameIds: [1, 2] },
      { check: "deep-participants", gameIds: [2] },
    ],
    new Set([1, 2]),
    none,
    new Set([1]),
  ),
);
assert.deepEqual(noTeams["rebuild-local"].games, [1, 2]);
assert.deepEqual(noTeams.download.games, [2]);

const champions = byId(buildRepairPlan([{ check: "champions", gameIds: [9] }], none, none));
assert.deepEqual(champions.none.games, [9]);
assert.equal(champions.none.needsBackup, false);
assert.match(champions.none.note ?? "", /Data Dragon/);

// Whole-database repairs say so
const owners = byId(buildRepairPlan([{ check: "your-win", gameIds: [4] }], none, none));
assert.match(owners["repair-owners"].note ?? "", /whole database/);

// A finding without games (accounts, the database file) still names its action; games that all
// lack their stored data leave no empty rebuild behind
const gameless = byId(
  buildRepairPlan(
    [
      { check: "accounts", gameIds: [] },
      { check: "file", gameIds: [] },
      { check: "teams", gameIds: [7] },
    ],
    none,
    none,
  ),
);
assert.deepEqual(gameless["merge-accounts"].games, []);
assert.match(gameless.none.note ?? "", /Restore a backup/);
assert.equal(gameless["rebuild-local"], undefined);
assert.deepEqual(gameless.download.games, [7]);

// Actions come in a fixed order: local first, can't-fix last
assert.deepEqual(
  buildRepairPlan(
    [
      { check: "champions", gameIds: [1] },
      { check: "score", gameIds: [1] },
      { check: "challenges", gameIds: [1] },
      { check: "teams", gameIds: [1] },
    ],
    new Set([1]),
    none,
  ).map((action) => action.id),
  ["rebuild-local", "download", "recalculate-scores", "none"],
);

// Every check the scanner has (quick, deep and the file checks) has a repair entry
const source = fs.readFileSync(new URL("../src/main/db/scanner.ts", import.meta.url), "utf8");
const quick = [...source.matchAll(/^\s+id: "([a-z-]+)",$/gm)].map((match) => match[1]);
assert.ok(quick.length >= 16, `found ${quick.length} checks in scanner.ts`);
for (const id of [...quick, ...Object.keys(DEEP_CHECKS), "file", "file-full"]) {
  assert.ok(id in REPAIR_FOR, `no repair for the ${id} check`);
}

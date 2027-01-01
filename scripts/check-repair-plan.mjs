import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DEEP_CHECKS,
  ownerWinMismatch,
  participantsMismatch,
  teamsMismatch,
  timelineMismatch,
} from "../src/shared/deep-scan.ts";
import { REPAIR_FOR, buildRepairPlan } from "../src/shared/repair-plan.ts";
import { scanDelta, scopeKey, verifySummary } from "../src/shared/scan.ts";
import { coverageRows } from "../src/shared/coverage.ts";
import { isRiotNotFound, lastCheck } from "../src/shared/diagnostics-rules.ts";

// Repair action selection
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
assert.ok(quick.includes("score"), "read quick checks from scanner.ts");
for (const id of [...quick, ...Object.keys(DEEP_CHECKS), "file", "file-full"]) {
  assert.ok(id in REPAIR_FOR, `no repair for the ${id} check`);
}
const riotReview = buildRepairPlan(
  [{ check: "riot-owner-review", gameIds: [17] }],
  new Set([17]),
  none,
);
assert.deepEqual(
  riotReview.map(({ id, games }) => [id, games]),
  [["none", [17]]],
);

// Scan scopes and changes
{
  // New gaps and fixed ones are counted apart, so they do not cancel out
  assert.deepEqual(scanDelta({ timeline: 10, bans: 2 }, { timeline: 4, bans: 5 }), {
    added: 3,
    fixed: 6,
  });
  // A check the last scan did not have counts from zero
  assert.deepEqual(scanDelta({}, { champions: 2 }), { added: 2, fixed: 0 });
  assert.deepEqual(scanDelta({ raw: 1 }, { raw: 1 }), { added: 0, fixed: 0 });

  // Verify after a download: only checks with gaps before or after; null before for new games
  assert.deepEqual(verifySummary({ timeline: 214, bans: 0 }, { timeline: 9, bans: 0 }), [
    { id: "timeline", before: 214, after: 9 },
  ]);
  assert.deepEqual(verifySummary(null, { augments: 2 }), [
    { id: "augments", before: null, after: 2 },
  ]);
  assert.deepEqual(verifySummary({ raw: 0 }, { raw: 0 }), []);
  // Fixed completely still shows, as 0 after
  assert.deepEqual(verifySummary({ pings: 3 }, { pings: 0 }), [
    { id: "pings", before: 3, after: 0 },
  ]);

  // The saved report's key: the same picked accounts in any order share a key, and every scope
  // gets its own. The hash comes from outside so this file needs no crypto.
  const fakeHash = (text) => `h(${text})`;
  assert.equal(scopeKey({ puuid: null }, fakeHash), "all|visible");
  assert.equal(scopeKey({ puuid: "a", queue: 450 }, fakeHash), "h(a)|450");
  assert.equal(
    scopeKey({ puuid: null, puuids: ["b", "a"] }, fakeHash),
    scopeKey({ puuid: null, puuids: ["a", "b"] }, fakeHash),
  );
  assert.notEqual(
    scopeKey({ puuid: null, puuids: ["a"] }, fakeHash),
    scopeKey({ puuid: "a" }, fakeHash),
  );
  assert.notEqual(
    scopeKey({ puuid: null, everything: true }, fakeHash),
    scopeKey({ puuid: null }, fakeHash),
  );
}

// Coverage table
{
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
}

// Mismatch detection
{
  // Players, by participant slot: same set in another order agrees; a missing or swapped player is a
  // finding. The owner's row may carry the saved account's form of the id (the app aligns it).
  const row = (participant_id, puuid) => ({ participant_id, puuid });
  assert.equal(
    participantsMismatch(
      1,
      [row(1, "a"), row(2, "b"), row(3, null)],
      [row(3, null), row(2, "b"), row(1, "a")],
      null,
    ),
    null,
  );
  const missing = participantsMismatch(
    1,
    [row(1, "a"), row(2, "b"), row(3, "c")],
    [row(1, "a"), row(2, "b")],
    null,
  );
  assert.equal(missing?.check, "deep-participants");
  assert.equal(missing?.gameId, 1);
  assert.match(missing?.detail ?? "", /3 players in the stored game, 2 rows/);
  assert.match(
    participantsMismatch(1, [row(1, "a"), row(2, "b")], [row(1, "a"), row(2, "x")], null)?.detail ??
      "",
    /1 player differs/,
  );
  // The owner under the account's id: fine; another player under it: still a finding
  assert.equal(
    participantsMismatch(
      1,
      [row(1, "long-a"), row(2, "b")],
      [row(1, "owner"), row(2, "b")],
      "owner",
    ),
    null,
  );
  assert.match(
    participantsMismatch(1, [row(1, "a"), row(2, "b")], [row(1, "a"), row(2, "x")], "owner")
      ?.detail ?? "",
    /1 player differs/,
  );

  // Teams and bans: same rows in any order agree; a swapped win or another ban is a finding
  const raw = {
    teams: [
      { team_id: 100, win: 1 },
      { team_id: 200, win: 0 },
    ],
    bans: [{ team_id: 100, pick_turn: 1, champion_id: 7 }],
  };
  assert.equal(
    teamsMismatch(2, raw, { teams: [...raw.teams].reverse(), bans: [...raw.bans] }),
    null,
  );
  const swapped = teamsMismatch(2, raw, {
    teams: [
      { team_id: 100, win: 0 },
      { team_id: 200, win: 1 },
    ],
    bans: raw.bans,
  });
  assert.equal(swapped?.check, "deep-teams");
  assert.match(swapped?.detail ?? "", /team 100 won in the stored game/);
  assert.match(
    teamsMismatch(2, raw, { teams: raw.teams, bans: [] })?.detail ?? "",
    /1 ban in the stored game, 0 rows/,
  );
  // A stored game without teams has nothing to compare with
  assert.equal(teamsMismatch(2, { teams: [], bans: [] }, { teams: [], bans: [] }), null);

  // Your win: unknown on either side says nothing
  assert.equal(ownerWinMismatch(3, 1, 1), null);
  assert.equal(ownerWinMismatch(3, null, 0), null);
  assert.match(
    ownerWinMismatch(3, 1, 0)?.detail ?? "",
    /a win in the stored game, a loss in your stats/,
  );

  // Timeline: frame rows rebuilt from the stored timeline against the saved count
  assert.equal(timelineMismatch(4, 120, 120), null);
  const frames = timelineMismatch(4, 120, 110);
  assert.equal(frames?.check, "deep-timeline");
  assert.match(frames?.detail ?? "", /120 frame rows in the stored timeline, 110 saved/);
}

// Source diagnostics
{
  const riot = JSON.stringify({ status: { message: "Data not found", status_code: 404 } });
  assert.equal(isRiotNotFound(404, riot), true);
  assert.equal(isRiotNotFound(404, "Not found"), false);
  assert.equal(isRiotNotFound(404, "null"), false);
  assert.equal(isRiotNotFound(403, riot), false);

  assert.equal(lastCheck(1, undefined), 1);
  assert.equal(lastCheck(1, { at: 2, reason: "x" }), 2);
  assert.equal(lastCheck(undefined, { at: 2, reason: "x" }), 2);
  assert.equal(lastCheck(undefined, undefined), undefined);
}

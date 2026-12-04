// node --no-warnings scripts/check-deep-scan.mjs
import assert from "node:assert/strict";
import {
  ownerWinMismatch,
  participantsMismatch,
  teamsMismatch,
  timelineMismatch,
} from "../src/shared/deep-scan.ts";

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
  participantsMismatch(1, [row(1, "long-a"), row(2, "b")], [row(1, "owner"), row(2, "b")], "owner"),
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
assert.equal(teamsMismatch(2, raw, { teams: [...raw.teams].reverse(), bans: [...raw.bans] }), null);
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

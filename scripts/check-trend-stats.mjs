// Self-check for the Trends aggregations: node scripts/check-trend-stats.mjs
import assert from "node:assert/strict";
import {
  buildPeriods,
  byLength,
  rollingWinRate,
  sessionEffects,
  standouts,
  winRateScale,
  kdaGrade,
  scoreGrade,
} from "../src/renderer/lib/trendStats.ts";

const HOUR = 3_600_000;
const game = (hours, win, owner = "a", minutes = 18) => ({
  owner,
  time: hours * HOUR,
  duration: minutes * 60,
  win,
});

// Two sittings for "a" (given out of order) and one for "b" in between
const { slots, after } = sessionEffects([
  game(1, 0),
  game(0, 1),
  game(10, 1),
  game(0.5, 0, "b"),
  game(1.5, 1, "b"),
]);
assert.deepEqual(
  slots.slice(0, 2).map((s) => [s.games, s.wins]),
  [
    [3, 2],
    [2, 1],
  ],
);
// The 6th to 10th game of a sitting share a slot, later ones another
const long = sessionEffects(Array.from({ length: 12 }, (_, i) => game(i * 0.5, 1))).slots;
assert.deepEqual(
  long.map((s) => s.games),
  [1, 1, 1, 2, 5, 2],
);

// a: loss after a win; b: win after a loss; the next sitting counts for neither
assert.deepEqual(
  after.map((s) => [s.games, s.wins]),
  [
    [1, 0],
    [1, 1],
  ],
);
assert.deepEqual(
  byLength([game(0, 1, "a", 8), game(1, 0, "a", 20), game(2, 1, "a", 40)]).map((s) => s.games),
  [1, 0, 1, 1],
);
assert.deepEqual(
  rollingWinRate([game(0, 1), game(1, 1), game(2, 0), game(3, 0)], 2).map((p) => p.rate),
  [100, 50, 0],
);
assert.deepEqual(rollingWinRate([game(0, 1)], 2), []);
const split = (label, games, wins) => ({ label, games, wins });
const found = standouts([split("a", 10, 9), split("b", 10, 2), split("thin", 1, 1)], 50, 5);
assert.deepEqual([found.best.label, found.worst.label], ["a", "b"]);
assert.equal(standouts([split("thin", 1, 1)], 50, 5).best, null);
// Unplayed weeks and months leave no gap; days of one period are summed
const day = (date, games) => ({
  day: date,
  games,
  wins: 1,
  kills: 2,
  deaths: 3,
  assists: 4,
  duration_sum: 0,
  score_sum: null,
  scored_games: 0,
});
const days = [day("2026-03-09", 2), day("2026-01-26", 1), day("2026-03-10", 3)];
assert.deepEqual(
  buildPeriods(days, "week").map((p) => [p.start.getDate(), p.games]),
  [
    [26, 1],
    [9, 5],
  ],
);
assert.deepEqual(
  buildPeriods(days, "month").map((p) => [p.start.getMonth(), p.games, p.wins]),
  [
    [0, 1, 1],
    [2, 5, 2],
  ],
);

assert.deepEqual(
  buildPeriods(days, "day").map((p) => p.games),
  [1, 2, 3],
);

assert.equal(winRateScale(0), "var(--theme-text)");
assert.equal(winRateScale(100), "var(--theme-gold)");
assert.equal(winRateScale(53.5), "var(--theme-win)");
assert.equal(winRateScale(53.4), "var(--theme-blue)");
assert.deepEqual(scoreGrade(10), { color: "var(--theme-gold)", glow: true, label: "outstanding" });
assert.equal(scoreGrade(2.49).color, "var(--theme-text)");
assert.equal(kdaGrade(3.2).label, "good");

console.log("trend stats ok");

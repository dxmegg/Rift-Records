import { readFileSync } from "node:fs";
// Self-check for the Trends aggregations: node scripts/check-trend-stats.mjs
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { registerHooks } from "node:module";
import { byGameLength, byMonth, winRateBoost } from "../src/renderer/lib/itemStats.ts";
import { comparableGames, sameChampionAverage } from "../src/shared/augment-effect.ts";
import {
  bestDay,
  buildRecap,
  longestWinStreak,
  previousKey,
  recapPeriods,
} from "../src/renderer/lib/recap.ts";
import { weeklyMissions, weekStart } from "../src/renderer/lib/missions.ts";
import { goldTurn } from "../src/renderer/lib/format.ts";
import { mergeItemsByName } from "../src/shared/item-merge.ts";
import { completedItemIds, coreItemIds, tierItemIds, tierOf } from "../src/shared/tiers.ts";
import { buildOrder, itemsByEnemyType, maxOrder, teamTypes } from "../src/shared/build-order.ts";
import { unknownIds, withModeChampions } from "../src/shared/static-data.ts";
import {
  buildPeriods,
  lastSevenDays,
  byLength,
  rollingWinRate,
  sessionEffects,
  standouts,
  augmentFigures,
  mostPicked,
  commonCombos,
  comparesRecent,
  pickTrend,
  patchChanges,
  patchWinRateChange,
  rarityPicks,
  recentFigures,
  rate,
  per100,
  sideVerdict,
  spellShares,
  streakEffects,
  per100Change,
  rarityGroup,
  rarityMix,
  risingFading,
  activityGrid,
  activityStats,
  sittings,
  sittingSummary,
  opponentLists,
  matchupMinGames,
} from "../src/renderer/lib/trendStats.ts";

assert.equal(patchWinRateChange({ wins: 1, games: 4 }, { wins: 3, games: 4 }), 50);
assert.equal(patchWinRateChange({ wins: 3, games: 4 }, { wins: 1, games: 4 }), -50);
assert.equal(patchWinRateChange({ wins: 0, games: 0 }, { wins: 1, games: 4 }), null);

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
assert.deepEqual(
  lastSevenDays(
    [day("2025-12-25", 4), day("2025-12-26", 2), day("2026-01-01", 3)],
    new Date(2026, 0, 1),
  ).map((row) => row.day?.games),
  [2, undefined, undefined, undefined, undefined, undefined, 3],
);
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

// ---- Season Recap ----
{
  const played = (id, date, over = {}) => ({
    game_id: id,
    game_creation: new Date(...date).getTime(),
    game_duration: 600,
    champion_id: 1,
    win: 1,
    kills: 5,
    deaths: 2,
    assists: 5,
    damage: 100,
    taken: 100,
    heal: 0,
    gold: 100,
    score: 50,
    penta_kills: 0,
    ...over,
  });
  const games = [
    played(4, [2027, 0, 1, 0, 5], { win: 0, score: null }),
    played(1, [2026, 10, 30, 23, 59], { kills: 9 }),
    played(2, [2026, 11, 1, 0, 1], { damage: 200, score: 70 }),
    played(3, [2026, 11, 31, 23, 50], { damage: 300, kills: 9, champion_id: 2, win: 0 }),
  ];
  assert.deepEqual(recapPeriods(games, "month"), ["2027-01", "2026-12", "2026-11"]);
  assert.deepEqual(recapPeriods(games, "year"), ["2027", "2026"]);
  assert.deepEqual(["2027-01", "2026-12", "2026"].map(previousKey), ["2026-12", "2026-11", "2025"]);
  const december = buildRecap(games, "2026-12", "month");
  assert.deepEqual(
    [december.totals.games, december.totals.wins, december.totals.rating],
    [2, 1, 60],
  );
  assert.equal(december.previous.games, 1);
  assert.equal(december.bestGame.game_id, 2);
  assert.equal(december.bars.length, 31);
  assert.deepEqual([december.bars[0].wins, december.bars[30].losses], [1, 1]);
  // Nine kills only tie November's; damage and rating are beaten
  assert.deepEqual(
    december.records.map((r) => [r.key, r.value, r.before, r.game.game_id]),
    [
      ["damage", 300, 100, 3],
      ["score", 70, 50, 2],
    ],
  );
  assert.equal(december.firstSaved, null);
  // The first period has nothing before it: no comparison, no records, and it may be incomplete
  const first = buildRecap(games, "2026", "year");
  assert.deepEqual([first.previous, first.records], [null, []]);
  assert.equal(first.firstSaved, games[1].game_creation);
  assert.equal(first.bars.length, 12);
  // A game without a rating leaves the average empty rather than zero
  const january = buildRecap(games, "2027-01", "month");
  assert.deepEqual([january.totals.rating, january.bestGame], [null, null]);
}

// ---- Augments tab ----
const pick = (augmentId, picks, previousPicks, recentPicks = 0) => ({
  augmentId,
  picks,
  previousPicks,
  recentPicks,
  firstPlayed: 0,
});
const augments = {
  games: 50,
  previousGames: 100,
  recentGames: 10,
  since: 1000,
  rows: [pick(1, 25, 10, 5), pick(2, 3, 20), pick(3, 10, 0, 8), pick(4, 5, 5)],
  daily: [
    { day: "2026-03-09", augmentId: 1, picks: 2 },
    { day: "2026-03-10", augmentId: 2, picks: 1 },
    { day: "2026-03-10", augmentId: 3, picks: 4 },
    { day: "2026-03-17", augmentId: 3, picks: 1 },
  ],
  combos: [
    { augmentA: 1, augmentB: 3, games: 8 },
    { augmentA: 1, augmentB: 2, games: 3 },
    { augmentA: 2, augmentB: 3, games: 6 },
  ],
};
assert.equal(rate(25, 50), 50);
assert.equal(rate(1, 0), 0);
const figures = augmentFigures(augments);
// 25 picks in 50 games = 50%, against 10 in 100 = 10%: +40 points
assert.equal(figures[0].rate, 50);
assert.equal(figures[0].change, 40);
assert.deepEqual(
  mostPicked(figures, 2).map((f) => f.augmentId),
  [1, 3],
);
// 5 in 20 games against 1 in 10: +15 points; too few games on a patch or too few picks: no trend
assert.equal(pickTrend({ picks: 5, games: 20 }, { picks: 1, games: 10 }), 15);
assert.equal(pickTrend({ picks: 0, games: 10 }, { picks: 5, games: 10 }), -50);
assert.equal(pickTrend({ picks: 5, games: 20 }, { picks: 1, games: 9 }), undefined);
assert.equal(pickTrend({ picks: 4, games: 20 }, { picks: 1, games: 10 }), undefined);
// Champion 1 usually deals 10, champion 2 deals 40; two games on 1 and one on 2 should give 20,
// whatever the number of games without the augment. Champion 3 was never played without it.
{
  const line = (champion_id, damage) => ({ champion_id, damage });
  const withIt = [line(1, 12), line(1, 14), line(2, 50), line(3, 99)];
  const without = [line(1, 5), line(1, 15), line(1, 10), line(2, 40), line(4, 70)];
  const damage = (l) => l.damage;
  assert.equal(sameChampionAverage(withIt, without, damage), 20);
  assert.deepEqual(comparableGames(withIt, without).map(damage), [12, 14, 50]);
  assert.equal(sameChampionAverage([line(3, 99)], without, damage), null);
  assert.equal(sameChampionAverage(withIt, [line(1, null), line(2, 40)], damage), 40);
  // A game with the augment but without the value adds no weight
  assert.equal(sameChampionAverage([line(1, null), line(2, 50)], without, damage), 40);
}
// Augment 4: 10% against 5% is a rise; augment 2 fell from 20% to 6%
const moves = risingFading(figures, 4);
assert.deepEqual(
  moves.rising.map((f) => f.augmentId),
  [1, 3, 4],
);
assert.deepEqual(
  moves.fading.map((f) => f.augmentId),
  [2],
);
// Without an earlier period there is no change
const everything = { ...augments, previousGames: null, since: null };
assert.equal(augmentFigures(everything)[0].change, null);
assert.deepEqual(risingFading(augmentFigures(everything), 4), { rising: [], fading: [] });
// Last 30 days (10 games) against the rest (40): augment 3 went from 2 in 40 (5%) to 8 in 10 (80%),
// augment 1 from 20 in 40 (50%) to 5 in 10 (50%), augment 2 from 3 in 40 to none
assert.ok(comparesRecent("all") && comparesRecent("1y") && !comparesRecent("180d"));
const recent = recentFigures(everything);
assert.deepEqual(
  recent.map((f) => [f.augmentId, f.picks, f.previousPicks, f.change]),
  [
    [1, 5, 20, 0],
    [2, 0, 3, -7.5],
    [3, 8, 2, 75],
    [4, 0, 5, -12.5],
  ],
);
assert.deepEqual(
  risingFading(recent, 4).rising.map((f) => f.augmentId),
  [3],
);
// No games in the last 30 days: nothing to compare
assert.ok(recentFigures({ ...everything, recentGames: 0 }).every((f) => f.change == null));
// Pairs need the range's minimum (6 for 30 days, 4 for 7), most common first
for (const range of ["30d", "7d"])
  assert.deepEqual(
    commonCombos(augments.combos, range, 5).map((c) => c.games),
    [8, 6],
  );
assert.equal(rarityGroup("kGold"), "Gold");
assert.equal(rarityGroup("kEventChoice"), "Other");
assert.equal(rarityGroup(undefined), "Other");
const groupOf = (id) => ["Silver", "Gold", "Prismatic", "Other"][id - 1];
const byRarity = rarityPicks(figures, (id) => (id === 2 ? "Gold" : "Silver"));
assert.deepEqual(byRarity.Silver, { picks: 40, previousPicks: 15 });
assert.deepEqual(byRarity.Gold, { picks: 3, previousPicks: 20 });
assert.deepEqual(byRarity.Other, { picks: 0, previousPicks: 0 });
assert.deepEqual(
  rarityMix(augments.daily, groupOf, "week").map((p) => [p.start.getDate(), p.picks]),
  [
    [9, { Silver: 2, Gold: 1, Prismatic: 4, Other: 0 }],
    [16, { Silver: 0, Gold: 0, Prismatic: 1, Other: 0 }],
  ],
);

// ---- Multikills ----
assert.equal(per100(3, 60), 5);
assert.equal(per100(3, 0), 0);
assert.equal(per100Change(3, 60, { count: 1, games: 50 }), 3);
assert.equal(per100Change(3, 60, null), null);
assert.equal(per100Change(3, 60, { count: 0, games: 0 }), null);

// ---- Streaks, sides, spells ----
// W W W L L L W in one sitting: game 3 follows 2 wins, 4 follows 3 wins, 6 follows 2 losses, 7 follows 3 losses
const run = [1, 1, 1, 0, 0, 0, 1].map((win, i) => game(i * 0.5, win));
assert.deepEqual(
  streakEffects(run).map((s) => [s.games, s.wins]),
  [
    [1, 1], // 3rd game after 2 wins: a win
    [1, 0], // 4th game after 3 wins: a loss
    [1, 0], // 6th game after 2 losses: a loss
    [1, 1], // 7th game after 3 losses: a win
  ],
);
// A break of over 2 h starts a new sitting, so a streak does not carry over
assert.deepEqual(
  streakEffects([game(0, 1), game(0.5, 1), game(10, 1)]).map((s) => s.games),
  [0, 0, 0, 0],
);
const side = (games, wins, label = "") => ({ label, games, wins });
assert.equal(sideVerdict(side(10, 6), side(10, 5)), "No clear difference");
assert.equal(
  sideVerdict(side(1000, 600, "Blue side"), side(1000, 500, "Red side")),
  "Blue side +10.0 pp",
);
assert.equal(
  sideVerdict(side(1000, 500, "Blue side"), side(1000, 600, "Red side")),
  "Red side +10.0 pp",
);
assert.equal(sideVerdict(side(0, 0), side(10, 5)), null);
const spells = spellShares([
  { spellA: 4, spellB: 32, games: 6, wins: 3, previousGames: 2 },
  { spellA: 4, spellB: 6, games: 3, wins: 1, previousGames: 2 },
  { spellA: 1, spellB: 4, games: 1, wins: 1, previousGames: 0 },
]);
assert.deepEqual(
  spells.map((p) => [p.spellA, p.spellB, p.share]),
  [
    [4, 32, 60],
    [4, 6, 30],
    [1, 4, 10],
  ],
);
// 60% now against 50% of the 4 games before
assert.equal(spells[0].change, 10);
assert.deepEqual(spellShares([]), []);

// Activity: Wednesday 2 Dec 2026, afternoon
const today = new Date(2026, 11, 2, 15);
const dayRow = (day, games, wins, minutes = 20) => ({
  day,
  games,
  wins,
  kills: 0,
  deaths: 0,
  assists: 0,
  duration_sum: games * minutes * 60,
  score_sum: null,
  scored_games: 0,
});
const activity = [
  dayRow("2026-11-20", 2, 1),
  dayRow("2026-11-25", 6, 4),
  dayRow("2026-11-26", 1, 0),
  dayRow("2026-12-02", 3, 3),
];
// 7 days back from the afternoon reaches into 25 Nov: 8 day cells in one row
const week = activityGrid(activity, 7, today);
assert.equal(week.unit, "day");
assert.equal(week.rows.length, 1);
assert.deepEqual(
  week.rows[0].cells.map((c) => c?.games),
  [6, 1, 0, 0, 0, 0, 0, 3],
);
// A month is a Monday-first calendar: 2 Nov is a Monday, so no padding before it
const month = activityGrid(activity, 30, today);
assert.equal(month.columns?.[0], "Mon");
assert.equal(month.rows[0].cells[0]?.key, "2026-11-02");
assert.equal(month.rows.at(-1)?.cells.filter((c) => c == null).length, 4);
// Three months go by week; the 25th and 26th share a week
const quarter = activityGrid(activity, 90, today);
assert.equal(quarter.unit, "week");
assert.equal(quarter.rows[0].cells.find((c) => c?.key === "2026-11-23")?.games, 7);
// "all" starts at the first game and lays months out in a year row
const all = activityGrid(activity, null, today);
assert.equal(all.unit, "month");
assert.deepEqual(
  all.rows.map((r) => r.label),
  ["2026"],
);
assert.deepEqual(all.rows[0].cells.map((c) => c?.games ?? null).slice(9), [null, 9, 3]);
const playStats = activityStats(activity, null, today);
assert.equal(playStats.busiest?.day, "2026-11-25");
assert.equal(playStats.activeDays, 4);
assert.equal(playStats.spanDays, 13);
assert.equal(playStats.perActiveDay, 3);
assert.deepEqual(playStats.longestBreak, { days: 5, from: "2026-11-27", to: "2026-12-01" });
assert.equal(playStats.seconds, 12 * 20 * 60);
assert.equal(activityStats([], 7, today).busiest, null);

// Sittings: a 2-hour break between starts splits them, accounts never share one
const sat = sittings([
  game(0, 1),
  game(0.5, 1),
  game(1, 0),
  game(1.2, 1, "b"),
  game(5, 1),
  game(5.5, 1),
  game(6, 1),
  game(6.5, 0),
]);
assert.deepEqual(
  sat.map((s) => [s.start / HOUR, s.games, s.wins]),
  [
    [0, 3, 2],
    [1.2, 1, 1],
    [5, 4, 3],
  ],
);
// The end is the last game's finish
assert.equal(sat[0].end, 1 * HOUR + 18 * 60_000);
const summary = sittingSummary([
  game(0, 1),
  game(0.5, 1),
  game(1, 0),
  game(1.2, 1, "b"),
  game(5, 1),
  game(5.5, 1),
  game(6, 1),
  game(6.5, 0),
]);
assert.equal(summary.count, 3);
assert.equal(summary.gamesPerSitting, 8 / 3);
// The one-game 100% sitting is too short to be the best; 3 of 4 beats 2 of 3
assert.equal(summary.best?.start, 5 * HOUR);
assert.equal(summary.longest?.games, 4);
assert.deepEqual(sittingSummary([]), { count: 0, gamesPerSitting: 0, best: null, longest: null });

// Opponents: halves never overlap, too few games are not judged, most faced ignores the minimum
const foes = opponentLists(
  [
    { championId: 1, games: 10, wins: 8 },
    { championId: 2, games: 10, wins: 2 },
    { championId: 3, games: 20, wins: 10 },
    { championId: 4, games: 3, wins: 3 },
  ],
  8,
  10,
);
assert.deepEqual(
  foes.easiest.map((r) => r.championId),
  [1, 3],
);
assert.deepEqual(
  foes.hardest.map((r) => r.championId),
  [2],
);
assert.deepEqual(
  foes.mostFaced.map((r) => r.championId),
  [3, 1, 2, 4],
);
assert.deepEqual(opponentLists([], 8, 10), { easiest: [], hardest: [], mostFaced: [] });

assert.equal(matchupMinGames(0), 3);
assert.equal(matchupMinGames(200), 5);
assert.equal(matchupMinGames(2000), 8);

console.log("trend stats ok");

{
  // Item detail stats
  const game = (minutes, win, month = 0) => ({
    game_duration: minutes * 60,
    game_creation: new Date(2026, month, 10).getTime(),
    win,
  });

  assert.deepEqual(
    byGameLength([game(30, 1), game(8, 0), game(15, 1), game(19.9, 0), game(25, 1)]).map((b) => [
      b.label,
      b.games,
      b.wins,
    ]),
    [
      ["Under 15 min", 1, 0],
      ["15–20 min", 2, 1],
      ["25 min and more", 2, 2],
    ],
  );
  assert.deepEqual(
    byMonth([game(20, 1, 10), game(20, 0, 1)]).map((b) => b.label),
    ["2026-02", "2026-11"],
  );
  // 8/10 with the item, 2/10 without it
  assert.equal(
    Math.round(winRateBoost({ games: 10, wins: 8, championGames: 20, championWins: 10 })),
    60,
  );
  // Always built: nothing to compare against
  assert.equal(winRateBoost({ games: 10, wins: 8, championGames: 10, championWins: 8 }), null);

  // Items with the same name
  {
    const names = { 3095: "Stormrazor", 223095: "Stormrazor", 3031: "Infinity Edge" };
    const merged = mergeItemsByName(
      [
        { item_id: 3031, picks: 3, wins: 1, avgBuyTimeMs: null },
        { item_id: 223095, picks: 1, wins: 1, avgBuyTimeMs: 400 },
        { item_id: 3095, picks: 3, wins: 1, avgBuyTimeMs: 800 },
      ],
      (id) => names[id],
    );
    assert.deepEqual(merged, [
      { item_id: 3095, picks: 4, wins: 2, timedPicks: 4, avgBuyTimeMs: 700 },
      { item_id: 3031, picks: 3, wins: 1, timedPicks: 0, avgBuyTimeMs: null },
    ]);
  }

  // Catalog IDs and mode champions
  {
    assert.deepEqual(unknownIds([1, 2], { 1: {}, 2: {} }), []);
    assert.deepEqual(unknownIds([3, 1, 950, 950, 3], { 1: {} }), [3, 950]);
    assert.deepEqual(unknownIds([], {}), []);

    // Mode champions (60000 + id) share the champion's entry; the own ids stay as they are
    const modes = withModeChampions({ 23: { name: "Tryndamere" }, 1: { name: "Annie" } });
    assert.equal(modes[60023].name, "Tryndamere");
    assert.equal(modes[23].name, "Tryndamere");
    assert.equal(Object.keys(modes).length, 4);
  }
}

// Two identifiers for the same item share one set of combat totals.
assert.deepEqual(
  mergeItemsByName(
    [
      { item_id: 1, picks: 2, wins: 1, kills: 5, deaths: 0, assists: 7 },
      { item_id: 2, picks: 3, wins: 1, kills: 7, deaths: 2, assists: 4 },
    ],
    () => "Same",
  ),
  [
    {
      item_id: 2,
      picks: 5,
      wins: 2,
      kills: 12,
      deaths: 2,
      assists: 11,
      timedPicks: 0,
      avgBuyTimeMs: null,
    },
  ],
);

// Tier thresholds: [wins, games, tier]; (wins+10)/(games+20) in points around 50%
for (const [wins, games, tier] of [
  [4, 4, null],
  [5, 5, "S"],
  [17, 30, "S"], // exactly +4
  [93, 180, "A"], // exactly +1.5
  [15, 30, "B"],
  [87, 180, "B"], // exactly -1.5
  [13, 30, "C"], // exactly -4
  [12, 30, "D"],
]) {
  assert.equal(tierOf(wins, games), tier, `${wins}/${games}`);
}

// Components, consumables and trinkets are out; upgraded boots and copies by name are in
assert.deepEqual(
  completedItemIds({
    1: { name: "Sword", price: 350 },
    2: { name: "Blade", from: [1], price: 3000 },
    3: { name: "Boots", categories: ["Boots"], price: 300 },
    4: { name: "Greaves", categories: ["Boots"], from: [3], price: 1100 },
    5: { name: "Greaves+", categories: ["Boots"], from: [4], price: 1600 },
    6: { name: "Potion", categories: ["Consumable"] },
    7: { name: "Blade", price: 3000 },
  }),
  { 2: 2, 4: 4, 5: 5, 7: 2 },
);

// The item tier list also leaves out starters, quest rewards and cheap items bought whole
assert.deepEqual(
  tierItemIds({
    1: { name: "Shard", price: 700 },
    2: { name: "Blade", from: [1], price: 3000 },
    3: { name: "Boots", categories: ["Boots"], price: 300 },
    4: { name: "Greaves", categories: ["Boots"], from: [3], price: 900 },
    5: { name: "Doran's Ring", price: 400 },
    6: { name: "Guardian's Horn", price: 950 },
    7: { name: "Quest Reward" },
    8: { name: "Prismatic", price: 2500 },
  }),
  { 2: 2, 4: 4, 8: 8 },
);

// Achievement thresholds. The hook resolves the renderer's extensionless imports.
registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier === "./gamePalettes" ? "./gamePalettes.ts" : specifier, context),
});
const { ACHIEVEMENTS, UNITS, progressOf } = await import("../src/renderer/lib/achievements.ts");
for (const a of ACHIEVEMENTS) {
  assert.equal(a.steps.length, 10, a.key);
  assert.ok(
    a.steps.every((s, i) => i === 0 || s > a.steps[i - 1]),
    a.key,
  );
  assert.ok(UNITS[a.key], a.key);
}
assert.equal(ACHIEVEMENTS.length, 94);
assert.equal(new Set(ACHIEVEMENTS.map((a) => a.key)).size, ACHIEVEMENTS.length);
const pentas = ACHIEVEMENTS.find((a) => a.key === "pentas");
for (const [value, tier, next] of [
  [0, -1, 1],
  [1, 0, 5],
  [179, 5, 180],
  [180, 6, 300],
  [800, 9, undefined],
]) {
  const p = progressOf(pentas, { pentas: value });
  assert.deepEqual([p.tier, p.next], [tier, next], `${value} pentas`);
}
// A total the main process does not send yet counts as zero
assert.equal(progressOf(pentas, {}).tier, -1);

// Every achievement total comes out of the real query, run on the real table definitions
{
  const { DatabaseSync } = await import("node:sqlite");
  const sqlite = new DatabaseSync(":memory:");
  const schema = readFileSync(new URL("../src/main/db/schema.ts", import.meta.url), "utf8");
  for (const table of [
    "games",
    "player_stats",
    "tracked_game_stats",
    "match_participants",
    "game_augments",
  ])
    sqlite.exec(schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([^;]*;`))[0]);
  sqlite.exec(
    "CREATE TABLE match_participant_challenges (game_id, participant_id, challenge_key, value)",
  );
  const insert = (table, row) =>
    sqlite
      .prepare(
        `INSERT INTO ${table} (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => "?")})`,
      )
      .run(...Object.values(row));
  const game = { game_id: 1, queue_id: 2400, game_creation: 0, game_duration: 1500, puuid: "me" };
  const required = sqlite
    .prepare("PRAGMA table_info(games)")
    .all()
    .filter((c) => c.notnull && c.dflt_value === null && !(c.name in game));
  insert("games", { ...Object.fromEntries(required.map((c) => [c.name, 0])), ...game });
  insert("player_stats", { game_id: 1, champion_id: 1, win: 1, assists: 31 });
  for (const puuid of ["me", "alt"])
    insert("tracked_game_stats", { game_id: 1, puuid, champion_id: 1, win: 1 });
  sqlite.exec("CREATE TABLE match_participant_augments (game_id, participant_id, augment_id)");
  insert("match_participants", {
    game_id: 1,
    participant_id: 3,
    puuid: "me",
    turret_kills: 2,
    time_cc_others: 40,
  });
  insert("match_participant_challenges", {
    game_id: 1,
    participant_id: 3,
    challenge_key: "soloKills",
    value: 4,
  });
  globalThis.testDb = sqlite;
  const stub = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
  const stubs = {
    "../db": "export const db = globalThis.testDb",
    "./filters": `export const EXCLUDED_STATS_SQL = "0";
      export const applyQueueFilter = () => {};
      export const statsSource = (account) =>
        account
          ? {
              table: "tracked_game_stats",
              accountFilter: account === "all" ? "1" : "ps.puuid = ?",
            }
          : { table: "player_stats", accountFilter: "1" };`,
    "./cache":
      "export const DEFAULT_TTL_MS = 0; export const cachedQuery = (a, b, c, run) => run()",
  };
  registerHooks({
    resolve: (specifier, context, next) =>
      context.parentURL?.endsWith("/db/achievements.ts") && stubs[specifier]
        ? { url: stub(stubs[specifier]), shortCircuit: true }
        : next(specifier, context),
  });
  const { getAchievementTotals } = await import("../src/main/db/achievements.ts");
  const totals = getAchievementTotals();
  for (const a of ACHIEVEMENTS) assert.equal(typeof totals[a.key], "number", a.key);
  const picked = [
    "turretKills",
    "bestCcTime",
    "soloKills",
    "snowballsHit",
    "assistGames",
    "longWins",
    "daysPlayed",
  ];
  assert.deepEqual(
    picked.map((key) => totals[key]),
    [2, 40, 4, 0, 1, 1, 1],
  );
  // A saved account reads its own row; two accounts in one game are one game that day
  assert.equal(getAchievementTotals(undefined, "me").turretKills, 2);
  assert.equal(getAchievementTotals(undefined, "all").bestDay, 1);

  // Team shares, on their exact thresholds: 30% of the team's damage, 80% of its kills.
  // getRecords runs on the same database.
  sqlite.exec(schema.match(/CREATE TABLE IF NOT EXISTS live_stat_peaks \([^;]*;/)[0]);
  sqlite.exec(
    "CREATE TABLE match_timeline_events (game_id, event_type, killer_id, victim_id, timestamp_ms, shutdown_bounty)",
  );
  if (!sqlite.prepare("SELECT 1 FROM pragma_table_info('games') WHERE name = 'raw_gz'").get())
    sqlite.exec("ALTER TABLE games ADD COLUMN raw_gz BLOB");
  const recordStubs = {
    "../../db": stubs["../db"],
    "../cache": stubs["./cache"],
    "../filters": `${stubs["./filters"]}
      export const applyTimeFilter = () => ({ sql: "", params: [] });
      export const participantFilter = null, ownerFilter = null, firstAugmentSlot = null;
      export const EXCLUDED_ITEM_IDS = [], EXCLUDED_CS_SQL = "0";`,
    "./items": "export const TRINKET_ITEM_IDS = []",
    "../gold-swings": "export const allGoldSwings = () => new Map([[1, 6200]])",
  };
  registerHooks({
    resolve: (specifier, context, next) => {
      if (context.parentURL?.endsWith("/db/stats/overview.ts") && recordStubs[specifier])
        return { url: stub(recordStubs[specifier]), shortCircuit: true };
      const bare = context.parentURL?.includes("/src/") && /^\.[^?]*\/[\w-]+$/.test(specifier);
      return next(bare ? `${specifier}.ts` : specifier, context);
    },
  });
  const { getRecords } = await import("../src/main/db/stats/overview.ts");
  const shares = () => {
    const { carryGames, bloodyGames } = getAchievementTotals();
    const { damageShare, killParticipation } = getRecords().extras;
    return [carryGames, bloodyGames, damageShare?.value, killParticipation?.value];
  };
  sqlite.exec(`UPDATE player_stats SET kills = 1, assists = 7, total_damage_dealt = 30;
    UPDATE tracked_game_stats SET kills = 1, assists = 7, total_damage_dealt = 30;
    UPDATE match_participants SET team_id = 100, kills = 1, assists = 7, total_damage_dealt = 30`);
  // A lone saved row is no team
  assert.deepEqual(shares().slice(0, 2), [0, 0]);
  const other = { game_id: 1, participant_id: 4, puuid: "mate", team_id: 100 };
  insert("match_participants", { ...other, kills: 9, total_damage_dealt: 70 });
  const enemy = { game_id: 1, participant_id: 8, puuid: "enemy", team_id: 200 };
  insert("match_participants", { ...enemy, kills: 50, total_damage_dealt: 900 });
  assert.deepEqual(shares(), [1, 1, 30, 80]);
  // More takedowns than team kills (Arena) sets no participation record
  sqlite.exec("UPDATE player_stats SET assists = 20; UPDATE tracked_game_stats SET assists = 20");
  assert.equal(shares()[3], undefined);
  // The biggest shutdown is yours alone; damage to everything comes from the stored payload
  const own = sqlite
    .prepare("SELECT game_id, participant_id FROM match_participants WHERE puuid = 'me' LIMIT 1")
    .get();
  sqlite
    .prepare("INSERT INTO match_timeline_events VALUES (?, 'CHAMPION_KILL', ?, 0, 1, ?)")
    .run(own.game_id, own.participant_id, 450);
  const payload = {
    participants: [{ participantId: own.participant_id, stats: { magicDamageDealt: 1234 } }],
  };
  sqlite
    .prepare("UPDATE games SET raw_gz = ? WHERE game_id = ?")
    .run(gzipSync(JSON.stringify(payload)), own.game_id);
  const { extras } = getRecords();
  assert.deepEqual([extras.shutdown?.value, extras.magicDamageAll?.value], [450, 1234]);
  // Without the player's own participant row there is nothing to count
  sqlite.exec("DELETE FROM match_participants WHERE puuid = 'me'");
  assert.deepEqual(shares(), [0, 0, undefined, undefined]);
}

// Play-style labels: strongest first, at most three, none on a tiny sample
const { styleLabels } = await import("../src/renderer/lib/achievements.ts");
const style = {
  statsEligibleGames: 10,
  damageShare: 0.23,
  avgKills: 8,
  avgDeaths: 5,
  avgAssists: 12,
  avgDamageDealt: 40_000,
  avgDamageTaken: 60_000,
  avgDamageHealed: 15_000,
  avgGameLength: 1200,
};
assert.deepEqual(
  styleLabels(style).map((l) => l.name),
  ["Survivor", "Frontline", "Damage dealer"],
);
assert.deepEqual(styleLabels({ ...style, statsEligibleGames: 9 }), []);

// The order skills are maxed in; null while it could still change
for (const [skills, order] of [
  ["QWEQQRQQ", null],
  ["QWEQQRQQW", "QWE"],
  ["QWEQQRQEQEREEWWRWW", "QEW"],
  ["QWE", null],
])
  assert.equal(maxOrder([...skills]), order, skills);

const buy = (item_id, timestamp_ms, event_type = "ITEM_PURCHASED") => ({
  event_type,
  timestamp_ms,
  participant_id: 1,
  item_id,
});
const order = buildOrder(
  [
    // A component, a finished item bought and undone (no item id is stored), then two finished ones
    {
      win: 1,
      participantId: 1,
      events: [buy(9, 1), buy(1, 5), buy(null, 6, "ITEM_UNDO"), buy(2, 10), buy(1, 20)],
    },
    // A copy of the same item counts once
    { win: 0, participantId: 1, events: [buy(2, 30), buy(12, 40), buy(3, 50)] },
  ],
  { 1: 1, 2: 2, 12: 2, 3: 3 },
);
assert.deepEqual(order.slots[0], {
  games: 2,
  avgMs: 20,
  items: [{ id: 2, games: 2, wins: 1, avgMs: 20 }],
});
assert.deepEqual(
  order.slots.slice(1).map((slot) => slot.items.map((item) => item.id)),
  [[1, 3], []],
);
assert.deepEqual(
  coreItemIds({
    1: { name: "Boots", categories: ["Boots"], from: [2], price: 1100 },
    3: { name: "Sword", from: [4], price: 3000 },
  }),
  { 3: 3 },
);

// Only the top quarter gets a type, and a number that is zero for everyone gives none
const none = { magic: 0, physical: 0, healing: 0, crowdControl: 0 };
const types = teamTypes([1, 2, 3, 4].map((tanky) => ({ key: `t${tanky}`, tanky, ...none })));
assert.deepEqual([...types], [["t4", ["tanky"]]]);

// Item 7 in all 10 games against tanky teams and in none of the other 10
const lift = itemsByEnemyType(
  Array.from({ length: 20 }, (_, i) => ({
    items: i < 10 ? [7, 8] : [8],
    types: i < 10 ? ["tanky"] : [],
  })),
);
assert.deepEqual(lift[0], {
  type: "tanky",
  games: 10,
  items: [{ id: 7, games: 10, share: 100, usual: 50 }],
});
assert.deepEqual(lift[1], { type: "magic", games: 0, items: [] });

const moved = patchChanges(
  [
    { id: 1, games: 20, wins: 14 },
    { id: 2, games: 20, wins: 6 },
    { id: 3, games: 60, wins: 30 },
  ],
  [
    { id: 1, games: 20, wins: 8 },
    { id: 2, games: 20, wins: 12 },
    { id: 4, games: 60, wins: 30 },
  ],
  1,
);
assert.deepEqual(
  [moved.winsUp, moved.winsDown, moved.picksUp, moved.picksDown].map((rows) =>
    rows.map((r) => r.id),
  ),
  [[1], [2], [3], [4]],
);
assert.deepEqual([moved.winsUp[0].before, moved.winsUp[0].now].map(Math.round), [40, 70]);
console.log("champion build and patch checks passed");

// Win streaks stay within one account; the best day needs three games and more wins than losses
{
  const at = (day, hour) => new Date(2026, 11, day, hour).getTime();
  const game = (day, hour, win, puuid = "a") => ({ game_creation: at(day, hour), win, puuid });
  const games = [
    game(1, 10, 1),
    game(1, 11, 1, "b"),
    game(1, 12, 1),
    game(2, 10, 0, "b"),
    game(2, 11, 1),
    game(3, 10, 1),
    game(3, 11, 1),
  ];
  assert.equal(longestWinStreak(games).length, 5);
  assert.deepEqual(longestWinStreak([game(1, 1, 0)]), []);
  assert.deepEqual(bestDay(games), { time: at(1, 10), games: 3, wins: 3 });
  assert.equal(bestDay([game(1, 1, 1), game(1, 2, 0), game(1, 3, 0)]), null);
}

// Missions: goals come from earlier weeks only, so a game this week moves progress and no goal
{
  const monday = new Date(2026, 11, 21).getTime();
  assert.equal(weekStart(new Date(2026, 11, 27, 23, 59).getTime()), monday);
  assert.equal(weekStart(monday), monday);
  const game = (day, champion_id) => ({
    game_creation: new Date(2026, 11, day, 12).getTime(),
    champion_id,
    win: 1,
    kills: 10,
    deaths: 1,
    assists: 20,
    damage: 30000,
    score: 80,
  });
  const now = new Date(2026, 11, 23).getTime();
  const past = Array.from({ length: 12 }, (_, i) => game(14, i));
  const before = weeklyMissions(past, now);
  const after = weeklyMissions([...past, game(22, 1)], now);
  assert.equal(before.length, 4);
  assert.equal(new Set(before.map((m) => m.key)).size, 4);
  assert.deepEqual(
    after.map((m) => m.target),
    before.map((m) => m.target),
  );
  assert.ok(before.every((m) => m.value === 0) && after.every((m) => m.value > 0));
  // Two accounts' wins in a row are no streak
  const streak = weeklyMissions(
    ["a", "b", "a", "b"].map((puuid) => ({ ...game(22, 1), puuid })),
    now,
  ).find((m) => m.key === "streak");
  assert.equal(streak?.value, 2);
  assert.ok(weeklyMissions([], now).every((m) => m.target > 0 && !m.done));
  const next = weeklyMissions(past, new Date(2026, 11, 28).getTime());
  assert.notDeepEqual(
    next.map((m) => m.key),
    before.map((m) => m.key),
  );
}

assert.deepEqual(
  [goldTurn(true, 6200), goldTurn(false, 4000), goldTurn(true, null)],
  ["Won from 6.2k behind", "Lost from 4.0k ahead", null],
);

// What one game moved: a tier reached is not also listed as closer
{
  const { achievementMoves, topKillers } = await import("../src/renderer/lib/achievements.ts");
  const moves = achievementMoves({ wins: 0, games: 0 }, { wins: 1e6, games: 1 });
  assert.ok(moves.reached.some((a) => a.key === "wins"));
  assert.ok(!moves.closer.some((a) => a.key === "wins"));
  const kill = (killer_id, victim_id = 1) => ({
    event_type: "CHAMPION_KILL",
    killer_id,
    victim_id,
  });
  assert.deepEqual(topKillers([kill(7), kill(8), kill(8), kill(0), kill(9, 2)], 1), [
    { participantId: 8, kills: 2 },
    { participantId: 7, kills: 1 },
  ]);
}
console.log("missions, streak and last game checks passed");

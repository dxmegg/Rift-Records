import assert from "node:assert/strict";
import { matchMoments } from "../src/renderer/lib/matchMoments.ts";
import { HISTORY_PRESETS_KEY, parseHistoryPresets } from "../src/renderer/lib/historyPresets.ts";
import {
  getAccountsWithData,
  invalidateAccountsCache,
} from "../src/renderer/hooks/useChampions.ts";
import {
  matchPageKey,
  mergeMatchHistory,
  queueMatchHistoryRefresh,
  readMatchHistoryRange,
} from "../src/renderer/hooks/useMatches.ts";
import {
  analyzeRuneHistory,
  filterRuneHistoryPeriod,
  isCompleteRuneSetup,
  runeSetupKey,
  percent,
  runePerformance,
} from "../src/shared/rune-history.ts";
import {
  batchRefresh,
  ipcKey,
  lastAnswers,
  prefetchIpc,
  getPrefetchedIpc,
  discardPrefetch,
} from "../src/renderer/hooks/useIpc.ts";

{
  const kept = { game_id: 1 };
  const changed = { game_id: 2, favorite: 1 };
  const incoming = { game_id: 4 };
  const previous = [kept, { game_id: 2, favorite: 0 }, { game_id: 3 }];
  const update = { order: [4, 2, 1], matches: [incoming, changed], total: 40 };
  const merged = mergeMatchHistory(previous, update);
  assert.deepEqual(merged, { matches: [incoming, changed, kept], total: 40 });
  assert.equal(merged.matches[2], kept, "unchanged cards keep their object identity");
  assert.throws(() => mergeMatchHistory(previous, { ...update, matches: [] }), /Missing match/);
  const first = queueMatchHistoryRefresh(undefined, 0, 1, { added: [4] });
  const second = queueMatchHistoryRefresh(first, 0, 2, { added: [], changed: [2, 4] });
  assert.deepEqual(second, { revision: 2, changed: [4, 2] });
  const bulk = queueMatchHistoryRefresh(second, 0, 3, { added: [] });
  assert.deepEqual(queueMatchHistoryRefresh(bulk, 0, 4, { added: [5] }), { revision: 4 });
  assert.deepEqual(queueMatchHistoryRefresh(undefined, 1, 3, { added: [5] }), { revision: 3 });
}

{
  const rows = Array.from({ length: 250 }, (_, i) => ({ game_id: i + 1 }));
  const bounds = [];
  const read = async (limit, offset) => {
    bounds.push([limit, offset]);
    return { matches: rows.slice(offset, offset + limit), total: rows.length };
  };
  assert.deepEqual(await readMatchHistoryRange(read, 25, 205, 25, () => true), {
    matches: rows.slice(25, 230),
    total: 250,
  });
  assert.deepEqual(bounds, [
    [100, 25],
    [100, 125],
    [5, 225],
  ]);

  bounds.length = 0;
  assert.equal(await readMatchHistoryRange(read, 0, 205, 25, () => bounds.length < 2), undefined);
  assert.deepEqual(bounds, [
    [100, 0],
    [100, 100],
  ]);

  bounds.length = 0;
  await assert.rejects(
    readMatchHistoryRange(
      async (limit, offset) => {
        const page = await read(limit, offset);
        return offset ? { ...page, total: page.total - 1 } : page;
      },
      0,
      205,
      25,
      () => true,
    ),
    /match list changed/,
  );
  await assert.rejects(
    readMatchHistoryRange(
      (limit, offset) => read(limit, offset > 0 ? offset - 1 : offset),
      0,
      205,
      25,
      () => true,
    ),
    /match list changed/,
  );
}

{
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const requests = [first.promise, second.promise];
  globalThis.window = { api: { listAccountsWithData: () => requests.shift() } };
  try {
    const stale = getAccountsWithData();
    invalidateAccountsCache();
    const fresh = getAccountsWithData();
    first.reject(new Error("Old request failed"));
    await assert.rejects(stale, /Old request failed/);
    assert.equal(getAccountsWithData(), fresh);
    second.resolve([]);
    assert.deepEqual(await fresh, []);
  } finally {
    invalidateAccountsCache();
    delete globalThis.window;
  }
}

{
  assert.equal(HISTORY_PRESETS_KEY.startsWith("view:"), false);
  assert.deepEqual(parseHistoryPresets("bad JSON"), []);
  assert.equal(parseHistoryPresets('{"version":2,"views":[]}'), null);
  const filters = {
    championId: 1,
    patch: "16.2",
    queue: 2400,
    result: "win",
    turn: "comeback",
    favorites: true,
    tag: "Warmup",
    sort: "score",
    sortDir: "asc",
  };
  const stored = JSON.stringify({
    version: 1,
    views: [
      {
        id: "local-view",
        name: "Warmup wins",
        filters: { ...filters, account: "private", fromMs: 100 },
      },
    ],
  });
  assert.deepEqual(parseHistoryPresets(stored), [
    { id: "local-view", name: "Warmup wins", filters },
  ]);
  assert.notEqual(matchPageKey(filters, 25), matchPageKey({ ...filters, tag: "Other" }, 25));
}

{
  const events = [
    { event_index: 1, timestamp_ms: 20_000, event_type: "CHAMPION_KILL", victim_id: 7 },
    {
      event_index: 2,
      timestamp_ms: 20_000,
      event_type: "CHAMPION_KILL",
      victim_id: 3,
      shutdown_bounty: 450,
    },
    { event_index: 3, timestamp_ms: 20_000, event_type: "CHAMPION_KILL", victim_id: 3 },
    {
      event_index: 4,
      timestamp_ms: 90_000,
      event_type: "ELITE_MONSTER_KILL",
      monster_type: "DRAGON",
    },
    {
      event_index: 5,
      timestamp_ms: 120_000,
      event_type: "BUILDING_KILL",
      building_type: "TOWER_BUILDING",
    },
  ];
  assert.deepEqual(matchMoments(events, 3, "Jinx", false), [
    { eventIndex: 2, ms: 20_000, label: "Jinx's first death" },
    { eventIndex: 2, ms: 20_000, label: "First shutdown" },
    { eventIndex: 5, ms: 120_000, label: "First objective · Tower" },
  ]);
  assert.deepEqual(
    matchMoments(events, 7, "Ashe", true).map((moment) => moment.eventIndex),
    [1, 2, 4],
  );
  assert.deepEqual(matchMoments(events.slice(0, 1), 3, "Jinx", false), []);
  const outOfOrder = [{ ...events[1], timestamp_ms: 60_000 }, ...events.slice(2), events[0]];
  assert.deepEqual(
    matchMoments(outOfOrder, 3, "Jinx", true).map(({ eventIndex }) => eventIndex),
    [3, 2, 4],
  );
  assert.equal(matchMoments([...events].reverse(), 3, "Jinx", false)[0].eventIndex, 2);
}

{
  const day = 86_400_000;
  const now = 40 * day;
  const game = (gameId, playedAt, shards, result = {}) => ({
    gameId,
    playedAt,
    queue: 450,
    patch: "16.1",
    account: "test",
    championId: 1,
    win: null,
    kills: null,
    deaths: null,
    assists: null,
    ...result,
    setup: {
      primaryStyle: 8000,
      secondaryStyle: 8100,
      runes: [8005, 9104, null, null, 8106, null],
      shards,
    },
  });
  const games = [
    game(1, now - day, [5008, 5008, null], { win: true, kills: 0, deaths: 1, assists: 0 }),
    game(2, now - day + 1, [5008, null, null], { win: false }),
    game(3, now, [5005, null, 5011]),
    game(4, now, [null, null, null], { win: false }),
    game(5, now - day - 1, [5005, null, null], { win: true }),
    game(6, null, [null, null, null]),
    game(7, now - 7 * day, [null, null, null]),
    game(8, now - 30 * day, [null, null, null]),
  ];
  for (const [period, expected] of [
    ["24h", [1, 2, 3, 4]],
    ["7d", [1, 2, 3, 4, 5, 7]],
    ["30d", [1, 2, 3, 4, 5, 7, 8]],
    ["full", [1, 2, 3, 4, 5, 6, 7, 8]],
  ]) {
    assert.deepEqual(
      filterRuneHistoryPeriod(games, period, now).map(({ gameId }) => gameId),
      expected,
    );
  }

  const scoped = filterRuneHistoryPeriod(games, "24h", now);
  const result = analyzeRuneHistory(scoped);
  assert.deepEqual(
    result.shards.map(({ slot, id, eligibleGames, games }) => [
      slot,
      id,
      eligibleGames,
      games.length,
    ]),
    [
      ["Offense", 5008, 3, 2],
      ["Offense", 5005, 3, 1],
      ["Flex", 5008, 1, 1],
      ["Defense", 5011, 1, 1],
    ],
  );
  assert.equal(new Set(result.shards.map(({ key }) => key)).size, 4);
  assert.equal(result.runes.find(({ id }) => id === 8005)?.games.length, 4);
  assert.equal(result.setups.length, 4);
  assert.equal(result.baseline.games, 4);
  assert.equal(result.baseline.results, 3);
  assert.equal(result.baseline.winRate, percent(1, 3));
  assert.equal(result.baseline.kda, 0);
  const defense = result.shards.find(({ slot }) => slot === "Defense");
  assert.ok(defense);
  assert.equal(runePerformance(defense.games).winRate, null);
  assert.equal(runePerformance(defense.games).kda, null);
  assert.deepEqual(analyzeRuneHistory([games[3]]).shards, []);
  assert.equal(percent(0, 0), null);
  const partial = { ...games[0].setup, runes: [8005, null, null, null, null, 8106] };
  const withoutPerks = {
    ...games[1],
    setup: { ...partial, runes: [8005, null, null, null, null, null] },
  };
  const slotHistory = analyzeRuneHistory([games[0], withoutPerks]);
  assert.equal(slotHistory.runes.find(({ id }) => id === 8005)?.eligibleGames, 2);
  assert.equal(slotHistory.runes.find(({ id }) => id === 9104)?.eligibleGames, 1);
  assert.equal(
    runeSetupKey(partial),
    runeSetupKey({ ...partial, runes: [8005, null, null, null, 8106, null] }),
  );
  assert.equal(isCompleteRuneSetup(partial), false);
  assert.equal(
    isCompleteRuneSetup({
      ...partial,
      runes: [8005, 8009, 9104, 8014, 8106, 8139],
      shards: [5008, 5008, 5011],
    }),
    true,
  );
}

{
  const filters = [2400, "16.1"];
  const champions = ipcKey("/tier-list/champions", filters);
  const items = ipcKey("/tier-list/items", filters);
  assert.notEqual(champions, items);
  let finish;
  const answer = new Promise((resolve) => (finish = resolve));
  prefetchIpc(champions, () => answer);
  prefetchIpc(items, () => "not requested while a prefetch is active");
  const pending = getPrefetchedIpc(champions);
  assert.ok(pending);
  assert.equal(getPrefetchedIpc(items), undefined);
  discardPrefetch(champions);
  prefetchIpc(items, () => "not requested while the discarded IPC is still running");
  assert.equal(getPrefetchedIpc(items), undefined);
  finish("stale");
  assert.equal(await pending, null);
  assert.equal(lastAnswers.has(champions), false);
  prefetchIpc(items, () => Promise.reject(new Error("speculative IPC failed")));
  const failed = getPrefetchedIpc(items);
  assert.ok(failed);
  assert.equal(await failed, null);
  assert.equal(lastAnswers.has(items), false);
  prefetchIpc(items, () => ["item"]);
  await getPrefetchedIpc(items);
  assert.deepEqual(lastAnswers.get(items), ["item"]);
  lastAnswers.clear();
}
import {
  addQueueLabels,
  minimapForGameMode,
  QUEUE_LABELS,
  toQueueNames,
  hasVision,
  QUEUE_SCOPE_MAYHEM,
  QUEUE_SCOPE_RANKED,
  QUEUE_SCOPE_SR,
  RANKED_QUEUE_IDS,
  QUEUE_SCOPE_IDS,
  SR_QUEUE_IDS,
  hasSavedStats,
  qualityMode,
} from "../src/shared/queues.ts";
import { qualityColor, qualityTier } from "../src/renderer/lib/quality.ts";
import { countText } from "../src/renderer/lib/motion.ts";
import {
  lastTakedownMs,
  premadeGroups,
  purchaseOrder,
  skillOrder,
} from "../src/shared/match-build.ts";
import { deathInsights, heroSentence, pentakillMs } from "../src/shared/match-insights.ts";
import { groupGames, groupTeammates } from "../src/shared/groups.ts";
import {
  breakdown,
  dayStart,
  matchRange,
  groupDaysAndSessions,
  latestSession,
  recentTeammates,
  uniqueGames,
} from "../src/renderer/lib/matchSessions.ts";
import { parseTimeline } from "../src/main/timeline.ts";
import { modeLabel } from "../src/shared/queues.ts";
import { formatDate } from "../src/renderer/lib/format.ts";

// Even across local clock changes, adjacent date filters meet at the session boundary.
for (const day of [new Date(2026, 2, 28), new Date(2026, 9, 24), new Date(2026, 11, 31)]) {
  const { fromMs, untilMs } = matchRange(day.getTime());
  assert.equal(dayStart(fromMs), day.getTime());
  assert.equal(dayStart(untilMs - 1), day.getTime());
  assert.equal(matchRange(dayStart(untilMs)).fromMs, untilMs);
}
assert.equal(
  matchRange(new Date(2026, 11, 20).getTime(), true).untilMs,
  new Date(2027, 0, 1, 5).getTime(),
);

// Match build and premades
const e = (event_type, ms, more) => ({
  event_type,
  timestamp_ms: ms,
  participant_id: 1,
  ...more,
});
const events = [
  e("ITEM_PURCHASED", 1, { item_id: 10 }),
  e("ITEM_PURCHASED", 2, { item_id: 11 }),
  e("ITEM_UNDO", 3, { item_id: 11 }),
  e("ITEM_SOLD", 4, { item_id: 10 }),
  e("ITEM_PURCHASED", 5, { item_id: 12, participant_id: 2 }),
  e("SKILL_LEVEL_UP", 6, { skill_slot: 1, level_up_type: "NORMAL" }),
  e("SKILL_LEVEL_UP", 7, { skill_slot: 1, level_up_type: "EVOLVE" }),
  e("SKILL_LEVEL_UP", 8, { skill_slot: 4, level_up_type: "NORMAL" }),
  e("CHAMPION_KILL", 9, { killer_id: 1, assisting_participant_ids: null }),
  e("CHAMPION_KILL", 20, { killer_id: 3, assisting_participant_ids: "[1,4]" }),
  e("CHAMPION_KILL", 30, { killer_id: 3, assisting_participant_ids: "[4]" }),
];
assert.deepEqual(
  purchaseOrder(events, 1).map((p) => [p.itemId, p.sold]),
  [
    [10, false],
    [10, true],
  ],
);
assert.deepEqual(skillOrder(events, 1), ["Q", "R"]);
assert.equal(lastTakedownMs(events, 1), 20);
assert.equal(lastTakedownMs(events, 9), null);

const p = (championId, teamParticipantId) => ({ championId, teamParticipantId });
const groups = premadeGroups({ teamOne: [p(1, 5), p(2, 5), p(3, 6)], teamTwo: [p(1, 7), p(4, 7)] });
assert.deepEqual(
  [...groups],
  [
    ["100:1", 1],
    ["100:2", 1],
    ["200:1", 2],
    ["200:4", 2],
  ],
);
assert.equal(premadeGroups(undefined).size, 0);

// Teammate groups
{
  const row = (game_id, key, win = 1, team_id = 100) => ({
    game_id,
    team_id,
    game_creation: game_id,
    key,
    name: key.toUpperCase(),
    win,
    kills: 1,
    deaths: 1,
    assists: 1,
  });
  const groups = groupTeammates([
    row(1, "a"),
    row(1, "b"),
    row(1, "random"),
    row(2, "b", 0),
    row(2, "a", 0),
    row(3, "a"),
    row(3, "c"),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(
    [groups[0].names, groups[0].games, groups[0].wins, groups[0].kills],
    [["A", "B"], 2, 1, 4],
  );
  const opposite = [1, 2].flatMap((id) => [
    row(id, "a"),
    row(id, "b"),
    row(id, "c", 0, 200),
    row(id, "d", 0, 200),
  ]);
  assert.deepEqual(
    groupTeammates(opposite).map((g) => [g.id, g.wins]),
    [
      ["a|b", 2],
      ["c|d", 0],
    ],
  );
  assert.equal(groupGames(opposite, "c|d").length, 2);
  // The group's page shows the games its row counts
  assert.deepEqual(
    groupGames([row(1, "a"), row(1, "b"), row(2, "b"), row(2, "a"), row(3, "a")], groups[0].id).map(
      (team) => [team[0].game_id, team.map((r) => r.key)],
    ),
    [
      [1, ["a", "b"]],
      [2, ["a", "b"]],
    ],
  );
}

// Group teammates by the last game ID before limiting to four. Preserve the main ranking.
{
  const players = [3, 5, 1, 5, 2, 4].map((lastPlayed, id) => ({
    id,
    lastPlayed,
    lastGameId: lastPlayed,
  }));
  assert.deepEqual(
    recentTeammates(players).map((p) => p.id),
    [1, 5, 0, 4],
  );
  assert.equal(players[0].id, 0);
  assert.equal(
    recentTeammates([
      { lastPlayed: 5, lastGameId: 1 },
      { lastPlayed: 5, lastGameId: 2 },
    ]).length,
    2,
  );
  assert.deepEqual(recentTeammates([]), []);
}

// Match history sessions
{
  const match = (game_id, iso, game_version) => ({
    game_id,
    game_creation: new Date(iso).getTime(),
    game_duration: 900,
    game_version,
    is_remake: 0,
    win: 1,
    kills: 1,
    deaths: 1,
    assists: 1,
    score: null,
  });
  // Newest first: Thursday and Monday of one week, then the Sunday before
  const matches = [
    match(3, "2026-11-26T20:00:00", "16.23"),
    match(2, "2026-11-23T20:00:00", "16.22"),
    match(1, "2026-11-22T20:00:00", "16.22"),
  ];
  const sizes = (grouping) => groupDaysAndSessions(matches, grouping).map((g) => g.games);
  assert.deepEqual(sizes("day"), [1, 1, 1]);
  assert.deepEqual(sizes("week"), [2, 1]);
  assert.equal(groupDaysAndSessions(matches, "week")[0].label, "Week of 23 November 2026");
  assert.deepEqual(sizes("patch"), [1, 2]);
  assert.match(groupDaysAndSessions(matches, "patch")[0].label, /26\.23/);
  // A list not in date order (shown while a new sort loads) still gets unique keys
  for (const grouping of ["day", "week", "patch"]) {
    const keys = groupDaysAndSessions([matches[0], matches[2], matches[1]], grouping).map(
      (g) => g.key,
    );
    assert.equal(new Set(keys).size, keys.length);
  }
  const sameSession = [
    match(4, "2026-11-26T20:45:00", "16.23"),
    match(5, "2026-11-26T20:45:00", "16.23"),
    matches[0],
  ];
  for (const ordered of [sameSession, [...sameSession].reverse()]) {
    const firstPage = groupDaysAndSessions(ordered.slice(0, 2))[0].sessions[0];
    const fullSession = groupDaysAndSessions(ordered)[0].sessions[0];
    assert.equal(fullSession.key, firstPage.key);
    assert.deepEqual(
      fullSession.matches.map((entry) => entry.game_id),
      ordered.map((entry) => entry.game_id),
    );
  }
}

{
  const now = new Date(2026, 11, 29, 12).getTime();
  assert.equal(formatDate(new Date(2026, 11, 10, 12).getTime(), now), "10 Dec");
  assert.equal(formatDate(new Date(2025, 11, 10, 12).getTime(), now), "10 Dec 2025");
  assert.equal(formatDate(NaN, now), "Invalid Date");
}

// Timeline decoding
{
  const { events } = parseTimeline({
    frames: [
      {
        timestamp: 1000,
        events: [
          { type: "WARD_PLACED", wardType: "YELLOW_TRINKET", creatorId: 7, timestamp: 1000 },
          { type: "ITEM_PURCHASED", participantId: 3, itemId: 1055, timestamp: 1100 },
          { type: "WARD_KILL", killerId: 2, timestamp: 1200 },
          { type: "WARD_PLACED", creatorId: 6, participantId: 0, timestamp: 1300 },
          { type: "WARD_PLACED", participantId: 4, timestamp: 1400 },
          { type: "WARD_PLACED", creatorId: 0, timestamp: 1500 },
        ],
      },
    ],
  });
  assert.equal(events[0].participant_id, 7); // placer comes from creatorId
  assert.equal(events[1].participant_id, 3);
  assert.equal(events[2].participant_id, null);
  assert.deepEqual(
    events.slice(3).map((event) => event.participant_id),
    [6, 4, null],
  );
}

{
  // Queue labels and maps
  // Each game gets the minimap of its own map; an unknown mode gets none instead of the ARAM one
  assert.match(minimapForGameMode("CLASSIC").image, /map11\.png$/);
  assert.match(minimapForGameMode("TUTORIAL_MODULE_2").image, /map11\.png$/);
  assert.match(minimapForGameMode("KIWI").image, /map12\.png$/);
  assert.equal(minimapForGameMode("CHERRY"), null);
  assert.equal(minimapForGameMode(null), null);

  const names = toQueueNames([
    { id: 450, name: "Other ARAM" },
    { id: 999999, name: "" },
    { id: 999999, name: " New Mode " },
    { id: "5", name: "Bad id" },
    null,
  ]);
  assert.deepEqual(names, { 450: "Other ARAM", 999999: "New Mode" });
  assert.deepEqual(toQueueNames({ not: "a list" }), {});

  addQueueLabels(names);
  assert.equal(QUEUE_LABELS[450], "ARAM"); // the built-in name wins
  assert.equal(QUEUE_LABELS[999999], "New Mode");

  // Summoner's Rift scope: holds ranked, rotating modes and bots; no other map, custom or tutorial
  for (const queue of [...RANKED_QUEUE_IDS, 400, 490, 700, 900, 1900, 850])
    assert.ok(SR_QUEUE_IDS.includes(queue), `SR has ${queue}`);
  for (const queue of [0, 450, 1700, 2000, 2400, 3140])
    assert.ok(!SR_QUEUE_IDS.includes(queue), `SR leaves out ${queue}`);
  assert.ok(SR_QUEUE_IDS.every(hasSavedStats));
  assert.equal(new Set(SR_QUEUE_IDS).size, SR_QUEUE_IDS.length);
  assert.equal(QUEUE_SCOPE_IDS[QUEUE_SCOPE_SR], SR_QUEUE_IDS);
  assert.equal(QUEUE_SCOPE_IDS[QUEUE_SCOPE_RANKED], RANKED_QUEUE_IDS);
  assert.equal(QUEUE_SCOPE_IDS[420], undefined); // a plain queue id is no scope
  assert.equal(qualityMode(QUEUE_SCOPE_SR), "sr");

  // Vision in records
  {
    // Records shows vision cards only where there is a vision game: not in Mayhem, ARAM or Arena
    for (const queue of [QUEUE_SCOPE_MAYHEM, 2400, 2450, 450, 1700]) {
      assert.equal(hasVision(queue), false, `vision in ${queue}`);
    }
    for (const queue of [undefined, QUEUE_SCOPE_RANKED, QUEUE_SCOPE_SR, 420, 400]) {
      assert.equal(hasVision(queue), true, `vision in ${queue}`);
    }
  }

  // Mode-specific quality colours
  {
    // Thresholds are per mode
    assert.equal(qualityTier("kda", 4.2, "mayhem"), "great");
    assert.equal(qualityTier("kda", 4.2, "aram"), "good");
    assert.equal(qualityTier("kda", 4.19, "mayhem"), "good");
    assert.equal(qualityTier("dpm", 2000, "mayhem"), "poor");
    assert.equal(qualityTier("dpm", 2000, "arena"), "good");

    // Prestige and the fixed scales
    assert.equal(qualityTier("kda", 7.9, "mayhem"), "prestige");
    assert.equal(qualityTier("score", 100, null), "prestige");
    assert.equal(qualityTier("score", 99, null), "elite");
    assert.equal(qualityTier("score", 49, null), "poor");

    // Win rate: Mayhem steps and small samples pulled to the middle
    // 7/10 in Mayhem grades as 65 %, 28/40 as 68 %, 10/10 as 80 %
    assert.equal(qualityTier("winRate", 70, "mayhem", 10), "great");
    assert.equal(qualityTier("winRate", 70, "mayhem", 40), "great");
    assert.equal(qualityTier("winRate", 100, "mayhem", 10), "prestige");
    assert.equal(qualityTier("winRate", 60, "mayhem", 30), "good");
    assert.equal(qualityTier("winRate", 100, "mayhem", 9), null);
    assert.equal(qualityTier("winRate", 40, "mayhem", 10), "fair");
    assert.equal(qualityTier("winRate", 40, "mayhem", 100), "poor");
    // ARAM, Arena and SR keep the plain 45 / 50 / 55 / 60 / 70; the ALL view (no mode) gets no colour
    assert.equal(qualityTier("winRate", 71, "sr", 1000), "prestige");
    assert.equal(qualityTier("winRate", 71, null, 1000), null);
    assert.equal(qualityTier("winRate", 70, "arena", 20), "elite");

    // No data means no colour
    assert.equal(qualityTier("kda", null, "mayhem"), null);
    assert.equal(qualityTier("kda", 5, null), null);
    assert.equal(qualityTier("winRate", 80, null, 9), null);
    assert.equal(qualityTier("dpm", Number.NaN, "aram"), null);

    // Queues map to modes
    assert.equal(qualityMode(2400), "mayhem");
    assert.equal(qualityMode(1750), "arena");
    assert.equal(qualityMode(450), "aram");
    assert.equal(qualityMode(420), "sr");
    assert.equal(qualityMode(1820), null);
    assert.equal(qualityMode(undefined), null);
    assert.equal(qualityMode(-1), "mayhem");
    assert.equal(qualityMode(-2), null);

    // Colours for bars and chart points: fair and no step are plain ink, prestige is gold
    assert.equal(qualityColor(null), "var(--theme-text)");
    assert.equal(qualityColor("fair"), "var(--theme-quality-fair)");
    assert.equal(qualityColor("good"), "var(--theme-quality-good)");
    assert.equal(qualityColor("prestige"), "var(--theme-gold)");
  }
}

// Count-up text keeps its format, and leaves times and ratios alone
assert.equal(countText("12,400", 0.5), "6,200");
assert.equal(countText("48.6%", 0.5), "24.3%");
assert.equal(countText("34.00", 1), "34.00");
assert.equal(countText("18:25", 0.5), "18:25");

// Home's last session: newest first, cut at the first break over 2 hours
{
  const at = (minutes) => ({ game_creation: minutes * 60_000, game_duration: 1200 });
  const sizes = [[], [at(0)], [at(200), at(90), at(0)], [at(500), at(200), at(90)]].map(
    (games) => latestSession(games).length,
  );
  assert.deepEqual(sizes, [0, 1, 3, 1]);
  const ids = uniqueGames([{ game_id: 2 }, { game_id: 2 }, { game_id: 1 }]).map((g) => g.game_id);
  assert.deepEqual(ids, [2, 1]);
  const rows = breakdown(
    [
      { win: 1, score: 80, queue_id: 420 },
      { win: 0, score: null, queue_id: 2400 },
      { win: 1, score: 60, queue_id: 420 },
    ],
    (g) => modeLabel(g.queue_id),
  );
  assert.deepEqual(rows, [
    { label: "Ranked", wins: 2, losses: 0, avgScore: 70 },
    { label: "Mayhem", wins: 0, losses: 1, avgScore: null },
  ]);
  assert.equal(modeLabel(3270), "Mayhem");
}

{
  const kill = (victim, ms) => ({
    event_type: "CHAMPION_KILL",
    victim_id: victim,
    timestamp_ms: ms,
  });
  assert.deepEqual(deathInsights([kill(2, 5000)], 1, 600_000), ["Never died."]);
  const lines = deathInsights(
    [kill(1, 120_000), kill(1, 150_000), kill(1, 200_000), kill(1, 250_000), kill(2, 1)],
    1,
    900_000,
  );
  assert.equal(lines[0], "Died 4 times, about once every 3.8 min.");
  assert.ok(lines.includes("First death came early, at 2:00."));
  assert.ok(lines.includes("1 of 4 deaths came within 45 s of the one before."));
  assert.ok(lines.some((l) => l.startsWith("4 of 4 deaths fell in the first third")));
}

{
  const p = (id, team, kills, assists, damage) => ({
    participantId: id,
    teamId: team,
    playerSubteamId: null,
    puuid: `p${id}`,
    isSelf: id === 1,
    kills,
    assists,
    totalDamageDealtToChampions: damage,
  });
  const players = [
    p(1, 100, 4, 6, 600),
    p(2, 100, 6, 2, 400),
    p(3, 200, 2, 3, 500),
    p(4, 200, 3, 0, 0),
  ];
  // Team 100: 10 kills, 1000 damage; team 200: 5 kills, 500 damage
  const home = players[0];
  assert.equal(
    heroSentence(players, home, home, "Ahri"),
    "Your team dealt 100% more damage. Ahri had a hand in 10 of the 10 kills.",
  );
  assert.equal(
    heroSentence(players, players[2], players[2], "Zed"),
    "The other team dealt 100% more damage. Zed had a hand in 5 of the 5 kills.",
  );
}

// A pentakill needs five different victims chained: 10 s between the first four, 30 s for the fifth
for (const [kills, expected] of [
  [
    [
      [1000, 1],
      [5000, 2],
      [9000, 3],
      [13000, 4],
      [40000, 5],
    ],
    40000,
  ],
  [
    [
      [1000, 1],
      [5000, 2],
      [9000, 3],
      [13000, 4],
      [44000, 5],
    ],
    null,
  ],
  // The fifth kill is the first victim again
  [
    [
      [1000, 1],
      [5000, 2],
      [9000, 3],
      [13000, 4],
      [40000, 1],
    ],
    null,
  ],
  [
    [
      [1000, 1],
      [12000, 2],
      [16000, 3],
      [20000, 4],
      [24000, 5],
      [28000, 1],
    ],
    28000,
  ],
  [[], null],
]) {
  assert.equal(
    pentakillMs(kills.map(([timestamp_ms, victim_id]) => ({ timestamp_ms, victim_id }))),
    expected,
  );
}

{
  let calls = 0;
  let finishInitial;
  const initial = new Promise((resolve) => (finishInitial = resolve));
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const release = Promise.withResolvers();
  const updates = batchRefresh(() => {
    calls++;
    if (calls === 1) {
      first.resolve();
      return release.promise;
    }
    second.resolve();
    return Promise.resolve();
  }, initial);
  updates.enqueue();
  updates.enqueue();
  assert.equal(calls, 0);
  finishInitial();
  await first.promise;
  updates.enqueue();
  updates.enqueue();
  assert.equal(calls, 1);
  release.resolve();
  await second.promise;
  assert.equal(calls, 2);
  updates.enqueue();
  updates.dispose();
  await new Promise((resolve) => setTimeout(resolve, 175));
  assert.equal(calls, 2);
}

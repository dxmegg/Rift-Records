import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import {
  createPostGameCapture,
  EOG_STATS_URL,
  HONOR_URL,
  MASTERY_UPDATES_URL,
  challengeChanges,
} from "../src/main/post-game.ts";
import {
  eogExtras,
  findEogPlayer,
  mergeTelemetry,
  stripEogSecrets,
  withGameEnd,
} from "../src/shared/eog.ts";
import { mergeAccountData, EMPTY_ACCOUNT_DATA } from "../src/shared/account-data.ts";

// Capture after a game
const mastery = (points) => [
  { championId: 1, championPoints: points, lastPlayTime: points },
  { championId: 2, championPoints: 50, lastPlayTime: 1 },
];
let current = mastery(100);
const responses = {
  [`/${EOG_STATS_URL}`]: { gameId: 7, stats: true },
  [`/${HONOR_URL}`]: [
    { gameId: 7, puuid: "a" },
    { gameId: 6, puuid: "b" },
    { gameId: 7, puuid: "c" },
  ],
};
const saved = new Map();
const capture = createPostGameCapture({
  get: async (url) => {
    if (url.endsWith("local-player/champion-mastery")) return current;
    if (url in responses) return responses[url];
    throw new Error("404");
  },
  save: (gameId, kind, data) => saved.set(`${gameId}:${kind}`, data),
  delays: [1],
});

await capture.onGameStart();
current = mastery(900);
capture.onGameEnd(7);
await sleep(30);
assert.equal(saved.get("7:eog").stats, true);
assert.deepEqual(
  saved.get("7:mastery_changes").map((c) => [c.before.championPoints, c.after.championPoints]),
  [[100, 900]],
);
assert.equal(saved.get("7:honor").length, 2);
assert.equal(saved.get("6:honor").length, 1);
assert.ok(!saved.has("7:mastery_updates"), "a 404 stores nothing");

// Mastery pushed without a game id belongs to the game that just ended
await capture.onFrame(MASTERY_UPDATES_URL, { grade: "S" });
assert.equal(saved.get("7:mastery_updates").grade, "S");
capture.stop();
assert.deepEqual(stripEogSecrets({ gameId: 1, mucJwtDto: {}, multiUserChatPassword: "x" }), {
  gameId: 1,
});
const eog = {
  teams: [
    { players: [{ puuid: "a", championId: 5, teamId: 100, wins: 2, stats: { baronKills: 1 } }] },
  ],
};
const player = findEogPlayer(eog, { puuid: null, championId: 5, teamId: 100 });
assert.deepEqual(eogExtras(player), { baronKills: 1, wins: 2 });
assert.equal(findEogPlayer(eog, { puuid: "z", championId: 9, teamId: 100 }), null);
assert.deepEqual(
  challengeChanges(
    { 1: { id: 1, currentValue: 1 }, 2: { id: 2, currentValue: 3 } },
    { 1: { id: 1, currentValue: 4 }, 2: { id: 2, currentValue: 3 } },
  ).map((c) => [c.id, c.after - c.before]),
  [[1, 3]],
);
const result = {
  gameLength: 851,
  teams: [
    { isPlayerTeam: true, isWinningTeam: false },
    { isPlayerTeam: false, isWinningTeam: true },
  ],
};
const [, end] = withGameEnd([{ id: 4, name: "ChampionKill" }], result);
assert.deepEqual([end.id, end.name, end.time, end.extra.Result], [5, "GameEnd", 851, "Lose"]);
assert.equal(withGameEnd([end], result).length, 1);
assert.equal(withGameEnd([], null).length, 0);

// Merging account data
{
  const NOW = 1_000;
  const stored = {
    ...EMPTY_ACCOUNT_DATA,
    summonerLevel: 300,
    profileIconId: 7,
    rankedSolo: { tier: "GOLD", division: "II", leaguePoints: 40, wins: 10, losses: 9 },
    masteryTop: [{ championId: 1, level: 7, points: 900 }],
    challenges: { level: "GOLD", points: 5000, percentile: 0.2 },
    honor: { level: 2, checkpoint: 1 },
    riotDataAt: 10,
    clientDataAt: 20,
  };

  // No new data from either source: everything stays, dates too
  assert.deepEqual(mergeAccountData(stored, null, null, NOW), stored);

  // Riot API: full mastery in either shape becomes MasteryChampion, sorted; top 5 from it
  const riot = {
    summonerLevel: 301,
    profileIconId: null,
    rankedSolo: undefined,
    rankedFlex: { tier: "SILVER", division: "I", leaguePoints: 0, wins: 1, losses: 0 },
    mastery: [1, 2, 3, 4, 5, 6].map((id) => ({
      championId: id,
      championLevel: id,
      championPoints: id * 100,
    })),
  };
  const afterRiot = mergeAccountData(stored, riot, null, NOW);
  assert.equal(afterRiot.summonerLevel, 301);
  assert.equal(afterRiot.profileIconId, 7, "a missing icon keeps the stored one");
  assert.deepEqual(afterRiot.rankedSolo, stored.rankedSolo, "a rank not read keeps the stored one");
  assert.equal(
    mergeAccountData(stored, { ...riot, rankedSolo: null }, null, NOW).rankedSolo,
    null,
    "a league list without the queue is unranked: the old rank goes",
  );
  assert.equal(afterRiot.rankedFlex?.tier, "SILVER");
  assert.deepEqual(
    afterRiot.masteryFull?.map((m) => m.championId),
    [6, 5, 4, 3, 2, 1],
  );
  assert.deepEqual(afterRiot.masteryFull?.[0], { championId: 6, level: 6, points: 600 });
  assert.deepEqual(
    afterRiot.masteryTop?.map((m) => m.championId),
    [6, 5, 4, 3, 2],
  );
  assert.equal(afterRiot.riotDataAt, NOW);
  assert.equal(afterRiot.clientDataAt, 20, "the client date moves only with client data");
  assert.deepEqual(afterRiot.challenges, stored.challenges);

  // Client: challenges and honor; its mastery only when the Riot API gave none
  const client = {
    challenges: { level: "PLATINUM", points: 6000, percentile: null },
    honor: null,
    mastery: [{ championId: 9, level: 5, points: 50 }],
  };
  const both = mergeAccountData(stored, riot, client, NOW);
  assert.equal(both.masteryFull?.length, 6, "the Riot API's mastery wins over the client's");
  assert.equal(both.challenges?.level, "PLATINUM");
  assert.deepEqual(both.honor, stored.honor, "a missing honor keeps the stored one");
  assert.equal(both.clientDataAt, NOW);

  const clientOnly = mergeAccountData(stored, null, client, NOW);
  assert.deepEqual(clientOnly.masteryFull, [{ championId: 9, level: 5, points: 50 }]);
  assert.equal(clientOnly.riotDataAt, 10);

  // An empty mastery list is an answer (no champion played), not a missing one
  const none = mergeAccountData(stored, { ...riot, mastery: [] }, null, NOW);
  assert.deepEqual(none.masteryFull, []);
  assert.deepEqual(none.masteryTop, []);
}

// [saved, parsed, rebuilding, kept]
for (const [saved, parsed, rebuilding, kept] of [
  [0, 5000, true, 5000],
  [7, 5000, true, 7],
  [0, null, true, 0],
  [undefined, null, true, null],
  [7, 0, false, 0],
  [7, null, false, 7],
])
  assert.equal(mergeTelemetry(saved, parsed, rebuilding), kept);

import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import {
  createPostGameCapture,
  EOG_STATS_URL,
  HONOR_URL,
  MASTERY_UPDATES_URL,
  challengeChanges,
  lpChanges,
} from "../src/main/post-game.ts";
import { highlightGameId, readReplayMetadata, replayGameId } from "../src/main/game-files.ts";
import {
  damageToAll,
  endedInSurrender,
  mayhemCounters,
  replayStats,
  spellChanges,
  tradeOffers,
} from "../src/shared/match-extras.ts";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  eogExtras,
  findEogPlayer,
  mergeTelemetry,
  stripEogSecrets,
  withGameEnd,
} from "../src/shared/eog.ts";
import {
  hitKind,
  playerDeaths,
  storedDeaths,
  summarizeDeaths,
  topAttackers,
} from "../src/shared/deaths.ts";
import { mergeAccountData, EMPTY_ACCOUNT_DATA } from "../src/shared/account-data.ts";
import { levelTimes, runeNumbers, runeStatLines, usedItems } from "../src/shared/match-build.ts";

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

const hit = (over) => ({
  participantId: 6,
  type: "OTHER",
  spellName: "ahriq",
  spellSlot: 0,
  basic: false,
  physical: 0,
  magic: 100,
  true: 0,
  ...over,
});
// [hit fields, kind]
for (const [over, kind] of [
  [{}, "Q"],
  [{ spellName: "ahribasicattack", spellSlot: 64, basic: true }, "Auto attack"],
  [{ spellName: "leonabasicattack", spellSlot: 64 }, "Auto attack"],
  [{ spellName: "caitlynpassive" }, "Passive"],
  [{ spellName: "summonerdot", spellSlot: 4 }, "Summoner spell"],
  [{ spellName: "snowballfollowupcast", spellSlot: 5 }, "Summoner spell"],
  [{ spellName: "nunuesnowballburstfire", spellSlot: 2 }, "E"],
  [{ spellName: "6698active", spellSlot: 7 }, "Item"],
  [{ spellName: "augment_aram_bladewaltz", spellSlot: 52 }, "Augment"],
  [{ type: "TOWER", participantId: 0 }, "Turret"],
  [{ spellName: "" }, "Other"],
])
  assert.equal(hitKind(hit(over)), kind);
const deaths = playerDeaths(
  [
    {
      event_type: "CHAMPION_KILL",
      timestamp_ms: 5000,
      victim_id: 1,
      killer_id: 6,
      assisting_participant_ids: "[7]",
      damage_received: [hit({}), hit({ magic: 50 }), hit({ participantId: 7, magic: 400 })],
    },
    { event_type: "CHAMPION_KILL", victim_id: 2 },
  ],
  1,
);
assert.equal(deaths.length, 1);
assert.equal(deaths[0].magic, 550);
assert.deepEqual(
  deaths[0].sources.map((s) => [s.attackerId, s.magic]),
  [
    [7, 400],
    [6, 150],
  ],
);
assert.deepEqual(topAttackers(deaths, 1), [{ attackerId: 7, total: 400 }]);

// Levels and items that left the inventory without a purchase
const at = (event_type, timestamp_ms, over) => ({
  event_type,
  timestamp_ms,
  participant_id: 1,
  ...over,
});
const build = [
  at("LEVEL_UP", 90_000, { level: 6 }),
  at("ITEM_DESTROYED", 0, { item_id: 2052 }),
  at("ITEM_DESTROYED", 60_000, { item_id: 1036 }),
  at("ITEM_PURCHASED", 60_020, { item_id: 3000 }),
  at("ITEM_DESTROYED", 70_000, { item_id: 2003 }),
  at("ITEM_DESTROYED", 70_000, { item_id: 2003, participant_id: 2 }),
];
assert.deepEqual([...levelTimes(build, 1)], [[6, 90_000]]);
assert.deepEqual(usedItems(build, 1), [{ ms: 70_000, itemId: 2003 }]);

const stored = storedDeaths({
  frames: [
    {
      events: [
        {
          type: "CHAMPION_KILL",
          timestamp: 125_000,
          victimId: 1,
          killerId: 6,
          victimDamageReceived: [
            { participantId: 6, type: "OTHER", spellName: "ahriq", spellSlot: 0, magicDamage: 300 },
            { participantId: 0, type: "TOWER", physicalDamage: 100 },
          ],
        },
      ],
    },
  ],
});
const enemies = new Map([[6, 103]]);
const game = (championId, deaths) => ({
  participantId: 1,
  championId,
  enemies,
  deaths,
});
const summary = summarizeDeaths([game(10, stored), game(20, [])], null);
assert.deepEqual([summary.games, summary.deaths, summary.turretDamage], [2, 1, 100]);
assert.deepEqual(summary.byMinute, [0, 0, 1]);
// Faced in both games, hurt you in one
assert.deepEqual(summary.threats, [{ championId: 103, damage: 300, games: 2, kills: 1 }]);
// A picked champion narrows everything but the list of your champions
const picked = summarizeDeaths([game(10, stored), game(20, [])], 20);
assert.deepEqual([picked.games, picked.deaths, picked.yourChampions.length], [1, 0, 2]);

// Data kept for later: LP change, swap offers and the names of client files
assert.deepEqual(
  lpChanges(
    {
      queueMap: {
        RANKED_SOLO_5x5: { tier: "GOLD", leaguePoints: 40 },
        RANKED_FLEX_SR: { leaguePoints: 1 },
      },
    },
    {
      queueMap: {
        RANKED_SOLO_5x5: { tier: "GOLD", leaguePoints: 61 },
        RANKED_FLEX_SR: { leaguePoints: 1 },
      },
    },
  ).map((c) => [c.queue, c.before.leaguePoints, c.after.leaguePoints]),
  [["RANKED_SOLO_5x5", 40, 61]],
);

const swapped = new Map();
const swaps = createPostGameCapture({
  get: async () => {
    throw new Error("404");
  },
  save: (gameId, kind, data) => swapped.set(`${gameId}:${kind}`, data),
  delays: [],
});
const offer = (state) => ({
  localPlayerCellId: 0,
  myTeam: [{ cellId: 0, championId: 1 }],
  trades: [{ id: 5, cellId: 1, state }],
});
swaps.onChampSelect(offer("SENT"), true);
swaps.onChampSelect(offer("SENT"), false);
swaps.onChampSelect(offer("AVAILABLE"), false);
swaps.onGameEnd(9);
assert.equal(swapped.get("9:champ_select").swaps.length, 1);

assert.equal(replayGameId("EUN1-3812345678.rofl"), 3812345678);
assert.equal(replayGameId("notes.txt"), null);
assert.equal(highlightGameId("16-16_EUN1-3812345678_01.webm"), 3812345678);
assert.equal(highlightGameId("..\\16-16_EUN1-3812345678_01.exe"), null);

const replayDir = mkdtempSync(join(tmpdir(), "rr-rofl-"));
try {
  const meta = Buffer.from(JSON.stringify({ gameLength: 1, statsJson: '[{"PING":"3"}]' }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(meta.length);
  writeFileSync(join(replayDir, "ok.rofl"), Buffer.concat([Buffer.from("RIOT..."), meta, length]));
  writeFileSync(join(replayDir, "bad.rofl"), "not a replay");
  assert.equal(readReplayMetadata(join(replayDir, "ok.rofl")).statsJson[0].PING, "3");
  assert.equal(readReplayMetadata(join(replayDir, "bad.rofl")), null);
} finally {
  rmSync(replayDir, { recursive: true, force: true });
}

// Match page extras: only offers to or from you, and only numbers a replay really has
assert.equal(endedInSurrender('{"stats":{"gameEndedInSurrender":true}}'), true);
assert.equal(endedInSurrender('{"stats":{"gameEndedInSurrender":false}}'), false);
assert.deepEqual(
  replayStats({ statsJson: [{ PUUID: "a", WAS_AFK: "0", TIME_SPENT_DISCONNECTED: "6" }] }).get("a"),
  { wasAfk: 0, secondsDisconnected: 6 },
);
assert.equal(replayStats(null).size, 0);
assert.deepEqual(
  tradeOffers({
    swaps: [
      { list: "trades", cellId: 1, state: "BUSY" },
      { list: "trades", cellId: 1, state: "SENT" },
      { list: "pickOrderSwaps", cellId: 1, state: "RECEIVED" },
    ],
    team: [
      { cellId: 0, championId: 10, isMe: true },
      { cellId: 1, championId: 20, isMe: false },
    ],
  }),
  [
    { kind: "champion", sentByMe: true, myChampionId: 10, theirChampionId: 20 },
    { kind: "pickOrder", sentByMe: false, myChampionId: 10, theirChampionId: 20 },
  ],
);
assert.deepEqual(tradeOffers(null), []);

// Rune numbers: both payload shapes, runes that counted nothing left out, seconds in two digits
assert.deepEqual(runeNumbers({ stats: { perk0: 8230, perk0Var1: 8, perk1: 8226, perk1Var1: 0 } }), {
  8230: [8, 0, 0],
});
assert.deepEqual(
  runeNumbers({
    perks: { styles: [{ selections: [{ perk: 8233, var1: 9, var2: 5, var3: 0 }] }] },
  }),
  { 8233: [9, 5, 0] },
);
assert.deepEqual(runeNumbers(undefined), {});
for (const [texts, values, lines] of [
  [["Total time active: @eogvar1@:@eogvar2@"], [9, 5, 0], ["Total time active: 9:05"]],
  [["Boots Arrival Time: @eogvar1@:@eogvar2@@eogvar3@"], [10, 4, 0], ["Boots Arrival Time: 10:40"]],
  [["A: <speed>@eogvar1@</speed><br>B: @eogvar2@"], [1, 2, 0], ["A: 1", "B: 2"]],
]) {
  assert.deepEqual(runeStatLines(texts, values, String), lines);
}
assert.deepEqual(
  mayhemCounters({
    "2026_S2A2_Kiwi_AugmentDamage": 5,
    "2026_S3A2_Event_Kiwi_HatCount": 0,
    Missions_X: 9,
  }),
  { AugmentDamage: 5 },
);
assert.equal(mayhemCounters(undefined), null);
for (const payload of [
  { participants: [{ participantId: 2, stats: { physicalDamageDealt: 7 } }] },
  { info: { participants: [{ participantId: 2, physicalDamageDealt: 7 }] } },
])
  assert.deepEqual(damageToAll(payload, 2), [7, 0, 0]);
assert.equal(damageToAll({}, 2), null);
const spell = (t, slot, name) => ({ t, p: "a", slot, name });
assert.deepEqual(spellChanges([spell(0, 1, "Flash"), spell(0, 2, "Mark"), spell(9, 2, "Ghost")]), [
  { t: 9, p: "a", from: "Mark", to: "Ghost" },
]);

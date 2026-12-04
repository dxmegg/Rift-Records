// node --no-warnings scripts/check-account-data.mjs
import assert from "node:assert/strict";
import { mergeAccountData, EMPTY_ACCOUNT_DATA } from "../src/shared/account-data.ts";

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

console.log("account data checks passed");

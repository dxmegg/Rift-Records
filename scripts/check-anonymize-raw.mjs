// node --no-warnings scripts/check-anonymize-raw.mjs
import assert from "node:assert/strict";
import { anonymizeRaw } from "../src/shared/anonymize-raw.ts";

// Match-V5 shape: metadata list first, then the players with Riot ids
const v5 = {
  metadata: { matchId: "EUN1_1", participants: ["puuid-a", "puuid-b"] },
  info: {
    gameId: 1,
    participants: [
      {
        participantId: 1,
        puuid: "puuid-a",
        riotIdGameName: "Alpha",
        riotIdTagline: "EUNE",
        summonerId: "sum-a",
        kills: 3,
      },
      {
        participantId: 2,
        puuid: "puuid-b",
        riotIdGameName: "Bravo",
        riotIdTagline: "EUNE",
        riotIdName: "Bravo-old",
        summonerId: "sum-b",
        kills: 5,
      },
    ],
  },
};
// LCU shape: identities apart from the stats, numeric account ids, a history link
const lcu = {
  gameId: 2,
  ownerPuuid: "owner-long-id",
  _ownerPuuid: "saved-owner-id",
  participantIdentities: [
    {
      participantId: 1,
      player: {
        puuid: "puuid-c",
        accountId: 111,
        currentAccountId: 111,
        summonerId: 222,
        summonerName: "Charlie",
        gameName: "Charlie",
        tagLine: "EUW",
        matchHistoryUri: "/v1/stats/player_history/EUW1/111",
      },
    },
    {
      participantId: 2,
      player: {
        puuid: "puuid-d",
        accountId: 333,
        currentAccountId: 333,
        summonerId: 444,
        summonerName: "",
        gameName: "Delta",
        tagLine: "EUW",
        matchHistoryUri: "/v1/stats/player_history/EUW1/333",
      },
    },
  ],
  participants: [{ participantId: 1, stats: { kills: 7 } }],
};

const originals = {
  v5: ["puuid-a", "puuid-b", "Alpha", "Bravo", "EUNE", "sum-a", "sum-b", "Bravo-old"],
  lcu: [
    "puuid-c",
    "puuid-d",
    "111",
    "222",
    "333",
    "444",
    "Charlie",
    "Delta",
    "EUW",
    "player_history",
    "saved-owner-id",
    "owner-long-id",
  ],
};

const outV5 = anonymizeRaw(v5);
const outLcu = anonymizeRaw(lcu);
for (const value of originals.v5) assert.ok(!JSON.stringify(outV5).includes(value), value);
for (const value of originals.lcu) assert.ok(!JSON.stringify(outLcu).includes(value), value);

// The same player is the same number in the metadata list and in the player's row
assert.equal(outV5.metadata.participants[0], outV5.info.participants[0].puuid);
assert.equal(outV5.info.participants[1].puuid, "Player 2");
assert.equal(outV5.info.participants[1].riotIdGameName, "Player 2");
assert.equal(outLcu.participantIdentities[1].player.accountId, "Player 2");

// The app's owner field: the saved account's id, which LCU games do not use for the player
assert.equal(outLcu._ownerPuuid, "Your account");
assert.equal(anonymizeRaw({ ...v5, _ownerPuuid: "puuid-b" })._ownerPuuid, "Player 2");

// Game data and empty names stay as they are, and the input is not changed
assert.equal(outV5.info.participants[0].kills, 3);
assert.equal(outV5.metadata.matchId, "EUN1_1");
assert.equal(outLcu.participantIdentities[1].player.summonerName, "");
assert.equal(outLcu.participants[0].stats.kills, 7);
assert.equal(v5.info.participants[0].puuid, "puuid-a");

console.log("anonymize raw checks passed");

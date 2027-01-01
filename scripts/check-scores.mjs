// Self-check for the score in src/shared/opScore.ts:  npm run check:scores
import assert from "node:assert/strict";
import {
  completeArenaLobby,
  computeMatchScoreBreakdowns as computeActive,
  readRating,
  rescoreBreakdown,
} from "../src/shared/opScore.ts";

const player = (id, over = {}) => ({
  participantId: id,
  teamId: id <= 5 ? 100 : 200,
  championId: id,
  kills: 5,
  deaths: 4,
  assists: 8,
  doubleKills: 0,
  tripleKills: 0,
  quadraKills: 0,
  pentaKills: 0,
  totalDamageDealtToChampions: 20000 + id * 1500,
  totalDamageTaken: 18000 + id * 900,
  goldEarned: 11000 + id * 300,
  totalHeal: 2000,
  win: id <= 5,
  gameDuration: 1200,
  cs: 150,
  visionScore: 20,
  timeCcingOthers: 10,
  healOnTeammates: 500,
  shieldedOnTeammates: 200,
  damageToObjectives: 3000,
  ...over,
});
const lobby = (queueId, n = 10, over = () => ({})) =>
  Array.from({ length: n }, (_, i) => player(i + 1, { queueId, ...over(i + 1) }));

const classes = ["Assassin", "Marksman", "Mage", "Fighter", "Tank", "Support", undefined];
const classMap = Object.fromEntries(classes.map((c, i) => [i + 1, c]));
const weightSum = (b) => b.components.reduce((s, c) => s + c.weight, 0);
const stat = (b, key) => b.components.find((c) => c.key === key);

const arenaLobby = (teams, size) =>
  Array.from({ length: teams * size }, (_, i) => {
    const team = Math.floor(i / size) + 1;
    return player(i + 1, {
      queueId: 1750,
      teamId: 100,
      subteamId: team,
      placement: team,
      win: team <= teams / 2,
    });
  });
for (const [teams, size] of [
  [6, 3],
  [8, 2],
  [4, 2],
]) {
  const bs = computeActive(arenaLobby(teams, size), classMap);
  assert.equal(bs.size, teams * size);
  for (const b of bs.values()) {
    assert.ok(
      Math.abs(weightSum(b) - 107.5) < 1e-9,
      `arena ${teams}x${size} weights ${weightSum(b)}`,
    );
    assert.ok(Number.isInteger(b.score) && b.score >= 10 && b.score <= 100);
  }
  // One MVP among the winning teams and one ACE among the losing ones, lobby-wide
  const badges = [...bs.values()].map((b) => b.badge);
  assert.equal(badges.filter((b) => b === "MVP").length, 1, `${teams}x${size} MVP`);
  assert.equal(badges.filter((b) => b === "ACE").length, 1, `${teams}x${size} ACE`);
}
// Missing placement data leaves the lobby without ranks
const noPlacement = arenaLobby(6, 3).map((p) => ({ ...p, placement: null }));
assert.equal(completeArenaLobby(noPlacement), null);
for (const b of computeActive(noPlacement, classMap).values()) assert.equal(b.lobbyRank, undefined);

// The app grades the player's own game: winning adds nothing, the weights follow the play style.
for (const queueId of [2400, 450, 420, 480, 9999]) {
  const b = computeActive(
    lobby(queueId, 10, (id) => ({ ...(id === 1 && { pentaKills: 1 }) })),
    classMap,
  ).get(1);
  assert.deepEqual([b.version > 0, b.multikill.points], [true, 7]);
  assert.equal(readRating(JSON.stringify(b)).score, b.score);
}
const flipped = computeActive(
  lobby(2400, 10, (id) => ({ win: id > 5 })),
  classMap,
);
for (const [id, b] of computeActive(lobby(2400), classMap))
  assert.equal(flipped.get(id).score, b.score);
// Player 1 of each case; the rest of the lobby stays average.
const profiles = { 1: { class: "Mage", second: "Support", range: 500 } };
for (const [over, champion, expected] of [
  [{ totalDamageDealtToChampions: 60000 }, profiles[1], "Mage"],
  [{ totalDamageDealtToChampions: 60000, totalDamageTaken: 90000 }, profiles[1], "Battlemage"],
  [
    { totalDamageDealtToChampions: 60000, totalDamageTaken: 90000 },
    { class: "Fighter", range: 175 },
    "Bruiser",
  ],
  [
    { totalDamageDealtToChampions: 60000, totalDamageTaken: 90000 },
    { class: "Marksman", range: 550 },
    "Marksman",
  ],
  [{ totalDamageTaken: 90000 }, { class: "Fighter", range: 175 }, "Tank"],
  [{ healOnTeammates: 20000 }, profiles[1], "Support"],
  [{}, profiles[1], "Mage/Support"],
]) {
  const b = computeActive(
    lobby(2400, 10, (id) => (id === 1 ? { ...over, describeStyle: true } : {})),
    { 1: champion },
  ).get(1);
  assert.equal(b.cls, expected, JSON.stringify(over));
}
assert.equal(computeActive(lobby(2400), profiles).get(1).styleLabel, "");
for (const queue of [0, 30, 2000, 2010, 2020, 3140, 3270]) {
  assert.equal(computeActive(lobby(queue)).size, 0);
}
assert.equal(computeActive(lobby(2400, 10, (id) => (id === 1 ? { kills: NaN } : {}))).size, 0);
// Missing shield data drops the part and keeps the full weight; damage taken counts only up front.
const bare = computeActive(
  lobby(2400, 10, () => ({ healOnTeammates: null, shieldedOnTeammates: null })),
  profiles,
).get(1);
assert.equal(stat(bare, "heal"), undefined);
assert.equal(stat(bare, "taken"), undefined);
assert.ok(Math.abs(weightSum(bare) - 107.5) < 1e-9);
assert.ok(stat(computeActive(lobby(420), profiles).get(1), "cs"), "Rift counts farm");
// Vision and farm are graded against the own team, so an enemy outlier changes nothing
const farmOutlier = lobby(420, 10, (id) => (id === 6 ? { cs: 900, visionScore: 300 } : {}));
assert.equal(
  computeActive(farmOutlier, profiles).get(1).raw,
  computeActive(lobby(420), profiles).get(1).raw,
);
assert.equal(stat(bare, "cs"), undefined);
// Crowd control weighs by what the champion can do: Master Yi (11) has none, Nautilus (111) a lot.
const ccOf = (championId, seconds) =>
  stat(
    computeActive(
      lobby(2400, 10, (id) => (id === 1 ? { championId, timeCcingOthers: seconds } : {})),
      { [championId]: { class: "Tank" } },
    ).get(1),
    "cc",
  );
assert.equal(ccOf(11, 60), undefined);
assert.equal(ccOf(111, 0).points, 0);
assert.ok(ccOf(111, 60).weight > ccOf(8, 60).weight);
// Custom games and lobbies without a kill are not scored.
assert.equal(computeActive(lobby(0), profiles).size, 0);
assert.equal(
  computeActive(
    lobby(2400, 10, () => ({ kills: 0 })),
    profiles,
  ).size,
  0,
);
// Arena kill participation counts the subteam only.
const activeArena = computeActive(
  arenaLobby(6, 3).map((p) => ({ ...p, teamId: 100 })),
  {},
);
assert.equal(stat(activeArena.get(1), "kp").value, 13 / 15);

// An idle player is capped at 10 and comes last
const idle = computeActive(
  lobby(2400, 10, (id) => (id === 10 ? { totalDamageDealtToChampions: 0, goldEarned: 0 } : {})),
  classMap,
).get(10);
assert.deepEqual([idle.score, idle.badge, idle.lobbyRank.place], [10, null, 10]);
// A part is ranked against every player, also those whose profile gives it no weight
const ranked = computeActive(
  lobby(2400, 10, (id) => (id === 1 ? { totalDamageTaken: 90000 } : {})),
  { 1: { class: "Fighter", range: 175 } },
);
assert.equal(stat(ranked.get(1), "taken").rank, 1);
// A champion with no crowd control (Master Yi) does not take the place away from the others
const withYi = computeActive(
  lobby(2400, 10, (id) => ({ championId: id === 1 ? 11 : 111, timeCcingOthers: id * 10 })),
  {},
);
assert.equal(stat(withYi.get(10), "cc").rank, 1);
// Stored breakdowns are read back; damaged ones are refused
const [first] = ranked.values();
assert.deepEqual(readRating(JSON.stringify(first)), JSON.parse(JSON.stringify(first)));
for (const damaged of [
  { components: [{ key: "dmg" }] },
  { carry: { lead: 2 } },
  { flags: [] },
  { version: 1 },
]) {
  assert.equal(readRating(JSON.stringify({ ...first, ...damaged })), null);
}
// The calculator: no edits gives the stored score back; a better value never lowers it
{
  const mine = computeActive(lobby(450), classMap).get(3);
  const same = rescoreBreakdown(mine, {});
  assert.equal(same.score, mine.score);
  assert.ok(Math.abs(same.raw - mine.raw) < 1e-9);
  const more = rescoreBreakdown(mine, { values: { kda: stat(mine, "kda").value * 2 } });
  assert.ok(more.raw >= mine.raw);
  const penta = rescoreBreakdown(mine, {
    multikills: { double: 3, triple: 1, quadra: 0, penta: 1 },
  });
  assert.ok(Math.abs(penta.multikill - 7) < 1e-9);
  assert.equal(rescoreBreakdown(mine, { lead: 1.1 }).carry, 0);
  assert.ok(Math.abs(rescoreBreakdown(mine, { lead: 1.7 }).carry - 7) < 1e-9);
}
console.log("score checks passed");

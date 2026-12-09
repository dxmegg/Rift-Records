// Self-check for the score systems in src/shared/opScore.ts:  npm run check:scores
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { championTraits } from "../src/shared/champion-traits.ts";
import { applyMatchTags, riftGoldTrends } from "../src/shared/rating-tags.ts";
import {
  arenaVictory,
  completeArenaLobby,
  computeTransitionalBreakdowns as computeMatchScoreBreakdowns,
  computeMatchScoreBreakdowns as computeRating,
  CONTRIBUTION_CANDIDATE,
  measuredAllyProtection,
  readRating,
  scoreSystemFor,
  scoreConfigHash,
  SCORE_TUNING,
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

assert.deepEqual([2400, 2450, 450, 420, 480, 1750, null].map(scoreSystemFor), [
  "aram",
  "aram",
  "aram",
  "sr",
  "sr",
  "arena",
  "generic",
]);

// Every weight row sums to the same constant. Identity anchors make the points equal the weights.
const arenaAnchors = SCORE_TUNING.arena.anchors.default;
const identity = [
  [0, 0],
  [1, 1],
  [2, 2],
];
SCORE_TUNING.aram.anchors = SCORE_TUNING.sr.anchors = identity;
SCORE_TUNING.arena.anchors.default = identity;
const classes = ["Assassin", "Marksman", "Mage", "Fighter", "Tank", "Support", undefined];
const classMap = Object.fromEntries(classes.map((c, i) => [i + 1, c]));
const weightSum = (b) => b.components.reduce((s, c) => s + c.weight, 0);
// Clean roles make the Rift system grade by role; each role's row (with class tweaks) must also sum
const roles = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
const rift = lobby(420, 10, (id) => ({ teamPosition: roles[(id - 1) % 5] }));
for (const b of computeMatchScoreBreakdowns(rift, classMap, false).values()) {
  assert.ok(b.cls, "role weights used when roles are clean");
  assert.ok(Math.abs(weightSum(b) - 98) < 1e-9, `role row sums to ${weightSum(b)}`);
}
// Stored games carry no ally heal/shield data (all zeros): healing falls back to total healing, and
// a class with a 0 healing weight has no healing row at all
const noAlly = lobby(450, 10, (id) => ({
  healOnTeammates: 0,
  shieldedOnTeammates: 0,
  totalHeal: id === 6 ? 9000 : 1000,
}));
const stat = (b, key) => b.components.find((c) => c.key === key);
const noAllyScores = computeMatchScoreBreakdowns(noAlly, classMap, false);
assert.equal(
  stat(noAllyScores.get(6), "heal").value,
  9000,
  "legacy support falls back to self-healing",
);

// Two junglers in a team: roles are distrusted and the blend is used
const messy = lobby(420, 10, (id) => ({
  teamPosition: id % 5 === 1 ? "JUNGLE" : roles[(id - 1) % 5],
}));
for (const b of computeMatchScoreBreakdowns(messy, classMap, false).values())
  assert.equal(b.cls, null);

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
  [4, 4],
]) {
  const bs = computeMatchScoreBreakdowns(arenaLobby(teams, size), classMap);
  assert.equal(bs.size, teams * size);
  for (const b of bs.values()) {
    assert.equal(b.system, "arena");
    assert.ok(Math.abs(weightSum(b) - 90) < 1e-9, `arena ${teams}x${size} weights ${weightSum(b)}`);
    assert.ok(Number.isInteger(b.score) && b.score >= 0 && b.score <= 100);
  }
  // One MVP among the winning teams and one ACE among the losing ones, lobby-wide
  const badges = [...bs.values()].map((b) => b.badge);
  assert.equal(badges.filter((b) => b === "MVP").length, 1, `${teams}x${size} MVP`);
  assert.equal(badges.filter((b) => b === "ACE").length, 1, `${teams}x${size} ACE`);
}
// A lobby with no placement data falls back to the generic formula
const noPlacement = arenaLobby(6, 3).map((p) => ({ ...p, placement: null }));
for (const b of computeMatchScoreBreakdowns(noPlacement, classMap).values()) {
  assert.equal(b.system, "generic");
}

const generic = computeRating(
  lobby(900, 10, (id) => {
    if (id === 1)
      return {
        kills: 20,
        assists: 30,
        pentaKills: 1,
        totalDamageDealtToChampions: 100000,
        totalDamageTaken: 100000,
        totalHeal: 20000,
        goldEarned: 20000,
      };
    if (id === 10)
      return {
        kills: 0,
        assists: 0,
        totalDamageDealtToChampions: 0,
        totalDamageTaken: 0,
        totalHeal: 0,
        goldEarned: 0,
      };
    return {};
  }),
  classMap,
);
assert.deepEqual([generic.get(1).score, generic.get(1).badge], [100, "MVP"]);
assert.deepEqual(
  [generic.get(10).score, generic.get(10).badge, generic.get(10).flags.afk],
  [0, null, true],
);
for (const b of generic.values()) {
  assert.equal(b.system, "generic");
  assert.ok(Math.abs(weightSum(b) - 90) < 1e-9);
  const points = b.components.reduce((sum, c) => sum + c.points, 0);
  assert.ok(
    Math.abs(b.raw - points - b.win - (b.carry?.points ?? 0) - (b.multikill?.points ?? 0)) < 1e-9,
  );
  assert.equal(readRating(JSON.stringify(b)).score, b.score);
}

// Placement counts: identical stats, better finish scores higher
SCORE_TUNING.arena.anchors.default = arenaAnchors;
const sameStats = arenaLobby(6, 3).map((p) => ({
  ...p,
  totalDamageDealtToChampions: 30000,
  totalDamageTaken: 20000,
  goldEarned: 12000,
  win: false,
}));
const bs = computeMatchScoreBreakdowns(sameStats, {});
assert.ok(
  bs.get(1).raw > bs.get(7).raw && bs.get(7).raw > bs.get(16).raw,
  "placement orders scores",
);

const arenaPillar = (breakdown, id) => breakdown.pillars.find((p) => p.id === id);
const arenaFormatCombat = [];
for (const [teams, size, queueId] of [
  [4, 2, 1700],
  [6, 3, 1750],
  [8, 2, 1740],
]) {
  const players = arenaLobby(teams, size).map((p) => ({
    ...p,
    queueId,
    championId: 22,
    totalDamageDealtToChampions: 40000,
    win: p.placement > teams / 2,
  }));
  const shape = completeArenaLobby(players);
  assert.deepEqual(shape, { teams, size });
  assert.equal(arenaVictory(shape, teams / 2), true);
  assert.equal(arenaVictory(shape, teams / 2 + 1), false);
  const rating = computeRating(players);
  assert.ok(Math.abs(rating.get(1).raw - rating.get(players.length).raw - 20) < 1e-9);
  assert.equal(rating.get(1).badge, "MVP");
  assert.equal(rating.get((teams / 2) * size + 1).badge, "ACE");
  assert.equal(rating.get(1).lobbyRank.size, players.length);
  assert.equal(readRating(JSON.stringify(rating.get(1))).variant, "pillars");
  arenaFormatCombat.push(arenaPillar(rating.get(1), "combat").score);
}
const [fourDuosCombat, sixTriosCombat, eightDuosCombat] = arenaFormatCombat;
assert.equal(fourDuosCombat, eightDuosCombat);
assert.ok(
  sixTriosCombat > fourDuosCombat,
  "only complete 6x3 lobbies use the calibrated Arena curve",
);
const arenaPlayers = arenaLobby(8, 2).map((p) => ({
  ...p,
  championId: p.participantId === 9 ? 54 : 22,
  totalDamageDealtToChampions: 40000,
  ...(p.participantId === 9 && {
    kills: 12,
    assists: 6,
    deaths: 3,
    totalDamageDealtToChampions: 210000,
    totalDamageTaken: 210000,
    damageSelfMitigated: 260000,
  }),
}));
const arenaRating = computeRating(arenaPlayers);
const tank = arenaRating.get(9);
assert.ok(tank.raw > arenaRating.get(1).raw, "strong 5th-place player outranks an average winner");
assert.equal(tank.badge, "ACE");
assert.ok(arenaPillar(tank, "combat").score >= 90);
assert.ok(arenaPillar(tank, "survival").score >= 90);
assert.equal(arenaPillar(tank, "consistency").estimated, true);
const withoutOutlier = computeRating(
  arenaPlayers.map((p) =>
    p.participantId === 9
      ? {
          ...p,
          totalDamageDealtToChampions: 40000,
          totalDamageTaken: 20000,
          damageSelfMitigated: 0,
        }
      : p,
  ),
);
assert.equal(arenaRating.get(1).raw, withoutOutlier.get(1).raw);
assert.deepEqual(
  computeRating(arenaPlayers.map((p) => ({ ...p, goldEarned: 200000, goldSpent: 0 }))),
  arenaRating,
);
const fightless = computeRating(
  arenaPlayers.map((p) => (p.subteamId === 1 ? { ...p, kills: 0, assists: 0 } : p)),
);
assert.equal(arenaPillar(fightless.get(1), "consistency").score, null);
const conflictingPlacement = arenaPlayers.map((p) =>
  p.participantId === 1 ? { ...p, placement: 2 } : p,
);
for (const players of [arenaPlayers.slice(1), noPlacement, conflictingPlacement]) {
  for (const breakdown of computeRating(players).values()) {
    assert.equal(breakdown.badge, null);
    assert.equal(breakdown.lobbyRank, undefined);
    assert.equal(arenaPillar(breakdown, "objectives").score, null);
    assert.ok(Number.isInteger(breakdown.score));
  }
}
const idleArenaPlayer = {
  kills: 0,
  deaths: 0,
  assists: 0,
  secondsDead: 0,
  totalDamageDealtToChampions: 0,
  totalDamageTaken: 0,
  totalHeal: 0,
  allyProtection: 0,
  timeCcingOthers: 0,
};
for (const [secondsDead, dealt, expected] of [
  [0, 0, true],
  [null, 0, false],
  [0, 1, false],
]) {
  const match = arenaLobby(6, 3).map((p) =>
    p.participantId === 1
      ? { ...p, ...idleArenaPlayer, secondsDead, totalDamageDealtToChampions: dealt }
      : p,
  );
  const rating = computeRating(match).get(1);
  assert.equal(rating.flags.afk, expected);
  if (expected)
    assert.deepEqual([rating.score, rating.badge, rating.lobbyRank.place], [10, null, 18]);
}
for (const queue of [420, 450, 480, 2400, 9999]) {
  const partial = lobby(queue, 9);
  for (const rating of computeRating(partial).values()) {
    assert.equal(rating.badge, null);
    assert.equal(rating.lobbyRank, undefined);
  }
}
const arenaBuild = (items, augments) =>
  computeRating(
    arenaPlayers.map((p) => (p.participantId === 1 ? { ...p, items, augments } : p)),
  ).get(1);
const arenaBaseSubclass = arenaBuild([], []).subclass;
for (const augments of [[41], [41, 41]]) {
  assert.equal(arenaBuild([], augments).subclass, arenaBaseSubclass, `Arena augments: ${augments}`);
}
assert.equal(arenaBuild([3083], [41, 313]).subclass, "Vanguard");

assert.match(scoreConfigHash(), /^[0-9a-f]{8}$/);

const contributionPlayers = lobby(2400, 10, (id) => ({
  turretTakedowns: id % 4,
  allyProtection: id === 4 ? 4000 : id === 5 ? 1000 : 0,
  ...(id === 1 && { totalDamageDealtToChampions: 100000 }),
  ...(id === 4 && { timeCcingOthers: 50 }),
  ...(id === 5 && { deaths: 15, totalDamageTaken: 100000, kills: 0, assists: 3 }),
  ...(id === 6 && { kills: 0, deaths: 2, assists: 25, allyProtection: 10000 }),
  ...(id === 10 && { goldEarned: 1000, totalDamageDealtToChampions: 0, kills: 0, assists: 0 }),
}));
const contribution = computeMatchScoreBreakdowns(contributionPlayers, classMap);
const component = (id, key) => stat(contribution.get(id), key);
for (const b of contribution.values()) {
  const bonuses =
    b.win +
    (b.multikill?.points ?? 0) +
    (b.carry?.points ?? 0) +
    b.extras.reduce((sum, e) => sum + e.points, 0);
  assert.ok(Math.abs(weightSum(b) - 90) < 1e-9);
  assert.ok(bonuses <= 10);
  const impact = b.impact.reduce((sum, e) => sum + e.points, 0);
  assert.ok(
    Math.abs(b.components.reduce((sum, c) => sum + c.points, bonuses + impact) - b.raw) < 1e-9,
  );
}
assert.equal(component(1, "heal").weight, 0, "assassin has no healing weight");
assert.ok(component(4, "heal").points > 0, "fighter utility earns points");
assert.ok(component(5, "taken").ratio < 0.5, "repeated deaths trim frontline credit");
assert.equal(component(6, "kp").ratio, 1, "0/2/25 support gets participation credit");
assert.equal(contribution.get(6).badge, "ACE");
const storedRating = contribution.get(1);
assert.deepEqual(
  readRating(JSON.stringify(storedRating)),
  JSON.parse(JSON.stringify(storedRating)),
);
for (const damaged of [
  { components: [{ key: "dmg" }] },
  { extras: [null] },
  { carry: { lead: 2 } },
]) {
  assert.equal(readRating(JSON.stringify({ ...storedRating, ...damaged })), null);
}
const { score, badge, lobbyRank } = contribution.get(10);
assert.deepEqual([score, badge, lobbyRank?.place], [10, null, 10], "AFK comes last at 10");
assert.equal(component(1, "dmg").reference, component(9, "dmg").value, "uses the runner-up");
assert.equal(component(4, "tower").points, 0, "observed zero earns zero");

const styleClasses = { 1: "Support", 2: "Tank", 3: "Fighter", 4: "Mage" };
const stylePlayers = lobby(2400, 10, (id) => ({
  allyProtection: 0,
  totalDamageDealtToChampions: 40000,
  totalDamageTaken: 30000,
  damageSelfMitigated: 30000,
  timeCcingOthers: 50,
  ...[
    {
      championId: 1,
      items: [223031, 6676],
      physicalDamageToChampions: 35000,
      trueDamageToChampions: 5000,
      timeCcingOthers: 2,
    },
    { championId: 1, items: [6617, 6616], allyProtection: 12000 },
    {
      championId: 2,
      items: [6655, 4645],
      magicDamageToChampions: 38000,
      totalDamageTaken: 15000,
      damageSelfMitigated: 0,
    },
    {
      championId: 2,
      items: [3084, 3075],
      totalDamageTaken: 45000,
      damageSelfMitigated: 70000,
      timeCcingOthers: 2,
    },
    { championId: 3, items: [223190, 3109], allyProtection: 16000 },
    {
      championId: 3,
      items: [6698, 6699],
      kills: 12,
      totalDamageTaken: 15000,
      damageSelfMitigated: 8000,
    },
    { championId: 1, magicDamageToChampions: 38000 },
    { championId: 3, timeCcingOthers: 0 },
    { championId: 1, allyProtection: null, trueDamageToChampions: 40000 },
    { championId: 4, timeCcingOthers: 0 },
  ][id - 1],
}));
const styles = computeMatchScoreBreakdowns(stylePlayers, styleClasses);
assert.deepEqual(
  [...styles.values()].map((b) => b.cls),
  [
    "Marksman",
    "Support",
    "Mage",
    "Tank",
    "Support",
    "Assassin",
    "Mage",
    "Fighter",
    "Support",
    "Mage",
  ],
);
assert.equal(styles.get(1).styleLabel, "Marksman weights · playstyle override");
assert.equal(styles.get(2).styleLabel, undefined);
const damageSupport = {
  gameDuration: 960,
  totalDamageDealtToChampions: 36000,
  physicalDamageToChampions: 34000,
  trueDamageToChampions: 2000,
  allyProtection: 6000,
};
const supportBuilds = [
  { ...damageSupport, items: [6676, 3042, 3031] },
  { ...damageSupport, items: [6617, 6616, 3031] },
];
const supportStyles = computeMatchScoreBreakdowns(
  lobby(2400, 10, (id) => supportBuilds[id - 1] ?? {}),
  { 1: "Support", 2: "Support" },
);
assert.equal(supportStyles.get(1).cls, "Marksman");
assert.equal(supportStyles.get(2).cls, "Support");
const measuredStyles = computeMatchScoreBreakdowns(
  stylePlayers.map((p) => ({ ...p, allyProtection: p.allyProtection ?? 0 })),
  styleClasses,
);
const fullControl = computeMatchScoreBreakdowns(
  stylePlayers.map((p, index) => ({ ...p, timeCcingOthers: index < 4 ? 50 : p.timeCcingOthers })),
  styleClasses,
);
assert.ok(stat(styles.get(1), "cc").weight < 0.3 * stat(fullControl.get(1), "cc").weight);
assert.equal(stat(styles.get(4), "cc").weight, stat(fullControl.get(4), "cc").weight);
assert.equal(stat(measuredStyles.get(8), "cc").weight, 0);
assert.equal(stat(measuredStyles.get(8), "heal").weight, 0);
assert.ok([...measuredStyles.values()].every((b) => Math.abs(weightSum(b) - 90) < 1e-9));
const classic = computeMatchScoreBreakdowns(
  stylePlayers.map((p) => ({ ...p, queueId: 2450 })),
  styleClasses,
  CONTRIBUTION_CANDIDATE,
);
assert.equal(classic.get(1).cls, styles.get(1).cls);
assert.equal(stat(classic.get(1), "cc").weight, stat(styles.get(1), "cc").weight);
for (const queueId of [450, 2450, 2400]) {
  const partial = stylePlayers.slice(0, 9).map((p) => ({ ...p, queueId }));
  const playerScore = computeMatchScoreBreakdowns(partial, styleClasses).get(1);
  assert.equal(playerScore.cls, "Marksman");
  assert.equal(playerScore.lobbyRank, undefined);
  assert.ok(Math.abs(weightSum(playerScore) - 90) < 1e-9);
}

const missing = computeMatchScoreBreakdowns(
  contributionPlayers.map((p) =>
    p.participantId === 5 ? { ...p, turretTakedowns: null, allyProtection: null } : p,
  ),
  classMap,
);
assert.ok([...missing.values()].every((b) => Math.abs(weightSum(b) - 90) < 1e-9));
assert.ok(!stat(missing.get(5), "tower"));
assert.ok(stat(missing.get(4), "tower"));
assert.deepEqual(
  [null, 0].map((time) => measuredAllyProtection(time, 0, 0)),
  [null, 0],
);
assert.equal(
  computeMatchScoreBreakdowns(contributionPlayers.slice(0, 9)).get(1).lobbyRank,
  undefined,
);
const tie = computeMatchScoreBreakdowns(
  lobby(2400, 10, () => ({
    championId: 1,
    totalDamageDealtToChampions: 20000,
    totalDamageTaken: 18000,
    goldEarned: 11000,
  })).reverse(),
);
assert.deepEqual([tie.get(1).badge, tie.get(1).lobbyRank?.place], ["MVP", 1]);
const supportRole = computeMatchScoreBreakdowns(rift, classMap, CONTRIBUTION_CANDIDATE).get(5);
assert.ok(!stat(supportRole, "cs") && supportRole.transfers.some((m) => m.key === "cs"));

const roleLobby = rift.map((p) => ({
  ...p,
  allyProtection: 0,
  turretTakedowns: 1,
  ...(p.participantId === 1 && { cs: 190, goldEarned: 20000 }),
  ...(p.participantId === 6 && { cs: 150, goldEarned: 12000 }),
}));
const roleScores = computeMatchScoreBreakdowns(roleLobby, classMap);
assert.ok([...roleScores.values()].every((b) => Math.abs(weightSum(b) - 90) < 1e-9));
assert.equal(stat(roleScores.get(1), "laneLead").ratio, 1);
assert.equal(stat(roleScores.get(6), "laneLead").ratio, 0);
assert.equal(stat(roleScores.get(2), "obj").weight, 16);
assert.equal(stat(roleScores.get(5), "kda").weight, 15);
assert.equal(stat(roleScores.get(5), "kp").weight, 23);
assert.equal(stat(roleScores.get(5), "heal").weight, 0);
assert.ok(stat(roleScores.get(5), "vision").weight > 18);
const withVision = (visionScore) =>
  roleLobby.map((p) =>
    p.participantId === 5 ? { ...p, visionScore, wardsPlaced: 25, wardsKilled: 10 } : p,
  );
const missingVision = computeMatchScoreBreakdowns(withVision(null), classMap).get(5);
const zeroVision = computeMatchScoreBreakdowns(withVision(0), classMap).get(5);
assert.ok(!missingVision.transfers.some((m) => m.key === "vision"));
assert.deepEqual(missingVision, zeroVision);
assert.deepEqual(
  computeRating(withVision(null), classMap).get(5),
  computeRating(withVision(0), classMap).get(5),
);
const noVisionData = withVision(null).map((p) => ({
  ...p,
  visionScore: null,
  wardsPlaced: null,
  wardsKilled: null,
}));
const unmeasured = computeMatchScoreBreakdowns(noVisionData, classMap).get(5);
assert.ok(unmeasured.transfers.some((m) => m.key === "vision" && m.reason === "measurement"));

const clutchLobby = lobby(450, 10, (id) => ({
  goldEarned: id === 2 ? 20000 : 10000,
  totalDamageDealtToChampions: id === 1 ? 60000 : 10000,
  ...(id === 1 && { soloKills: 5, outnumberedKills: 5, saveAllyFromDeath: 5, pentaKills: 1 }),
  ...(id === 2 && { secondsDead: 384, largeShutdownsConceded: 2 }),
  ...(id === 3 && { secondsDead: 300, largeShutdownsConceded: 1 }),
}));
const clutch = computeMatchScoreBreakdowns(clutchLobby, { 1: "Mage", 2: "Fighter" });
assert.deepEqual(
  clutch.get(1).extras.map((e) => e.points),
  [1.5, 1.6, 1.7999999999999998],
);
assert.equal(clutch.get(1).impact.find((e) => e.label === "Gold ROI")?.points, 2.5);
assert.ok(clutch.get(1).win + clutch.get(1).multikill.points + 1.5 + 1.6 + 1.8 <= 10 + 1e-9);
assert.equal(clutch.get(2).impact.find((e) => e.label === "Gold ROI")?.points, -2);
assert.ok(Math.abs(clutch.get(2).impact.reduce((sum, e) => sum + e.points, 0) + 4.5) < 1e-9);
assert.ok(Math.abs(clutch.get(3).impact[0].points + 1.75) < 1e-9);
assert.equal(clutch.get(4).impact.length, 0);
const roleRatingLobby = (queueId) =>
  lobby(queueId, 10, (id) => ({
    teamPosition: roles[(id - 1) % 5],
    gameDuration: 1200,
  }));
for (const queueId of [2400, 2450, 400, 420, 440, 450, 480]) {
  const scores = computeRating(roleRatingLobby(queueId), classMap);
  for (const b of scores.values()) {
    assert.equal(b.variant, "pillars");
    assert.equal(b.pillars.length, 5);
    assert.ok(Number.isInteger(b.score) && b.score >= 0 && b.score <= 100);
    assert.ok(b.bonusesTotal <= 10 && Math.abs(b.impactTotal) <= 4);
  }
}
assert.equal(computeRating(roleRatingLobby(3270), classMap).get(1).variant, "transitional");
const swiftplay = lobby(480, 10, (id) => ({
  teamPosition: roles[(id - 1) % 5],
  tempo: { score: 67, source: "timeline", checkpoints: 3 },
}));
const swiftplayRating = computeRating(swiftplay, classMap).get(1);
assert.ok(swiftplayRating.roleLabel.startsWith("Top |"));
assert.equal(swiftplayRating.pillars.find((p) => p.id === "consistency").score, 67);
assert.notDeepEqual(
  swiftplayRating.pillars,
  computeRating(
    swiftplay.map((p) => ({ ...p, queueId: 420 })),
    classMap,
  ).get(1).pillars,
);

const aram = lobby(450, 10, (id) => ({
  championId: id === 1 ? 36 : id,
  items: id === 1 ? [3083] : [],
  damageDealtToTurrets: 500,
  turretTakedowns: 1,
  tempo: { score: 62, source: "timeline", checkpoints: 2, roam: true, laneLead: true },
}));
const aramRating = computeRating(aram, classMap).get(1);
assert.deepEqual(
  computeRating(
    aram.map((p) => ({ ...p, augments: [41, 1041] })),
    classMap,
  ).get(1),
  aramRating,
);
assert.equal(aramRating.pillars.find((p) => p.id === "consistency").score, 62);
const aramControl = aramRating.pillars.find((p) => p.id === "support").score;
assert.ok(aramControl > 0 && aramControl < 100);
assert.deepEqual(aramRating.tags, []);
const higherTowerDamage = computeRating(
  aram.map((p) => (p.participantId === 1 ? { ...p, damageDealtToTurrets: 2500 } : p)),
  classMap,
).get(1);
assert.ok(
  higherTowerDamage.pillars.find((p) => p.id === "objectives").score >
    aramRating.pillars.find((p) => p.id === "objectives").score,
);

for (const id of [268, 31, 9, 41, 150, 104, 74, 10, 85, 76, 133, 27, 17, 26]) {
  assert.ok(championTraits(id).specialist && championTraits(id).focus);
}
assert.equal(championTraits(16).lightControl, true);
assert.equal(championTraits(412).tankyCatcher, true);
assert.equal(championTraits(555).tankyCatcher, false);
assert.equal(championTraits(9999, "Mage").subclass, "Burst Mage");
const gradeOne = (over) =>
  computeRating(
    lobby(420, 10, (id) => ({
      teamPosition: roles[(id - 1) % 5],
      ...(id === 1 ? over : {}),
    })),
    { 99: "Mage", 555: "Support", 51: "Marksman" },
  ).get(1);
const apc = gradeOne({ championId: 99, teamPosition: "BOTTOM" });
assert.equal(apc.subclass, "APC");
const fallback = apc.pillars.find((p) => p.id === "consistency");
assert.ok(Number.isInteger(fallback.score) && fallback.score >= 0 && fallback.score <= 100);
assert.ok(fallback.weight > 0 && fallback.estimated);
assert.equal(fallback.note, "Estimated from end-of-game stats (no timeline data)");
assert.equal(readRating(JSON.stringify(apc)).flags.consistencyFallback, true);
const highTempo = gradeOne({ deaths: 0, secondsDead: 0, kills: 20, assists: 20 });
const lowTempo = gradeOne({ deaths: 20, secondsDead: 1200, kills: 0, assists: 0 });
const consistency = (b) => b.pillars.find((p) => p.id === "consistency").score;
assert.deepEqual([consistency(lowTempo), consistency(highTempo)], [0, 100]);
const support = gradeOne({
  championId: 555,
  teamPosition: "UTILITY",
  items: [3142, 3814],
  goldSpent: 6000,
  visionScore: 50,
});
assert.ok(support.roleLabel.includes("Support") && support.subclass === "AD Assassin");
assert.ok(support.pillars.find((p) => p.id === "support").weight > 0);
const checkpoints = gradeOne({
  championId: 51,
  teamPosition: "TOP",
  tempo: { score: 68, source: "timeline", checkpoints: 4, laneLead: true },
  tagEvidence: { roams: 2, epicTotal: 0, epics: 0 },
  cs: 220,
  turretTakedowns: 4,
  damageDealtToTurrets: 4000,
  kills: 2,
  assists: 1,
});
assert.ok(checkpoints.tags.some((tag) => tag.id === "roamer"));
assert.ok(checkpoints.tags.some((tag) => tag.id === "lane-owner"));
assert.ok(checkpoints.tags.some((tag) => tag.id === "splitpusher"));
assert.equal(consistency(checkpoints), 68);
assert.equal(checkpoints.flags.consistencyFallback, false);
for (const [queue, role, damage, allyDamage, emptyAlly, tag, weighted] of [
  [420, "TOP", 1000, 750, false, false, true], // Old weight uses the 25% threshold.
  [420, "TOP", 2500, 1400, false, true, true],
  [420, "TOP", 2499, 1400, false, false, true],
  [420, "TOP", 4000, 4000, false, true, true],
  [480, null, 7999, 3000, false, false, true],
  [480, null, 8000, 5000, false, false, true],
  [480, null, 8000, 5000, true, true, true],
  [480, "JUNGLE", 8000, 3000, false, false, false],
]) {
  const players = lobby(queue, 10, (id) => ({
    damageDealtToTurrets: id === 1 ? damage : id === 2 && emptyAlly ? 0 : allyDamage,
    ...(id === 1 && { teamPosition: role, cs: 220, turretTakedowns: 0, kills: 2, assists: 1 }),
  }));
  const rating = computeRating(players, classMap).get(1);
  assert.equal(
    rating.tags.some((t) => t.id === "splitpusher"),
    tag,
  );
  assert.equal(rating.pillars.find((p) => p.id === "objectives").weight, weighted ? 2.5 : 1.5);
}

const tagIds = (b) => b.tags.map((t) => t.id);
for (const [roams, expected] of [
  [1, []],
  [2, ["roamer"]],
  [3, ["roamer"]],
  [4, ["second-jungler"]],
]) {
  const b = gradeOne({ tagEvidence: { roams, epicTotal: 0, epics: 0 } });
  assert.deepEqual(
    tagIds(b).filter((id) => id === "roamer" || id === "second-jungler"),
    expected,
  );
}

for (const [roams, expected, description] of [
  [4, "roamer", /^Two to four/],
  [5, "second-jungler", /^At least five/],
]) {
  const b = computeRating(
    lobby(480, 10, (id) =>
      id === 1
        ? {
            teamPosition: "TOP",
            tagEvidence: { roams, epicTotal: 0, epics: 0 },
          }
        : {},
    ),
    classMap,
  ).get(1);
  const tags = b.tags.filter((t) => t.id === "roamer" || t.id === "second-jungler");
  assert.deepEqual(
    tags.map((t) => t.id),
    [expected],
  );
  assert.match(tags[0].description, description);
}
for (const [queueId, goldEarned, hasWellFed, hasGlassCannon] of [
  [450, 15000, false, false],
  [450, 15200, true, false],
  [2400, 15000, true, true],
]) {
  const b = computeRating(
    lobby(queueId, 10, (id) => ({
      goldEarned: id === 1 ? goldEarned : 10000,
      totalDamageDealtToChampions: id === 1 ? 31000 : 20000,
      damageSelfMitigated: 3000,
    })),
    classMap,
  ).get(1);
  assert.equal(tagIds(b).includes("well-fed"), hasWellFed);
  assert.equal(tagIds(b).includes("glass-cannon"), hasGlassCannon);
  if (queueId === 450 && hasWellFed)
    assert.match(b.tags.find((t) => t.id === "well-fed").description, /27\.5%/);
}
for (const [queueId, deaths, expected] of [
  [2400, 6, "painless"],
  [2400, 7, "heavy-duty"],
  [450, 6, "target-dummy"],
]) {
  const b = computeRating(
    lobby(queueId, 10, (id) =>
      id === 1
        ? {
            deaths,
            secondsDead: 180,
            totalDamageTaken: 50000,
          }
        : {},
    ),
    classMap,
  ).get(1);
  assert.deepEqual(
    b.tags.filter((t) => t.category === "tank").map((t) => t.id),
    [expected],
  );
}

const goldAt = (minute, blueGold, redGold = 25000) => ({
  timestampMs: minute * 60000,
  blueGold,
  redGold,
});
const comeback = riftGoldTrends([goldAt(10, 22000), goldAt(11, 22000)], "rift");
assert.equal(comeback.get(100).behind, true);
assert.equal(comeback.get(200).ahead, true);
assert.equal(riftGoldTrends([goldAt(10, 22000), goldAt(12, 22000)], "rift").get(100).behind, false);
assert.equal(riftGoldTrends([goldAt(10, 23500), goldAt(11, 23500)], "rift").get(100).behind, false);
const lateGold = [goldAt(10, 25000), goldAt(15, 29000), goldAt(16, 29000)];
assert.equal(riftGoldTrends(lateGold, "rift").get(100).scaling, false);
const scaling = riftGoldTrends(lateGold, "swiftplay").get(100);
assert.equal(scaling.scaling, true);
assert.ok(
  tagIds(gradeOne({ tagEvidence: { roams: 0, epics: 0, epicTotal: 0, gold: scaling } })).includes(
    "chill-we-scale",
  ),
);
const comebackRating = gradeOne({
  objectivesStolen: 1,
  tagEvidence: { roams: 0, epics: 4, epicTotal: 6, gold: { ...comeback.get(100), scaling: true } },
});
assert.deepEqual(tagIds(readRating(JSON.stringify(comebackRating))), [
  "mine",
  "ggez",
  "dragon-slayer",
]);
const thrownRating = gradeOne({
  win: false,
  tagEvidence: { roams: 0, epics: 4, epicTotal: 7, gold: comeback.get(200) },
});
assert.deepEqual(tagIds(thrownRating), ["thrown"]);

const tankIds = ["painless", "heavy-duty", "target-dummy"];
for (const [deaths, secondsDead, expected] of [
  [3, 144, ["painless"]],
  [5, 240, ["heavy-duty"]],
  [8, 360, ["target-dummy"]],
  [9, 360, []],
  [0, null, []],
]) {
  assert.deepEqual(
    tagIds(gradeOne({ deaths, secondsDead, totalDamageTaken: 50000 })).filter((id) =>
      tankIds.includes(id),
    ),
    expected,
  );
}
const glass = gradeOne({
  totalDamageDealtToChampions: 80000,
  damageSelfMitigated: 3000,
  goldEarned: 26000,
  deaths: 2,
  secondsDead: 120,
});
assert.ok(["glass-cannon", "discipline", "well-fed"].every((id) => tagIds(glass).includes(id)));
assert.ok(
  !tagIds(gradeOne({ totalDamageDealtToChampions: 80000, damageSelfMitigated: null })).includes(
    "glass-cannon",
  ),
);

const comparisonLobby = lobby(420, 10, (id) => ({ teamPosition: roles[(id - 1) % 5] }));
const comparison = computeRating(comparisonLobby, classMap);
const neutral = new Map(comparisonLobby.map((p) => [p.participantId, p.teamId === 100 ? 68 : 40]));
neutral.set(1, 84);
neutral.set(6, 82);
applyMatchTags(comparisonLobby, comparison, "rift", neutral);
assert.ok(tagIds(comparison.get(1)).includes("carry"));
assert.deepEqual(tagIds(comparison.get(6)), ["team-diff"]);
neutral.set(6, 69);
applyMatchTags(comparisonLobby, comparison, "rift", neutral);
assert.ok(tagIds(comparison.get(1)).includes("role-diff"));
assert.deepEqual(
  tagIds(
    computeRating(
      comparisonLobby.slice(0, 9).map((p) => ({ ...p, objectivesStolen: 1 })),
      classMap,
    ).get(1),
  ),
  [],
);
assert.deepEqual(
  gradeOne({ championId: 51, totalDamageTaken: 0, totalHeal: 0, timeCcingOthers: 0 }).score,
  gradeOne({ championId: 51, totalDamageTaken: 20000, totalHeal: 15000, timeCcingOthers: 50 })
    .score,
);
// The explicit split and JSON output accept and report a candidate on holdout.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "rr-calibration-test-"));
const sampleFile = path.join(temp, "sample.json");
const cacheFile = path.join(temp, "champions.json");
try {
  fs.writeFileSync(sampleFile, JSON.stringify({ aram: [lobby(450)] }));
  fs.writeFileSync(cacheFile, JSON.stringify({ champions: {} }));
  const cli = fileURLToPath(new URL("./calibrate-scores.mjs", import.meta.url));
  const result = spawnSync(
    process.execPath,
    [
      "--no-warnings",
      cli,
      sampleFile,
      cacheFile,
      "--split",
      "holdout",
      '{"aram":{"curve":1.1}}',
      "--json",
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.mode, "holdout");
  assert.equal(report.cohorts.aram.sample, 1);
  assert.equal(report.cohorts.aram.candidate.eligible, false);
} finally {
  fs.rmSync(sampleFile, { force: true });
  fs.rmSync(cacheFile, { force: true });
  fs.rmdirSync(temp);
}
console.log("score checks passed");

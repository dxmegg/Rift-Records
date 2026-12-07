// Self-check for the score systems in src/shared/opScore.ts:  npm run check:scores
import assert from "node:assert/strict";
import {
  computeMatchScoreBreakdowns,
  CONTRIBUTION_CANDIDATE,
  measuredAllyProtection,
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
  "generic",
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
  assert.ok(Math.abs(weightSum(b) - 9.8) < 1e-9, `role row sums to ${weightSum(b)}`);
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
    assert.ok(Math.abs(weightSum(b) - 9) < 1e-9, `arena ${teams}x${size} weights ${weightSum(b)}`);
    assert.ok(b.score >= 1 && b.score <= 10);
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
  assert.ok(Math.abs(weightSum(b) - 9) < 1e-9);
  assert.ok(bonuses <= 1);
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
const { score, badge, lobbyRank } = contribution.get(10);
assert.deepEqual([score, badge, lobbyRank?.place], [1, null, 10], "AFK comes last at 1.0");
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
assert.ok([...measuredStyles.values()].every((b) => Math.abs(weightSum(b) - 9) < 1e-9));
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
  assert.ok(Math.abs(weightSum(playerScore) - 9) < 1e-9);
}

const missing = computeMatchScoreBreakdowns(
  contributionPlayers.map((p) =>
    p.participantId === 5 ? { ...p, turretTakedowns: null, allyProtection: null } : p,
  ),
  classMap,
);
assert.ok([...missing.values()].every((b) => Math.abs(weightSum(b) - 9) < 1e-9));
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
assert.ok([...roleScores.values()].every((b) => Math.abs(weightSum(b) - 9) < 1e-9));
assert.equal(stat(roleScores.get(1), "laneLead").ratio, 1);
assert.equal(stat(roleScores.get(6), "laneLead").ratio, 0);
assert.equal(stat(roleScores.get(2), "obj").weight, 1.6);
assert.equal(stat(roleScores.get(5), "kda").weight, 1.5);
assert.equal(stat(roleScores.get(5), "kp").weight, 2.3);
assert.equal(stat(roleScores.get(5), "heal").weight, 0);
assert.ok(stat(roleScores.get(5), "vision").weight > 1.8);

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
  [0.15, 0.16, 0.18],
);
assert.equal(clutch.get(1).impact.find((e) => e.label === "Gold ROI")?.points, 0.25);
assert.ok(clutch.get(1).win + clutch.get(1).multikill.points + 0.15 + 0.16 + 0.18 <= 1 + 1e-9);
assert.equal(clutch.get(2).impact.find((e) => e.label === "Gold ROI")?.points, -0.2);
assert.ok(Math.abs(clutch.get(2).impact.reduce((sum, e) => sum + e.points, 0) + 0.45) < 1e-9);
assert.ok(Math.abs(clutch.get(3).impact[0].points + 0.175) < 1e-9);
assert.equal(clutch.get(4).impact.length, 0);
console.log("score checks passed");

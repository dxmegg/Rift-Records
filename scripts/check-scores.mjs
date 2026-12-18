// Self-check for the score in src/shared/opScore.ts:  npm run check:scores
import assert from "node:assert/strict";
import {
  completeArenaLobby,
  computeMatchScoreBreakdowns as computeActive,
  playStyle,
  readRating,
  styleListsHash,
  thresholdSamples,
  toShown,
  weightCard,
  CARD_STYLES,
} from "../src/shared/opScore.ts";
import { buildThresholds } from "../src/shared/score-thresholds.ts";
import { BUILT_IN_THRESHOLDS } from "../src/shared/score-thresholds-data.ts";
import { baseItemId } from "../src/shared/item-roles.ts";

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
    assert.ok(Math.abs(weightSum(b) - 96) < 1e-9, `arena ${teams}x${size} weights ${weightSum(b)}`);
    assert.ok(Number.isInteger(b.score) && b.score >= 0 && b.score <= 100);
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
for (const [queueId, penta] of [
  [2400, 4],
  [450, 5],
  [420, 7],
  [480, 7],
  [9999, 5],
]) {
  const b = computeActive(
    lobby(queueId, 10, (id) => ({ ...(id === 1 && { pentaKills: 1 }) })),
    classMap,
  ).get(1);
  assert.deepEqual([b.version > 0, b.multikill.points], [true, penta]);
  assert.equal(readRating(JSON.stringify(b)).score, b.score);
}
const flipped = computeActive(
  lobby(2400, 10, (id) => ({ win: id > 5 })),
  classMap,
);
for (const [id, b] of computeActive(lobby(2400), classMap))
  assert.equal(flipped.get(id).score, b.score);
// Player 1 (Annie, a Mage) of each case; the rest of the lobby stays average. Without items the
// match statistics pick the weight row.
for (const [over, expected] of [
  [{ totalDamageDealtToChampions: 60000 }, "Mage"],
  [{ totalDamageDealtToChampions: 60000, totalDamageTaken: 90000 }, "Mage"],
  [{ totalDamageTaken: 90000 }, "Tank"],
  [{ healOnTeammates: 20000 }, "Healer"],
  [{}, "Mage"],
]) {
  const b = computeActive(
    lobby(2400, 10, (id) => (id === 1 ? over : {})),
    {},
  ).get(1);
  assert.equal(b.cls, expected, JSON.stringify(over));
}
// Missing healing data drops the part and the others share its weight.
const profiles = {};
const bare = computeActive(
  lobby(2400, 10, () => ({ healOnTeammates: null, shieldedOnTeammates: null, totalHeal: null })),
  profiles,
).get(1);
assert.equal(stat(bare, "heal"), undefined);
assert.ok(stat(bare, "taken"));
assert.ok(Math.abs(weightSum(bare) - 96) < 1e-9);
assert.ok(stat(computeActive(lobby(420), profiles).get(1), "cs"), "Rift counts farm");
assert.equal(stat(bare, "cs"), undefined);
// Crowd control: without data every champion has it; a champion whose own data says it usually
// applies under 1 s/min (Master Yi, 11) has none.
const ccTable = {
  lists: "",
  entries: { "aram|11|Standard": [40, 1.4, 1, 1, 1.4, 1.4, 0.5, 0.2] },
};
const ccOf = (championId, seconds, table) =>
  stat(
    computeActive(
      lobby(2400, 10, (id) => (id === 1 ? { championId, timeCcingOthers: seconds } : {})),
      {},
      table,
    ).get(1),
    "cc",
  );
assert.equal(ccOf(11, 60, ccTable), undefined);
assert.ok(ccOf(11, 60));
assert.equal(ccOf(111, 0, ccTable).points, 0);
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
assert.deepEqual([idle.score <= 10, idle.badge, idle.lobbyRank.place], [true, null, 10]);
// A part is ranked against every player, also those whose profile gives it no weight
const ranked = computeActive(
  lobby(2400, 10, (id) => (id === 1 ? { totalDamageTaken: 90000 } : {})),
  {},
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
// Build subclass: class, official subclass, build kind(s) and AD/AP of player 1 (team 100)
const styleOf = (championId, items, over = {}) => {
  const players = lobby(2400, 10, (id) => (id === 1 ? { championId, items, ...over } : {}));
  return playStyle(players[0], players.slice(0, 5), undefined).style;
};
const AP = [3089, 3135, 3157, 0, 0, 0];
const CRIT = [3031, 3094, 3046, 0, 0, 0];
const TANK = [3068, 3075, 3083, 0, 0, 0];
const HEAL = [6617, 6620, 3107, 0, 0, 0];
const AP_DAMAGE = { magicDamage: 9000, physicalDamage: 1000, trueDamage: 0 };
const AD_DAMAGE = { magicDamage: 500, physicalDamage: 9000, trueDamage: 500 };
for (const [name, got, want] of [
  ["Akshan AP", styleOf(166, AP, AP_DAMAGE), ["Marksman", null, "Caster", "AP"]],
  ["Akshan crit", styleOf(166, CRIT, AD_DAMAGE), ["Marksman", null, "Crit", "AD"]],
  [
    "Senna marksman build, big healing",
    styleOf(235, CRIT, { totalHeal: 40000 }),
    ["Marksman", null, "Crit", null],
  ],
  ["mage with tank items", styleOf(1, TANK), ["Tank", null, "Tank", null]],
  ["Ashe AP", styleOf(22, AP), ["Marksman", null, "Caster", null]],
  ["Nami AP", styleOf(267, AP), ["Support", "Enchanter", "Caster", null]],
  [
    "Muramana and Manamune say nothing about the build",
    styleOf(22, [3004, 3042, 3031, 3094, 0, 0]),
    ["Marksman", null, "Crit", null],
  ],
  ["Skirmisher crit", styleOf(114, CRIT), ["Fighter", "Skirmisher", "Duelist", null]],
  [
    "Skirmisher on-hit",
    styleOf(114, [3091, 3115, 3153, 0, 0, 0]),
    ["Fighter", "Skirmisher", "Duelist", null],
  ],
  [
    "Skirmisher bruiser",
    styleOf(114, [3053, 3074, 3071, 0, 0, 0]),
    ["Fighter", "Skirmisher", "Duelist", null],
  ],
  ["Vanguard tank", styleOf(12, TANK), ["Tank", "Vanguard", "Engage", null]],
  ["Warden tank", styleOf(98, TANK), ["Tank", "Warden", "Tank", null]],
  [
    "tank with big damage",
    styleOf(98, TANK, { totalDamageDealtToChampions: 90000 }),
    ["Fighter", null, "Battle Tank", null],
  ],
  [
    "tank healing itself",
    styleOf(98, TANK, { totalHeal: 40000 }),
    ["Tank", "Warden", "Drain Tank", null],
  ],
  ["Dr. Mundo from the list", styleOf(36, TANK), ["Tank", null, "Drain Tank", null]],
  ["Taric healer build", styleOf(44, HEAL), ["Support", "Enchanter", "Healer", null]],
  ["Lux (Burst) AP", styleOf(99, AP), ["Mage", "Burst", "Burst Mage", null]],
  ["Varus (Artillery) AP", styleOf(110, AP), ["Mage", "Artillery", "Poke", null]],
  [
    "Arena and Mayhem copies of AP items",
    styleOf(1, [223089, 773135, 3157, 0, 0, 0]),
    ["Mage", "Burst", "Burst Mage", null],
  ],
  [
    "Teemo (Specialist) with AP items becomes a Mage",
    styleOf(17, AP),
    ["Mage", null, "Caster", null],
  ],
  [
    "Gangplank (Specialist) with crit becomes a Marksman",
    styleOf(41, CRIT),
    ["Marksman", null, "Crit", null],
  ],
  [
    "Specialist without a build keeps the listed class",
    styleOf(41, [0, 0, 0, 0, 0, 0]),
    ["Fighter", null, "Standard", null],
  ],
  [
    "Karma healer build switches to Enchanter",
    styleOf(43, HEAL),
    ["Support", "Enchanter", "Healer", null],
  ],
  [
    "no items, healing allies a lot: Healer",
    styleOf(267, [0, 0, 0, 0, 0, 0], { healOnTeammates: 12000, shieldedOnTeammates: 3000 }),
    ["Support", "Enchanter", "Healer", null],
  ],
  [
    "no items, frontline: Tank",
    styleOf(1, [0, 0, 0, 0, 0, 0], { totalDamageTaken: 90000 }),
    ["Tank", null, "Tank", null],
  ],
  ["empty build", styleOf(166, [0, 0, 0, 0, 0, 0]), ["Marksman", null, "Standard", null]],
  [
    "one recognized item",
    styleOf(166, [3031, 1055, 0, 0, 0, 0]),
    ["Marksman", null, "Standard", null],
  ],
]) {
  assert.deepEqual([got.cls, got.official, got.build[0], got.damage], want, name);
}
// Per-mode copies of an item fold onto the base id; other ids stay
assert.deepEqual(
  [773135, 323135, 223135, 3135, 126697, 441000].map(baseItemId),
  [3135, 3135, 3135, 3135, 126697, 441000],
);
// Items split evenly: two subclasses, and the score ignores the damage type
const split = styleOf(166, [3031, 3094, 6617, 6620, 0, 0]);
assert.deepEqual([...split.build].sort(), ["Crit", "Healer"]);
const scoreWith = (extra) =>
  computeActive(
    lobby(2400, 10, (id) => (id === 1 ? { items: AP, ...extra } : {})),
    classMap,
  ).get(1).score;
assert.equal(scoreWith(AP_DAMAGE), scoreWith(AD_DAMAGE));

// ---- Scale: whole points from 0 to 100, the fraction rounds up from .75; raw has no bounds
assert.deepEqual([93.74, 93.75, 99.75, 0.2, -7].map(toShown), [93, 94, 100, 0, 0]);
const alone = (over, queueId = 2400, champions = {}, table) =>
  computeActive(
    lobby(queueId, 10, (id) => (id === 1 ? over : {})),
    champions,
    table,
  ).get(1);
const deadly = { deaths: 20 };
const weakGame = { kills: 0, assists: 0, totalDamageDealtToChampions: 3000 };
const greatGame = { kills: 20, assists: 20, totalDamageDealtToChampions: 90000 };
// Deaths: nothing at the norm, the cap for a bad game, nothing for a great one, 10 for a tank
assert.equal(alone({}).deaths.points, 0);
assert.equal(alone({ ...deadly, ...weakGame }).deaths.points, 15);
assert.equal(alone({ ...deadly, ...greatGame }).deaths.points, 0);
assert.equal(alone({ ...deadly, ...weakGame, items: TANK }).deaths.points, 10);
assert.equal(
  computeActive(
    arenaLobby(4, 2).map((p) => (p.participantId === 1 ? { ...p, deaths: 30 } : p)),
    {},
  ).get(1).deaths,
  null,
);
// A player who dies a lot and does nothing goes below zero; the shown score stays at zero
const hopeless = alone({ ...deadly, deaths: 40, ...weakGame, totalDamageDealtToChampions: 0 });
assert.ok(hopeless.raw < 0);
assert.equal(hopeless.score, 0);
// Multikills: nested counters count their own extra, capped at 15
assert.ok(
  Math.abs(
    alone({ doubleKills: 4, tripleKills: 3, quadraKills: 2, pentaKills: 1 }).multikill.points - 8.1,
  ) < 1e-9,
);
assert.equal(
  alone({ doubleKills: 4, tripleKills: 4, quadraKills: 4, pentaKills: 4 }).multikill.points,
  15,
);
// Snowballs: up to 3 points in ARAM and Mayhem, nothing elsewhere
assert.deepEqual(
  [alone({ snowballsHit: 2 }), alone({ snowballsHit: 40 }), alone({ snowballsHit: 5 }, 420)].map(
    (b) => b.snowballs?.points ?? null,
  ),
  [1, 3, null],
);
// Low parts cost points, gold never does, and the minus stops at 10
assert.ok(alone({ timeCcingOthers: 10 }).lowStats.parts.some((l) => l.key === "cc"));
assert.ok(!(alone({ timeCcingOthers: 100 }).lowStats?.parts ?? []).some((l) => l.key === "cc"));
assert.ok(!alone({ goldEarned: 100 }).lowStats.parts.some((l) => l.key === "gold"));
const worst = alone({
  ...weakGame,
  totalDamageDealtToChampions: 100,
  timeCcingOthers: 0,
  deaths: 40,
});
assert.ok(worst.lowStats.points <= 10 && worst.deaths.points + worst.lowStats.points <= 25);
// Two players above 100 both show 100; the higher total ranks first and takes the badge
const giants = computeActive(
  lobby(2400, 10, (id) =>
    id <= 2
      ? {
          kills: id === 1 ? 31 : 30,
          assists: 20,
          deaths: 0,
          totalDamageDealtToChampions: id === 1 ? 200000 : 190000,
          goldEarned: 40000,
          timeCcingOthers: 100,
          totalHeal: 100000,
          totalDamageTaken: 90000,
          pentaKills: 4,
        }
      : {},
  ),
  {},
);
const [g1, g2] = [giants.get(1), giants.get(2)];
assert.ok(g1.raw > 100 && g2.raw > 100 && g1.raw > g2.raw);
assert.deepEqual([g1.score, g2.score, g1.lobbyRank.place, g1.badge], [100, 100, 1, "MVP"]);
// Champion data: the weight of a part the champion usually skips goes to damage; a rare healer
// keeps part of it; nothing without enough games
const healTable = (heal, games = 40) => ({
  lists: "",
  entries: { "aram|1|Standard": [games, 1.6, 1, heal, 1.6, 1.6, 0.9, 2.1] },
});
const plain = alone({});
assert.equal(stat(alone({}, 2400, {}, healTable(0.3)), "heal"), undefined);
assert.ok(stat(alone({}, 2400, {}, healTable(0.3)), "dmg").weight > stat(plain, "dmg").weight);
const shrunk = stat(alone({}, 2400, {}, healTable(0.7)), "heal").weight;
assert.ok(shrunk > 0 && shrunk < stat(plain, "heal").weight);
assert.equal(
  stat(alone({}, 2400, {}, healTable(0.3, 19)), "heal").weight,
  stat(plain, "heal").weight,
);
// 19 / 35 / 50 games: the class threshold, half and half, the champion's own
const dmgTable = (games) => ({
  lists: "",
  entries: { "aram|1|Standard": [games, 3, 1, 1, 1.6, 1.6, 0.9, 2.1] },
});
const [r19, r35, r50] = [19, 35, 50].map(
  (g) => stat(alone({}, 2400, {}, dmgTable(g)), "dmg").reference,
);
assert.ok(Math.abs(r35 / r19 - 2.3 / 1.6) < 1e-9 && Math.abs(r50 / r19 - 3 / 1.6) < 1e-9);
// Summoner's Rift: a tank that pushes is not marked down for the damage it did not take
const rift = (objectives) =>
  stat(
    alone({ items: TANK, totalDamageTaken: 1000, damageToObjectives: objectives }, 420),
    "taken",
  );
assert.ok(rift(60000).ratio > 0.99 && rift(300).ratio < 0.2);
// The table counts only complete, full games and takes the 95th percentile
const samples = Array.from({ length: 25 }, (_, i) => ({
  championId: 1,
  group: "aram",
  builds: ["Standard"],
  values: [i + 1, 1, 1, 1, 1, 1, i],
}));
const built = buildThresholds([...samples, { ...samples[0], championId: 2 }], "lists");
assert.deepEqual(Object.keys(built.entries), ["aram|1|Standard"]);
assert.deepEqual(built.entries["aram|1|Standard"], [25, 24, 1, 1, 1, 1, 1, 23, 1]);
assert.equal(thresholdSamples(lobby(2400, 9)).length, 0);
assert.equal(thresholdSamples(lobby(1750)).length, 0);
assert.equal(thresholdSamples(lobby(2400)).length, 10);
if (Object.keys(BUILT_IN_THRESHOLDS.entries).length) {
  assert.equal(BUILT_IN_THRESHOLDS.lists, styleListsHash(), "rebuild the threshold table");
}
// A Support with a mage build (Nami, 267) is graded as a Healer, a Mage with the same build is not
assert.equal(alone({ championId: 267, items: AP }).cls, "Healer");
assert.equal(alone({ championId: 99, items: AP }).cls, "Mage");
// A row's threshold multiple scales its references: Jinx (Marksman ×1.1), Ornn (Tank ×0.95) against Ahri (Mage ×1); a
// higher threshold lowers the part's ratio
const dmgOf = (championId) => stat(alone({ championId }, 2400), "dmg");
const [marksmanDmg, mageDmg, tankDmg] = [222, 103, 516].map(dmgOf);
assert.ok(Math.abs(marksmanDmg.reference / mageDmg.reference - 1.1) < 1e-9);
assert.ok(Math.abs(tankDmg.reference / mageDmg.reference - 0.95) < 1e-9);
assert.ok(marksmanDmg.ratio < mageDmg.ratio && mageDmg.ratio < tankDmg.ratio);
// The weight card reads the formula's own tables: every row sums to the 96 base points, and its
// damage full-credit value is the reference a scored game of that row gets (team average × multiple)
for (const { row } of CARD_STYLES) {
  for (const rift of [false, true]) {
    const sum = weightCard(row, rift).parts.reduce((a, p) => a + p.points, 0);
    assert.ok(Math.abs(sum - 96) < 1e-9, `${row} ${rift}`);
  }
}
const dmgFull = (row) => weightCard(row, false).parts.find((p) => p.key === "dmg").full.value;
assert.ok(Math.abs(dmgFull("Marksman") / dmgFull("Mage") - 1.1) < 1e-9);
assert.ok(weightCard("Tank", false).deathLimit < weightCard("Mage", false).deathLimit);
console.log("score checks passed");

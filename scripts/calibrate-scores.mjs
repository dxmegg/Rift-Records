import fs from "node:fs";
import {
  completeArenaLobby,
  // The weights tuned here belong to the pillar rating, not to the active play-style score
  computePillarBreakdowns as computeMatchScoreBreakdowns,
  computeTransitionalBreakdowns,
  CONTRIBUTION_CANDIDATE,
} from "../src/shared/opScore.ts";
import { isArenaQueue } from "../src/shared/queues.ts";

const args = process.argv.slice(2);
const jsonOutput = args.includes("--json");
const splitIndex = args.indexOf("--split");
const split = splitIndex < 0 ? [] : args.splice(splitIndex, 2);
const [file, championCache, ...optional] = args.filter((arg) => arg !== "--json");
const mode = splitIndex < 0 ? (optional.shift() ?? "fit") : split[1];
const [settings] = optional;
if (
  !file ||
  !championCache ||
  optional.length > 1 ||
  !["fit", "train", "holdout", "all"].includes(mode)
) {
  throw new Error(
    "Usage: node scripts/calibrate-scores.mjs <games.json> <champion-cache.json> [[--split] fit|train|holdout|all] ['<settings JSON>'] [--json]",
  );
}
const input = JSON.parse(fs.readFileSync(file, "utf8"));
// A train-only export keeps holdout participant data outside the calibration process.
const trainOnly = Object.hasOwn(input, "train");
if (trainOnly && mode !== "train") throw new Error("A train-only sample requires --split train");
const sample = trainOnly ? input.train : input;
const classes = Object.fromEntries(
  Object.entries(JSON.parse(fs.readFileSync(championCache, "utf8")).champions).map(([id, c]) => [
    id,
    c.class,
  ]),
);
const selected = settings ? JSON.parse(settings) : {};
const coverage = [
  "allyProtection",
  "turretTakedowns",
  "secondsDead",
  "timeCcingOthers",
  "damageToObjectives",
  "visionScore",
  "cs",
];
const quantile = (ordered, p) => ordered[Math.floor((ordered.length - 1) * p)]?.toFixed(2);
const pct = (n, total) => (total ? +((100 * n) / total).toFixed(2) : null);

function grade(games, tuning, baseline, withBreakdown = false, arena = false) {
  const values = [];
  const terms = new Map();
  function record(label, points, weight = null) {
    const term = terms.get(label) ?? { points: [], weights: [] };
    term.points.push(points);
    if (weight != null) term.weights.push(weight);
    terms.set(label, term);
  }
  let winnerPairs = 0;
  let correct = 0;
  let rankChanges = 0;
  let badgesChanged = 0;
  let afkCapped = 0;
  for (const [i, players] of games.entries()) {
    const scores =
      arena && tuning === false
        ? computeTransitionalBreakdowns(players, classes)
        : computeMatchScoreBreakdowns(players, classes, tuning);
    // Arena placement already determines victory, so win-pair accuracy would be circular.
    const neutral = arena
      ? null
      : computeMatchScoreBreakdowns(
          players.map((p) => ({ ...p, win: false })),
          classes,
          tuning,
        );
    for (const p of players) {
      const row = scores.get(p.participantId);
      const old = baseline?.[i].get(p.participantId);
      values.push(row.score);
      if (withBreakdown) {
        for (const component of row.components) {
          record(component.key, component.points, component.weight);
        }
        for (const pillar of row.pillars ?? []) {
          if (pillar.score != null) record(pillar.id, pillar.score, pillar.weight);
        }
        record("Victory", row.win);
        record("Multikill", row.multikill?.points ?? 0);
        record("Carry", row.carry?.points ?? 0);
        for (const term of [...row.extras, ...(row.impact ?? [])]) record(term.label, term.points);
      }
      afkCapped += Number(row.flags.afk && row.score <= 10 && row.badge === null);
      if (old) {
        rankChanges += Number(row.lobbyRank.place !== old.lobbyRank.place);
        badgesChanged += Number(row.badge !== old.badge);
      }
      if (!neutral || !p.win) continue;
      for (const enemy of players.filter((q) => !q.win)) {
        const a = neutral.get(p.participantId).raw;
        const b = neutral.get(enemy.participantId).raw;
        winnerPairs++;
        correct += a > b ? 1 : a === b ? 0.5 : 0;
      }
    }
  }
  values.sort((a, b) => a - b);
  return {
    p06: quantile(values, 0.06),
    p25: quantile(values, 0.25),
    median: quantile(values, 0.5),
    p75: quantile(values, 0.75),
    p95: quantile(values, 0.95),
    atZero: pct(values.filter((v) => v === 0).length, values.length),
    atLeast85: pct(values.filter((v) => v >= 85 && v <= 100).length, values.length),
    atHundred: pct(values.filter((v) => v === 100).length, values.length),
    winPairs: pct(correct, winnerPairs),
    rankChanges: pct(rankChanges, values.length),
    badgesChanged: pct(badgesChanged, values.length),
    afkCapped,
    ...(withBreakdown && {
      breakdown: Object.fromEntries(
        [...terms.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([label, term]) => {
            term.points.sort((a, b) => a - b);
            term.weights.sort((a, b) => a - b);
            return [
              label,
              {
                players: term.points.length,
                p25: quantile(term.points, 0.25),
                median: quantile(term.points, 0.5),
                p75: quantile(term.points, 0.75),
                p95: quantile(term.points, 0.95),
                medianWeight: quantile(term.weights, 0.5) ?? null,
              },
            ];
          }),
      ),
    }),
  };
}

const results = {};
const print = (...values) => {
  if (!jsonOutput) console.log(...values);
};
for (const [label, queue, arenaSize] of [
  ["mayhem", null],
  ["mayhemClassic", null],
  ["aram", 450],
  ["swiftplay", 480],
  ["sr", null],
  ["arena-4x2", null, 8],
  ["arena-6x3", null, 18],
  ["arena-8x2", null, 16],
]) {
  const arena = arenaSize != null;
  const entries = arena
    ? (sample.arena ?? []).filter(
        (game) => (Array.isArray(game) ? game : game.players).length === arenaSize,
      )
    : (sample[label] ?? []);
  // Legacy samples are ordered player arrays. Dated samples are sorted independently of input order.
  const dated = entries.length > 0 && !Array.isArray(entries[0]);
  if (
    dated &&
    (entries.some(
      (game) => !Number.isSafeInteger(game.gameId) || !Number.isFinite(game.gameCreation),
    ) ||
      new Set(entries.map((game) => game.gameId)).size !== entries.length)
  ) {
    throw new Error(`Invalid or duplicated game metadata for ${label}`);
  }
  const eligible = dated
    ? entries
        .filter((game) => !game.isRemake)
        .sort((a, b) => a.gameCreation - b.gameCreation || a.gameId - b.gameId)
    : entries;
  const full = (dated ? eligible.map((game) => game.players) : eligible).filter((players) =>
    arena
      ? completeArenaLobby(players) != null &&
        isArenaQueue(players[0].queueId) &&
        players.every((p) => p.gameDuration > 0 && p.queueId === players[0].queueId)
      : players.length === 10 &&
        new Set(players.map((p) => p.participantId)).size === 10 &&
        players.filter((p) => p.teamId === 100).length === 5 &&
        players.filter((p) => p.teamId === 200).length === 5 &&
        players.filter((p) => p.win).length === 5 &&
        players.every((p) => p.gameDuration > 0 && (queue == null || p.queueId === queue)),
  );
  const split = Math.floor(full.length * 0.75);
  const games =
    trainOnly || mode === "all"
      ? full
      : mode === "holdout"
        ? full.slice(split)
        : full.slice(0, split);
  if (!games.length) continue;
  const baseline = games.map((g) =>
    arena
      ? computeTransitionalBreakdowns(g, classes)
      : computeMatchScoreBreakdowns(g, classes, false),
  );
  const old = grade(games, false, undefined, false, arena);
  const counts = {
    full: full.length,
    sample: games.length,
    excluded: entries.length - full.length,
  };
  const fieldCoverage = Object.fromEntries(
    (arena
      ? ["allyProtection", "secondsDead", "timeCcingOthers", "damageSelfMitigated"]
      : coverage
    ).map((key) => [
      key,
      pct(games.filter((g) => g.every((p) => p[key] != null)).length, games.length),
    ]),
  );
  const rating = grade(games, undefined, baseline, true, arena);
  const calibrationTargetMet =
    Number(rating.median) >= 50 && Number(rating.median) <= 55 && Number(rating.p95) >= 85;
  results[label] = {
    ...counts,
    coverage: fieldCoverage,
    ...(arena && { baseline: old }),
    rating,
    calibrationTargetMet,
  };
  print(label, mode, counts);
  print("coverage", fieldCoverage);
  print("legacy", old);
  print("Rift Rating", rating, { calibrationTargetMet });
  if (label !== "aram" || mode === "all" || mode === "train") continue;
  if (mode === "holdout") {
    if (!settings) continue;
    const candidate = grade(games, selected[label] ?? CONTRIBUTION_CANDIDATE, baseline);
    const eligible =
      games.length >= 50 &&
      candidate.winPairs >= old.winPairs + 1 &&
      candidate.afkCapped === old.afkCapped &&
      Number(candidate.median) >= 50 &&
      Number(candidate.median) <= 70 &&
      Number(candidate.p95) >= 80 &&
      candidate.atHundred <= 5;
    results[label].candidate = { ...candidate, eligible };
    print("candidate", candidate, { eligible });
    continue;
  }
  if (jsonOutput) continue;
  const base = {
    ...CONTRIBUTION_CANDIDATE,
    runnerUp: false,
    towers: false,
    frontline: false,
    uptime: false,
  };
  for (const [name, tweak] of Object.entries({
    base: {},
    runnerUp: { runnerUp: true },
    towers: { towers: true },
    frontline: { frontline: true },
    uptime: { uptime: true },
    kda6: { kdaCap: 6 },
  })) {
    console.log(name, grade(games, { ...base, ...tweak }, baseline));
  }
  for (const curve of [0.65, 0.85, 1.05, 1.15, 1.25]) {
    console.log("combined", curve, grade(games, { ...CONTRIBUTION_CANDIDATE, curve }, baseline));
  }
}
if (jsonOutput) console.log(JSON.stringify({ mode, cohorts: results }, null, 2));

import fs from "node:fs";
import { computeMatchScoreBreakdowns, CONTRIBUTION_CANDIDATE } from "../src/shared/opScore.ts";

const [, , file, championCache, mode = "fit", settings] = process.argv;
if (
  !file ||
  !championCache ||
  !["fit", "holdout"].includes(mode) ||
  (mode === "holdout" && !settings)
) {
  throw new Error(
    "Usage: node scripts/calibrate-scores.mjs <games.json> <champion-cache.json> [fit | holdout '<settings JSON>']",
  );
}
const sample = JSON.parse(fs.readFileSync(file, "utf8"));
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

function grade(games, tuning, baseline) {
  const values = [];
  let winnerPairs = 0;
  let correct = 0;
  let rankChanges = 0;
  let badgesChanged = 0;
  let afkAtOne = 0;
  for (const [i, players] of games.entries()) {
    const scores = computeMatchScoreBreakdowns(players, classes, tuning);
    // Compare the win-independent signal. Classifying wins is only a proxy for contribution.
    const neutral = computeMatchScoreBreakdowns(
      players.map((p) => ({ ...p, win: false })),
      classes,
      tuning,
    );
    for (const p of players) {
      const row = scores.get(p.participantId);
      const old = baseline?.[i].get(p.participantId);
      values.push(row.score);
      afkAtOne += Number(row.flags.includes("afk") && row.score === 1 && row.badge === null);
      if (old) {
        rankChanges += Number(row.lobbyRank.place !== old.lobbyRank.place);
        badgesChanged += Number(row.badge !== old.badge);
      }
      if (!p.win) continue;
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
    median: quantile(values, 0.5),
    p95: quantile(values, 0.95),
    atOne: pct(values.filter((v) => v === 1).length, values.length),
    atTen: pct(values.filter((v) => v === 10).length, values.length),
    winPairs: pct(correct, winnerPairs),
    rankChanges: pct(rankChanges, values.length),
    badgesChanged: pct(badgesChanged, values.length),
    afkAtOne,
  };
}

for (const label of ["mayhem", "mayhemClassic", "aram", "sr"]) {
  const full = sample[label].filter(
    (players) =>
      players.length === 10 &&
      new Set(players.map((p) => p.participantId)).size === 10 &&
      players.filter((p) => p.teamId === 100).length === 5 &&
      players.filter((p) => p.teamId === 200).length === 5 &&
      players.filter((p) => p.win).length === 5 &&
      players.every((p) => p.gameDuration > 0),
  );
  const split = Math.floor(full.length * 0.75);
  const games = mode === "holdout" ? full.slice(split) : full.slice(0, split);
  if (!games.length) continue;
  const baseline = games.map((g) => computeMatchScoreBreakdowns(g, classes, false));
  const old = grade(games, false);
  console.log(label, mode, {
    full: full.length,
    sample: games.length,
    excluded: sample[label].length - full.length,
  });
  console.log(
    "coverage",
    Object.fromEntries(
      coverage.map((key) => [
        key,
        pct(games.filter((g) => g.every((p) => p[key] != null)).length, games.length),
      ]),
    ),
  );
  console.log("legacy", old);
  if (mode === "holdout") {
    const candidate = grade(games, selected[label] ?? CONTRIBUTION_CANDIDATE, baseline);
    const eligible =
      games.length >= 50 &&
      candidate.winPairs >= old.winPairs + 1 &&
      candidate.afkAtOne === old.afkAtOne &&
      Number(candidate.median) >= 5 &&
      Number(candidate.median) <= 7 &&
      Number(candidate.p95) >= 8 &&
      candidate.atTen <= 5;
    console.log("candidate", candidate, { eligible });
    continue;
  }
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

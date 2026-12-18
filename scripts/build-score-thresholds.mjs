// Builds src/shared/score-thresholds-data.ts from stored games:
//   node --no-warnings scripts/build-score-thresholds.mjs <path to a matches.db copy>
// The database is opened read-only. Never point it at data\matches.db of a running app.
import { DatabaseSync } from "node:sqlite";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { styleListsHash, thresholdSamples } from "../src/shared/opScore.ts";
import { buildThresholds } from "../src/shared/score-thresholds.ts";

const QUEUES = [450, 2400, 2450, 400, 420, 430, 440, 480, 490, 700];

// Columns of scoring.ts SCORE_EXTRA_COLUMNS, read straight from the tables
export function loadGames(dbPath, queues = QUEUES) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const list = queues.join(",");
  const rows = db
    .prepare(
      `SELECT p.game_id, p.participant_id, p.team_id, p.champion_id, p.win, p.kills, p.deaths,
              p.assists, p.double_kills, p.triple_kills, p.quadra_kills, p.penta_kills,
              p.total_damage_dealt, p.total_damage_taken, p.gold_earned, p.total_heal,
              p.team_position, p.cs, p.vision_score, p.time_cc_others, p.total_heal_on_teammates,
              p.total_damage_shielded_on_teammates, p.damage_to_objectives,
              p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6,
              p.damage_self_mitigated, p.magic_damage_dealt, p.physical_damage_dealt,
              p.true_damage_dealt,
              g.queue_id, g.game_duration,
              (SELECT value FROM match_participant_challenges c WHERE c.game_id = p.game_id
                 AND c.participant_id = p.participant_id AND c.challenge_key = 'dragonTakedowns') AS dragon,
              (SELECT value FROM match_participant_challenges c WHERE c.game_id = p.game_id
                 AND c.participant_id = p.participant_id AND c.challenge_key = 'baronTakedowns') AS baron,
              (SELECT value FROM match_participant_challenges c WHERE c.game_id = p.game_id
                 AND c.participant_id = p.participant_id AND c.challenge_key = 'snowballsHit') AS snowballs
       FROM match_participants p JOIN games g ON g.game_id = p.game_id
       WHERE g.queue_id IN (${list})
       ORDER BY p.game_id, p.participant_id LIMIT 5000000`,
    )
    .all();
  db.close();
  const games = new Map();
  for (const r of rows) {
    const input = {
      participantId: r.participant_id,
      teamId: r.team_id,
      championId: r.champion_id,
      kills: r.kills,
      deaths: r.deaths,
      assists: r.assists,
      doubleKills: r.double_kills,
      tripleKills: r.triple_kills,
      quadraKills: r.quadra_kills,
      pentaKills: r.penta_kills,
      totalDamageDealtToChampions: r.total_damage_dealt,
      totalDamageTaken: r.total_damage_taken,
      items: [r.item0, r.item1, r.item2, r.item3, r.item4, r.item5, r.item6].map((id) => id ?? 0),
      damageSelfMitigated: r.damage_self_mitigated,
      goldEarned: r.gold_earned,
      win: r.win === 1,
      queueId: r.queue_id,
      gameDuration: r.game_duration,
      teamPosition: r.team_position,
      cs: r.cs,
      visionScore: r.vision_score,
      timeCcingOthers: r.time_cc_others,
      healOnTeammates: r.total_heal_on_teammates,
      shieldedOnTeammates: r.total_damage_shielded_on_teammates,
      damageToObjectives: r.damage_to_objectives,
      dragonTakedowns: r.dragon,
      baronTakedowns: r.baron,
      totalHeal: r.total_heal,
      magicDamage: r.magic_damage_dealt,
      physicalDamage: r.physical_damage_dealt,
      trueDamage: r.true_damage_dealt,
      snowballsHit: r.snowballs,
    };
    const list = games.get(r.game_id);
    if (list) list.push(input);
    else games.set(r.game_id, [input]);
  }
  return games;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dbPath = process.argv[2];
  if (!dbPath) throw new Error("Usage: build-score-thresholds.mjs <path to a matches.db copy>");
  const samples = [...loadGames(dbPath).values()].flatMap((g) => thresholdSamples(g));
  const table = buildThresholds(samples, styleListsHash());
  const out = new URL("../src/shared/score-thresholds-data.ts", import.meta.url);
  writeFileSync(
    out,
    `import type { ThresholdTable } from "./score-thresholds.ts";

// Built by scripts/build-score-thresholds.mjs from stored ARAM, Mayhem and Summoner's Rift games.
// Entry: [games, dmg, taken, heal, gold, takedowns, kp, cc, heal90] per group|champion|build subclass.
export const BUILT_IN_THRESHOLDS: ThresholdTable = ${JSON.stringify(table)};
`,
  );
  console.log(`${samples.length} samples, ${Object.keys(table.entries).length} entries`);
}

import { gameTagEvidence, gameTempo } from "./rating-tempo";
import { invalidateDashboardCache } from "./dashboard-cache";
import { db } from "../db";
import { hasScoreBreakdownColumns } from "./schema";
import { reportedDamageSelfMitigated, unpackRaw } from "./payload-parse";
import { getSetting, setSetting } from "./settings";
import {
  SCORE_FORMULA_VERSION,
  SCORE_SHUTDOWN,
  arenaVictory,
  completeArenaLobby,
  computeMatchScores,
  measuredAllyProtection,
  scoreConfigHash,
  ratingMode,
  readRating,
  type PlayerScore,
  type ScoreInput,
} from "../../shared/opScore";
import { AUGMENT_SLOTS, isArenaQueue } from "../../shared/queues";
import { getChampionClasses, getChampionDataVersion } from "../dragon";

export let scoreBackfillInFlight = false;

// Score backfills are keyed on formula version + champion data version, so
// stored scores recompute when either changes (new formula, new patch,
// re-tagged champion).
export function scoreFormulaKey() {
  // The hash covers tuning. Bump the input revision when the way score inputs are read changes.
  return `${SCORE_FORMULA_VERSION}.${scoreConfigHash()}.5@${getChampionDataVersion()}`;
}

// Recompute stored scores from the participant rows. Runs whenever the formula version or
// the champion class data changes (new patch, re-tagged champion) so stored
// scores never go stale. Call after champion data has loaded; returns whether
// a backfill ran so the caller can refresh the renderer.
export async function checkScoreBackfill(): Promise<boolean> {
  if (getSetting("score_formula_version") === scoreFormulaKey()) return false;
  await recalculateAllScores();
  return true;
}

// Scoring grades a player against the other nine, so it always works on a whole
// game's worth of participant rows.
export interface ScoreRow {
  game_id?: number;
  game_name?: string | null;
  tag_line?: string | null;
  gold_spent?: number | null;
  participant_id: number;
  puuid: string | null;
  team_id: number;
  champion_id: number;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
  double_kills: number;
  triple_kills: number;
  quadra_kills: number;
  penta_kills: number;
  total_damage_dealt: number;
  total_damage_taken: number;
  gold_earned: number;
  total_heal: number;
  // What the Rift, ARAM and Arena systems read on top of the above. Rows built from a raw payload
  // carry all of them except queue_id and game_duration, which come in through ScoreContext.
  queue_id?: number | null;
  game_duration?: number | null;
  team_position?: string | null;
  player_subteam_id?: number | null;
  player_subteam_placement?: number | null;
  cs?: number | null;
  vision_score?: number | null;
  time_cc_others?: number | null;
  total_heal_on_teammates?: number | null;
  total_damage_shielded_on_teammates?: number | null;
  damage_to_objectives?: number | null;
  damage_to_turrets?: number | null;
  first_blood_kill?: number | null;
  objectives_stolen?: number | null;
  turret_takedowns?: number | null;
  seconds_dead?: number | null;
  solo_kills?: number | null;
  outnumbered_kills?: number | null;
  ally_saves?: number | null;
  large_shutdowns_conceded?: number | null;
  wards_placed?: number | null;
  wards_killed?: number | null;
  control_wards_placed?: number | null;
  dragon_takedowns?: number | null;
  baron_takedowns?: number | null;
  void_monster_kill?: number | null;
  turret_plates_taken?: number | null;
  item0?: number | null;
  item1?: number | null;
  item2?: number | null;
  item3?: number | null;
  item4?: number | null;
  item5?: number | null;
  item6?: number | null;
  rune0?: number | null;
  rune1?: number | null;
  rune2?: number | null;
  rune3?: number | null;
  rune4?: number | null;
  rune5?: number | null;
  primary_style?: number | null;
  secondary_style?: number | null;
  score_augments_json?: string | null;
  magic_damage_dealt?: number | null;
  physical_damage_dealt?: number | null;
  true_damage_dealt?: number | null;
  damage_self_mitigated?: number | null;
}

// Game-level facts a participant row doesn't hold when it comes from a raw payload
export interface ScoreContext {
  queueId?: number | null;
  gameDuration?: number | null;
}

// The columns of match_participants a score reads. The duration is not a participant column, so it
// is fetched alongside; queries using this must select FROM match_participants unaliased.
const SCORE_CHALLENGES = {
  turretTakedowns: "turret_takedowns",
  totalTimeSpentDead: "seconds_dead",
  soloKills: "solo_kills",
  outnumberedKills: "outnumbered_kills",
  saveAllyFromDeath: "ally_saves",
  controlWardsPlaced: "control_wards_placed",
  dragonTakedowns: "dragon_takedowns",
  baronTakedowns: "baron_takedowns",
  voidMonsterKill: "void_monster_kill",
};

export function affectsScoreChallenge(key: string) {
  return Object.hasOwn(SCORE_CHALLENGES, key);
}

export const SCORE_SHUTDOWN_EVENT = `event_type = 'CHAMPION_KILL'
  AND timestamp_ms >= ${SCORE_SHUTDOWN.fromMs} AND shutdown_bounty >= ${SCORE_SHUTDOWN.minGold}`;
export const SCORE_SHUTDOWN_COLUMN = `(SELECT COUNT(*) FROM match_timeline_events e
  WHERE e.game_id = match_participants.game_id AND e.victim_id = match_participants.participant_id
    AND ${SCORE_SHUTDOWN_EVENT}) AS large_shutdowns_conceded`;

export const SCORE_EXTRA_COLUMNS = `game_name, tag_line, gold_spent, rune0, rune1, rune2, rune3, rune4, rune5, primary_style, secondary_style, (SELECT queue_id FROM games WHERE games.game_id = match_participants.game_id) AS queue_id, team_position, player_subteam_id, player_subteam_placement,
       cs, vision_score, time_cc_others, total_heal_on_teammates,
       total_damage_shielded_on_teammates, damage_to_objectives, damage_to_turrets, first_blood_kill, objectives_stolen,
       wards_placed, wards_killed, turret_plates_taken,
       item0, item1, item2, item3, item4, item5, item6,
       magic_damage_dealt, physical_damage_dealt, true_damage_dealt, damage_self_mitigated,
       (SELECT json_group_array(augment_id ORDER BY slot) FROM match_participant_augments a
        WHERE a.game_id = match_participants.game_id AND a.participant_id = match_participants.participant_id
       ) AS score_augments_json,
       ${Object.entries(SCORE_CHALLENGES)
         .map(
           ([key, column]) => `(SELECT value FROM match_participant_challenges c
        WHERE c.game_id = match_participants.game_id AND c.participant_id = match_participants.participant_id
          AND c.challenge_key = '${key}') AS ${column}`,
         )
         .join(", ")},
       ${SCORE_SHUTDOWN_COLUMN},
       (SELECT game_duration FROM games WHERE games.game_id = match_participants.game_id) AS game_duration`;

export const SCORE_ROW_COLUMNS = `participant_id, puuid, team_id, champion_id, win,
       kills, deaths, assists, double_kills, triple_kills, quadra_kills, penta_kills,
       total_damage_dealt, total_damage_taken, gold_earned, total_heal,
       ${SCORE_EXTRA_COLUMNS}`;

export function scoreInputsFromRows(
  rows: ScoreRow[],
  ctx?: ScoreContext,
): (ScoreInput & { puuid: string | null })[] {
  const gameId = rows[0]?.game_id;
  const queueId = ctx?.queueId ?? rows[0]?.queue_id;
  const mode = ratingMode(queueId);
  const arena = isArenaQueue(queueId);
  // A stored zero could be the legacy default. Only read the payload for ambiguous rows.
  const mitigation =
    arena && gameId != null && rows.some((r) => !r.damage_self_mitigated)
      ? arenaMitigationFromPayload(gameId)
      : undefined;
  const duration = ctx?.gameDuration ?? rows[0]?.game_duration;
  const tempo = gameId != null && mode ? gameTempo(gameId, rows, mode, duration) : undefined;
  const tagEvidence =
    gameId != null && (mode === "rift" || mode === "swiftplay")
      ? gameTagEvidence(gameId, rows, mode)
      : undefined;
  return rows.map((r) => ({
    tempo: tempo?.get(r.participant_id),
    tagEvidence: tagEvidence?.get(r.participant_id),
    goldSpent: r.gold_spent,
    participantId: r.participant_id,
    teamId: r.team_id,
    puuid: r.puuid,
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
    runes: [r.rune0, r.rune1, r.rune2, r.rune3, r.rune4, r.rune5].map((id) => id ?? null),
    primaryStyle: r.primary_style,
    secondaryStyle: r.secondary_style,
    augments: r.score_augments_json ? (JSON.parse(r.score_augments_json) as number[]) : [],
    magicDamageToChampions: r.magic_damage_dealt,
    physicalDamageToChampions: r.physical_damage_dealt,
    trueDamageToChampions: r.true_damage_dealt,
    damageSelfMitigated: arena
      ? r.damage_self_mitigated || (mitigation?.get(r.participant_id) ?? null)
      : r.damage_self_mitigated,
    goldEarned: r.gold_earned,
    totalHeal: r.total_heal,
    win: r.win === 1,
    queueId: ctx?.queueId ?? r.queue_id,
    gameDuration: ctx?.gameDuration ?? r.game_duration,
    teamPosition: r.team_position,
    cs: r.cs,
    visionScore: r.vision_score,
    timeCcingOthers: r.time_cc_others,
    healOnTeammates: r.total_heal_on_teammates,
    shieldedOnTeammates: r.total_damage_shielded_on_teammates,
    damageToObjectives: r.damage_to_objectives,
    damageDealtToTurrets: r.damage_to_turrets,
    firstBlood: r.first_blood_kill === 1,
    objectivesStolen: r.objectives_stolen,
    turretTakedowns: r.turret_takedowns,
    secondsDead: r.seconds_dead,
    soloKills: r.solo_kills,
    outnumberedKills: r.outnumbered_kills,
    saveAllyFromDeath: r.ally_saves,
    largeShutdownsConceded: r.large_shutdowns_conceded,
    wardsPlaced: r.wards_placed,
    wardsKilled: r.wards_killed,
    controlWardsPlaced: r.control_wards_placed,
    dragonTakedowns: r.dragon_takedowns,
    baronTakedowns: r.baron_takedowns,
    voidMonsterKill: r.void_monster_kill,
    turretPlatesTaken: r.turret_plates_taken,
    allyProtection: measuredAllyProtection(
      r.seconds_dead,
      r.total_heal_on_teammates,
      r.total_damage_shielded_on_teammates,
    ),
    subteamId: r.player_subteam_id,
    placement: r.player_subteam_placement,
  }));
}

function arenaMitigationFromPayload(gameId: number): Map<number, number | null> {
  const row = db.prepare("SELECT raw_gz FROM games WHERE game_id = ? LIMIT 1").get(gameId) as
    | { raw_gz: Buffer | null }
    | undefined;
  const raw = unpackRaw(row?.raw_gz ?? null);
  const participants = raw?.info?.participants ?? raw?.participants;
  if (!Array.isArray(participants)) return new Map();
  return new Map(
    participants.map((p, i) => [p?.participantId ?? i + 1, reportedDamageSelfMitigated(p)]),
  );
}

// Groups flat participant rows spanning many games back into per-game lists,
// so a whole-library rescore is one query rather than one per game.
export function groupByGame<T extends { game_id: number }>(rows: T[]): Map<number, T[]> {
  const byGame = new Map<number, T[]>();
  for (const row of rows) {
    const list = byGame.get(row.game_id);
    if (list) list.push(row);
    else byGame.set(row.game_id, [row]);
  }
  return byGame;
}

export function computeOwnerScore(
  participants: ScoreRow[],
  ownerPuuid: string | null,
  fallback?: { champion_id: number; kills: number; deaths: number; assists: number },
  ctx?: ScoreContext,
): PlayerScore | null {
  const inputs = scoreInputsFromRows(participants, ctx);
  if (inputs.length === 0) return null;
  let owner = ownerPuuid ? inputs.find((p) => p.puuid === ownerPuuid) : undefined;
  if (!owner && fallback) {
    owner = inputs.find(
      (p) =>
        p.championId === fallback.champion_id &&
        p.kills === fallback.kills &&
        p.deaths === fallback.deaths &&
        p.assists === fallback.assists,
    );
  }
  if (!owner) return null;
  return computeMatchScores(inputs, getChampionClasses()).get(owner.participantId) ?? null;
}

export function getMissingScoreCount(): number {
  const row = db
    .prepare("SELECT COUNT(*) as n FROM match_participants WHERE score IS NULL AND is_remake = 0")
    .get() as { n: number };
  return row.n;
}

export async function backfillParticipantScores(
  onProgress: (done: number, total: number) => void,
): Promise<number> {
  if (scoreBackfillInFlight) return 0;
  scoreBackfillInFlight = true;

  try {
    const total = (
      db
        .prepare(
          `SELECT COUNT(*) as n
         FROM games g
         WHERE g.is_remake = 0
           AND EXISTS (
             SELECT 1 FROM match_participants mp
             WHERE mp.game_id = g.game_id AND mp.score IS NULL
           )`,
        )
        .get() as { n: number }
    ).n;
    const pageSize = 100;
    let done = 0;
    let updated = 0;
    // Paged by id: unscorable games stay NULL and would otherwise fill every page
    let lastId = 0;

    while (done < total) {
      const rows = db
        .prepare(
          `SELECT g.game_id
         FROM games g
         WHERE g.is_remake = 0 AND g.game_id > ?
           AND EXISTS (
             SELECT 1 FROM match_participants mp
             WHERE mp.game_id = g.game_id AND mp.score IS NULL
           )
         ORDER BY g.game_id
         LIMIT ?`,
        )
        .all(lastId, pageSize) as { game_id: number }[];
      if (rows.length === 0) break;
      lastId = rows[rows.length - 1].game_id;

      updated += backfillScores(rows.map((row) => row.game_id));
      done += rows.length;
      onProgress(done, total);
      await new Promise<void>((resolve) => setImmediate(resolve));
    }

    console.log("[db] backfillParticipantScores done:", { done, total, updated });
    return updated;
  } finally {
    scoreBackfillInFlight = false;
  }
}

export function runScoreBackfillIfNeeded(onProgress?: (done: number, total: number) => void): void {
  if (scoreBackfillInFlight) return;
  if (getMissingScoreCount() === 0) return;
  void backfillParticipantScores(onProgress ?? (() => undefined)).catch((err) => {
    console.warn("[db] runScoreBackfillIfNeeded failed:", err);
  });
}

// Rewrites match_participants.score for every player of a game. The score columns on player_stats
// and tracked_game_stats only cover the tracked accounts; this one feeds the other players' scores
// (team averages, friends), which would otherwise keep the old formula's numbers.
export function ratingJson(score?: PlayerScore | null, tracked = true): string | null {
  const b = score?.breakdown;
  if (!b) return null;
  // Transitional breakdowns carry no tags, and readRating rejects them when the field is present.
  return JSON.stringify(tracked || b.variant === "transitional" ? b : { ...b, tags: [] });
}

// Without a list, every game; with one, only those (the repair of chosen games)
export function backfillScores(gameIds?: readonly number[]): number {
  const only = gameIds ? "WHERE game_id IN (SELECT value FROM json_each(?))" : "";
  const list = gameIds ? [JSON.stringify(gameIds)] : [];
  const games = db
    .prepare(`
      SELECT g.game_id, g.puuid, g.is_remake,
             ps.champion_id, ps.kills, ps.deaths, ps.assists
      FROM games g
      LEFT JOIN player_stats ps ON g.game_id = ps.game_id
      ${only.replace("game_id", "g.game_id")}
    `)
    .all(...list) as {
    game_id: number;
    puuid: string;
    is_remake: number;
    champion_id: number | null;
    kills: number;
    deaths: number;
    assists: number;
  }[];

  const participants = groupByGame(
    db
      .prepare(`SELECT game_id, ${SCORE_ROW_COLUMNS} FROM match_participants ${only}`)
      .all(...list) as (ScoreRow & { game_id: number })[],
  );

  const updateStmt = db.prepare(
    "UPDATE player_stats SET score = ?, score_raw = ?, score_badge = ?, score_breakdown_json = ?, win = COALESCE(?, win) WHERE game_id = ?",
  );
  const updateTrackedStmt = db.prepare(
    "UPDATE tracked_game_stats SET score = ?, score_raw = ?, score_badge = ?, score_breakdown_json = ?, win = COALESCE(?, win) WHERE game_id = ? AND puuid = ?",
  );
  const trackedPuuidsStmt = db.prepare("SELECT puuid FROM tracked_game_stats WHERE game_id = ?");
  const updateParticipantStmt = db.prepare(
    "UPDATE match_participants SET score = ?, score_breakdown_json = ?, win = COALESCE(?, win) WHERE game_id = ? AND participant_id = ?",
  );
  const classes = getChampionClasses();
  const tx = db.transaction(() => {
    for (const row of games) {
      const gameParticipants = participants.get(row.game_id) ?? [];
      const inputs = scoreInputsFromRows(gameParticipants);
      const queueId = inputs[0]?.queueId;
      const lobby = isArenaQueue(queueId) ? completeArenaLobby(inputs) : null;
      const win = (p?: ScoreInput) => {
        const victory = arenaVictory(lobby, p?.placement);
        return victory == null ? null : Number(victory);
      };
      const scores = row.is_remake
        ? new Map<number, PlayerScore>()
        : computeMatchScores(inputs, classes);
      for (const p of inputs) {
        updateParticipantStmt.run(
          scores.get(p.participantId)?.score ?? null,
          ratingJson(scores.get(p.participantId), false),
          win(p),
          row.game_id,
          p.participantId,
        );
      }
      if (row.champion_id != null) {
        const owner =
          (row.puuid ? inputs.find((p) => p.puuid === row.puuid) : undefined) ??
          inputs.find(
            (p) =>
              p.championId === row.champion_id &&
              p.kills === row.kills &&
              p.deaths === row.deaths &&
              p.assists === row.assists,
          );
        const result = owner && scores.get(owner.participantId);
        updateStmt.run(
          result?.score ?? null,
          result?.raw ?? null,
          result?.badge ?? null,
          ratingJson(result),
          win(owner),
          row.game_id,
        );
      }

      const trackedPuuids = trackedPuuidsStmt.all(row.game_id) as { puuid: string }[];
      for (const { puuid: trackedPuuid } of trackedPuuids) {
        const player = inputs.find((p) => p.puuid === trackedPuuid);
        const trackedScore = player && scores.get(player.participantId);
        updateTrackedStmt.run(
          trackedScore?.score ?? null,
          trackedScore?.raw ?? null,
          trackedScore?.badge ?? null,
          ratingJson(trackedScore),
          win(player),
          row.game_id,
          trackedPuuid,
        );
      }
    }
  });
  tx();
  if (games.length > 0 && !db.inTransaction) invalidateDashboardCache();
  return games.length;
}

// Settings → "Recalculate score": rescores every stored game under the current formula, for the
// tracked accounts and for every other player in the lobby, then marks the formula as applied.
export async function recalculateAllScores(
  onProgress?: (done: number, total: number) => void,
): Promise<{ games: number; ms: number }> {
  const started = Date.now();
  const connection = db;
  const key = scoreFormulaKey();
  const total = (db.prepare("SELECT COUNT(game_id) AS n FROM games").get() as { n: number }).n;
  let lastId: number | null = null;
  let games = 0;
  while (true) {
    if (connection !== db || !connection.open)
      throw new Error("The database changed during rescoring.");
    const page: { game_id: number }[] =
      lastId == null
        ? (db.prepare("SELECT game_id FROM games ORDER BY game_id LIMIT 64").all() as {
            game_id: number;
          }[])
        : (db
            .prepare("SELECT game_id FROM games WHERE game_id > ? ORDER BY game_id LIMIT 64")
            .all(lastId) as { game_id: number }[]);
    if (page.length === 0) break;
    games += backfillScores(page.map((row) => row.game_id));
    lastId = page[page.length - 1].game_id;
    onProgress?.(games, total);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  setSetting("score_formula_version", key);
  return { games, ms: Date.now() - started };
}

export async function repairDerivedScores(): Promise<{ repaired: number }> {
  const connection = db;
  connection.function("is_valid_rating_breakdown", { deterministic: true }, (json) =>
    typeof json === "string" && readRating(json) ? 1 : 0,
  );
  const nextGames = connection
    .prepare(`
    SELECT game_id FROM games
    WHERE game_id > ? AND is_remake = 0
      AND EXISTS (SELECT 1 FROM match_participants mp WHERE mp.game_id = games.game_id)
    ORDER BY game_id LIMIT 64
  `)
    .pluck();
  const invalidRows = connection.prepare(`
    WITH scope AS (SELECT value FROM json_each(?))
    SELECT game_id, COUNT(*) AS n FROM (
      SELECT game_id, score IS NULL OR score_raw IS NULL AS missing, score_breakdown_json
      FROM player_stats WHERE game_id IN scope
      UNION ALL
      SELECT game_id, score IS NULL OR score_raw IS NULL, score_breakdown_json
      FROM tracked_game_stats WHERE game_id IN scope
      UNION ALL
      SELECT game_id, score IS NULL, score_breakdown_json
      FROM match_participants WHERE game_id IN scope
    )
    WHERE missing OR NOT is_valid_rating_breakdown(score_breakdown_json)
    GROUP BY game_id
  `);
  const count = (rows: { n: number }[]) => rows.reduce((sum, row) => sum + row.n, 0);

  let repaired = 0;
  let lastId = -Infinity;
  for (;;) {
    if (connection !== db || !connection.open)
      throw new Error("The database changed during rating repair.");
    const games = nextGames.all(lastId) as number[];
    if (games.length === 0) return { repaired };
    lastId = games[games.length - 1];
    const invalid = invalidRows.all(JSON.stringify(games)) as { game_id: number; n: number }[];
    if (invalid.length) {
      const gameIds = invalid.map((row) => row.game_id);
      backfillScores(gameIds);
      const remaining = invalidRows.all(JSON.stringify(gameIds)) as { n: number }[];
      repaired += count(invalid) - count(remaining);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

export function parsePatch(version: unknown): string | null {
  if (typeof version !== "string") return null;
  const m = version.match(/^(\d+)\.(\d+)/);
  return m ? `${m[1]}.${m[2]}` : null;
}

export function detectRemake(gameDuration: number, rows: { early_surrender: number }[]): boolean {
  // Very short games are always remakes
  if (gameDuration < 300) return true;
  // An early surrender still inside the first ten minutes counts as one too
  if (gameDuration < 600) return rows.some((r) => r.early_surrender === 1);
  return false;
}

// Rebuild everything derived from the participant rows for each game's current
// owner: player_stats (champion, KDA, items), augments, the remake flag, and
// the score under the current formula. Heals games whose owner puuid changed
// during repair (their stored stats still described the old participant) and
// doubles as a manual "rescore now" for formula changes.
export function rebuildDerivedStats(): number {
  // Early migrations still call this helper with the pre-rating table layout.
  // runMigrations retries the rebuild once all schema upgrades are complete.
  if (!hasScoreBreakdownColumns()) return 0;

  const staleGames = db
    .prepare(
      `SELECT COUNT(*) as n FROM games g
       LEFT JOIN player_stats ps ON ps.game_id = g.game_id
       WHERE ps.game_id IS NULL`,
    )
    .get() as { n: number };

  if (staleGames.n === 0) {
    setSetting("augment_slots", String(AUGMENT_SLOTS));
    return 0;
  }

  const games = db
    .prepare(`
      SELECT g.game_id, g.puuid, g.game_duration,
             ps.champion_id, ps.kills, ps.deaths, ps.assists
      FROM games g
      LEFT JOIN player_stats ps ON g.game_id = ps.game_id
    `)
    .all() as {
    game_id: number;
    puuid: string;
    game_duration: number;
    champion_id: number | null;
    kills: number | null;
    deaths: number | null;
    assists: number | null;
  }[];

  const participants = groupByGame(
    db
      .prepare(`
        SELECT game_id, participant_id, puuid, champion_id, win, kills, deaths, assists,
               double_kills, triple_kills, quadra_kills, penta_kills, total_damage_dealt,
               total_damage_taken, gold_earned, total_heal, early_surrender, largest_killing_spree,
               total_damage_dealt_all, true_damage_dealt, cs, largest_critical_strike, spell1, spell2,
               item0, item1, item2, item3, item4, item5, item6
        FROM match_participants
      `)
      .all() as (ScoreRow & {
      game_id: number;
      early_surrender: number;
      largest_killing_spree: number;
      total_damage_dealt_all: number;
      true_damage_dealt: number;
      largest_critical_strike: number;
      cs: number;
      spell1: number | null;
      spell2: number | null;
      item0: number | null;
      item1: number | null;
      item2: number | null;
      item3: number | null;
      item4: number | null;
      item5: number | null;
      item6: number | null;
    })[],
  );

  const augmentsByGame = groupByGame(
    db
      .prepare("SELECT game_id, participant_id, slot, augment_id FROM match_participant_augments")
      .all() as {
      game_id: number;
      participant_id: number;
      slot: number;
      augment_id: number;
    }[],
  );

  const upsertStats = db.prepare(`
    INSERT OR REPLACE INTO player_stats (
      game_id, champion_id, win, kills, deaths, assists,
      double_kills, triple_kills, quadra_kills, penta_kills,
      total_damage_dealt, total_damage_taken, gold_earned, total_heal,
      largest_killing_spree,
      total_damage_dealt_all, true_damage_dealt, cs, largest_critical_strike,
      spell1, spell2,
      item0, item1, item2, item3, item4, item5, item6
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateRemake = db.prepare("UPDATE games SET is_remake = ? WHERE game_id = ?");
  const deleteAugments = db.prepare("DELETE FROM game_augments WHERE game_id = ?");
  const insertAugment = db.prepare(
    "INSERT OR IGNORE INTO game_augments (game_id, slot, augment_id) VALUES (?, ?, ?)",
  );
  const rebuilt: number[] = [];
  const tx = db.transaction(() => {
    for (const row of games) {
      const rows = participants.get(row.game_id);
      if (!rows || rows.length === 0) continue;

      let owner = row.puuid ? rows.find((p) => p.puuid === row.puuid) : undefined;
      // Owner puuid unknown (old imports): fall back to matching the stored
      // stats row, same as the puuid backfill migration.
      if (!owner && row.champion_id != null) {
        owner = rows.find(
          (p) =>
            p.champion_id === row.champion_id &&
            p.kills === row.kills &&
            p.deaths === row.deaths &&
            p.assists === row.assists,
        );
      }
      if (!owner) continue;

      // Writing is_remake fires trg_games_denorm_participants, which carries
      // the new value down to the participant rows.
      const isRemake = detectRemake(row.game_duration, rows) ? 1 : 0;
      updateRemake.run(isRemake, row.game_id);
      upsertStats.run(
        row.game_id,
        owner.champion_id,
        owner.win,
        owner.kills,
        owner.deaths,
        owner.assists,
        owner.double_kills,
        owner.triple_kills,
        owner.quadra_kills,
        owner.penta_kills,
        owner.total_damage_dealt,
        owner.total_damage_taken,
        owner.gold_earned,
        owner.total_heal,
        owner.largest_killing_spree,
        owner.total_damage_dealt_all,
        owner.true_damage_dealt,
        owner.cs,
        owner.largest_critical_strike,
        owner.spell1,
        owner.spell2,
        owner.item0,
        owner.item1,
        owner.item2,
        owner.item3,
        owner.item4,
        owner.item5,
        owner.item6,
      );

      deleteAugments.run(row.game_id);
      for (const aug of augmentsByGame.get(row.game_id) ?? []) {
        if (aug.participant_id === owner.participant_id) {
          insertAugment.run(row.game_id, aug.slot, aug.augment_id);
        }
      }
      rebuilt.push(row.game_id);
    }
    if (rebuilt.length) backfillScores(rebuilt);
  });
  tx();

  // Stamp the startup-backfill keys — the rebuild just did their work
  setSetting("score_formula_version", scoreFormulaKey());
  setSetting("augment_slots", String(AUGMENT_SLOTS));
  return rebuilt.length;
}

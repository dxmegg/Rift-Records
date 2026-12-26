import { db } from "../db";
import { applyQueueFilter, EXCLUDED_STATS_SQL, statsSource } from "./filters";
import { cachedQuery, DEFAULT_TTL_MS } from "./cache";
import type { AchievementTotals } from "../../shared/api";

// Lifetime numbers the Achievements tab grades against its tier thresholds. `without` leaves one
// game out: for the newest game that is how things stood before it.
export function getAchievementTotals(
  queue?: number,
  account?: string,
  without?: number,
): AchievementTotals {
  return cachedQuery("getAchievementTotals", [queue, account, without], DEFAULT_TTL_MS, () => {
    const source = statsSource(account);
    // Custom and practice games would hand out achievements for free
    const where = [
      "g.is_remake = 0",
      `g.queue_id NOT IN (${EXCLUDED_STATS_SQL})`,
      source.accountFilter,
    ];
    const params: unknown[] = account && account !== "all" ? [account] : [];
    applyQueueFilter(where, params, queue);
    if (without !== undefined) {
      where.push("g.game_id <> ?");
      params.push(without);
    }
    const from = `FROM games g JOIN ${source.table} ps ON ps.game_id = g.game_id
      WHERE ${where.join(" AND ")}`;

    const totals = db
      .prepare(
        `SELECT
           COUNT(*) AS games,
           TOTAL(ps.win) AS wins,
           TOTAL(ps.kills) AS kills,
           TOTAL(ps.assists) AS assists,
           TOTAL(ps.deaths) AS deaths,
           TOTAL(ps.total_damage_dealt) AS damage,
           TOTAL(ps.total_damage_taken) AS damageTaken,
           TOTAL(ps.total_heal) AS healing,
           TOTAL(ps.gold_earned) AS gold,
           TOTAL(ps.cs) AS cs,
           TOTAL(g.game_duration) / 3600.0 AS hours,
           TOTAL(ps.double_kills) AS doubles,
           TOTAL(ps.triple_kills) AS triples,
           TOTAL(ps.quadra_kills) AS quadras,
           TOTAL(ps.penta_kills) AS pentas,
           COUNT(DISTINCT ps.champion_id) AS champions,
           COUNT(DISTINCT CASE WHEN ps.win = 1 THEN ps.champion_id END) AS championsWon,
           MAX(ps.kills) AS bestKills,
           MAX(ps.assists) AS bestAssists,
           MAX(ps.total_damage_dealt) AS bestDamage,
           MAX(ps.largest_killing_spree) AS bestSpree,
           MAX(ps.largest_critical_strike) AS bestCrit,
           TOTAL(ps.win = 1 AND ps.deaths = 0) AS deathlessWins,
           TOTAL(ps.score >= 90) AS greatScores,
           TOTAL(ps.score_badge = 'MVP') AS mvps,
           TOTAL(g.favorite) AS favorites,
           TOTAL(ps.true_damage_dealt) AS trueDamage,
           COUNT(DISTINCT CASE WHEN ps.penta_kills > 0 THEN ps.champion_id END) AS pentaChampions,
           TOTAL(ps.kills >= 20) AS rampageGames,
           TOTAL(ps.win = 1 AND g.game_duration < 780) AS quickWins,
           TOTAL(ps.win = 1 AND g.game_duration >= 1200) AS longWins,
           TOTAL(ps.assists >= 30) AS assistGames,
           TOTAL(ps.kills + ps.assists >= 10 * MAX(ps.deaths, 1)) AS kdaGames,
           MAX(ps.total_heal) AS bestHealing,
           MAX(ps.total_damage_taken) AS bestDamageTaken,
           MAX(ps.gold_earned) AS bestGold,
           MAX(g.game_duration) / 60 AS longestGame,
           TOTAL(ps.kills + ps.assists) AS takedowns,
           TOTAL(ps.win = 0) AS losses,
           TOTAL(ps.total_damage_dealt_all) AS totalDamage,
           TOTAL(ps.largest_killing_spree >= 8) AS legendaryGames,
           TOTAL(ps.total_damage_dealt >= 50000) AS heavyDamageGames,
           TOTAL(ps.total_damage_taken >= 40000) AS tankGames,
           TOTAL(ps.deaths = 0) AS deathlessGames,
           TOTAL(ps.deaths >= 15) AS feedingGames,
           TOTAL(CAST(strftime('%H', g.game_creation / 1000, 'unixepoch', 'localtime') AS INTEGER) <= 4)
             AS nightGames,
           TOTAL(strftime('%w', g.game_creation / 1000, 'unixepoch', 'localtime') IN ('0', '6'))
             AS weekendGames,
           MAX(ps.kills + ps.assists) AS bestTakedowns,
           CAST(MAX(ps.total_damage_dealt * 60.0 / NULLIF(g.game_duration, 0)) AS INTEGER) AS bestDpm,
           COUNT(DISTINCT CASE WHEN ps.quadra_kills > 0 THEN ps.champion_id END) AS quadraChampions,
           COUNT(DISTINCT CASE WHEN ps.score_badge = 'MVP' THEN ps.champion_id END) AS mvpChampions
         ${from}`,
      )
      .get(...params) as Record<string, number | null>;

    let streak = 0;
    let bestStreak = 0;
    const results = db
      .prepare(`SELECT ps.win AS win ${from} ORDER BY g.game_creation`)
      .all(...params) as { win: number }[];
    for (const { win } of results) {
      streak = win ? streak + 1 : 0;
      bestStreak = Math.max(bestStreak, streak);
    }

    const mains = db
      .prepare(`SELECT COUNT(*) AS games ${from} GROUP BY ps.champion_id ORDER BY games DESC`)
      .all(...params) as { games: number }[];

    // Same augment sources as the Augments page: the local player's own picks, or a saved account's
    const augmentSource = account
      ? `SELECT COUNT(DISTINCT mpa.augment_id) AS n FROM match_participant_augments mpa
         JOIN ${source.table} ps ON ps.game_id = mpa.game_id
         JOIN match_participants mp ON mp.game_id = mpa.game_id
          AND mp.participant_id = mpa.participant_id AND mp.puuid = ps.puuid
         JOIN games g ON g.game_id = mpa.game_id`
      : `SELECT COUNT(DISTINCT ga.augment_id) AS n FROM game_augments ga
         JOIN ${source.table} ps ON ps.game_id = ga.game_id
         JOIN games g ON g.game_id = ga.game_id`;
    const augments = db.prepare(`${augmentSource} WHERE ${where.join(" AND ")}`).get(...params) as {
      n: number;
    };

    const days = db
      .prepare(
        `SELECT COUNT(*) AS daysPlayed, MAX(n) AS bestDay FROM (
           SELECT COUNT(DISTINCT g.game_id) AS n ${from}
           GROUP BY date(g.game_creation / 1000, 'unixepoch', 'localtime')) LIMIT 1`,
      )
      .get(...params) as Record<string, number | null>;

    // The owner's full row; games saved without participants add nothing here
    const own = `FROM games g JOIN ${source.table} ps ON ps.game_id = g.game_id
      JOIN match_participants mp ON mp.game_id = g.game_id
       AND mp.puuid = ${account ? "ps.puuid" : "g.puuid"}`;
    // The owner's team (Arena: subteam). A lone saved row is no team, so it must not count
    const team = `FROM match_participants t WHERE t.game_id = mp.game_id
      AND t.team_id = mp.team_id AND t.player_subteam_id IS mp.player_subteam_id`;
    const detail = db
      .prepare(
        `SELECT
           TOTAL(mp.turret_kills) AS turretKills,
           TOTAL(mp.damage_to_turrets) AS turretDamage,
           TOTAL(mp.inhibitor_kills) AS inhibitorKills,
           TOTAL(mp.first_tower_kill) AS firstTowers,
           TOTAL(mp.first_blood_kill) AS firstBloods,
           TOTAL(mp.time_cc_others) AS ccTime,
           TOTAL(mp.damage_self_mitigated) AS mitigated,
           TOTAL(mp.physical_damage_dealt) AS physicalDamage,
           TOTAL(mp.magic_damage_dealt) AS magicDamage,
           TOTAL(mp.killing_sprees) AS killingSprees,
           TOTAL(mp.spell1_casts) + TOTAL(mp.spell2_casts)
             + TOTAL(mp.spell3_casts) + TOTAL(mp.spell4_casts) AS spellCasts,
           TOTAL(mp.gold_spent) AS goldSpent,
           MAX(mp.longest_alive) AS longestAlive,
           MAX(mp.time_cc_others) AS bestCcTime,
           TOTAL(mp.enemy_missing_pings) + TOTAL(mp.danger_pings) + TOTAL(mp.on_my_way_pings)
             + TOTAL(mp.assist_me_pings) + TOTAL(mp.get_back_pings)
             + TOTAL(mp.vision_cleared_pings) + TOTAL(mp.need_vision_pings)
             + TOTAL(mp.push_pings) + TOTAL(mp.all_in_pings) + TOTAL(mp.basic_pings)
             + TOTAL(mp.command_pings) AS pings,
           TOTAL(mp.damage_to_objectives) AS objectiveDamage,
           TOTAL(mp.physical_damage_taken) AS physicalTaken,
           TOTAL(mp.magic_damage_taken) AS magicTaken,
           TOTAL(mp.true_damage_taken) AS trueTaken,
           TOTAL(mp.total_heal_on_teammates) AS allyHealing,
           TOTAL(mp.total_damage_shielded_on_teammates) AS allyShielding,
           TOTAL(mp.total_cc_dealt) AS ccDealt,
           TOTAL(mp.summoner1_casts) + TOTAL(mp.summoner2_casts) AS summonerCasts,
           TOTAL(mp.spell4_casts) AS ultCasts,
           TOTAL(mp.first_blood_assist) AS firstBloodAssists,
           TOTAL(mp.on_my_way_pings) AS onMyWayPings,
           MAX(mp.damage_self_mitigated) AS bestMitigated,
           MAX(mp.damage_to_turrets) AS bestTurretDamage,
           MAX(IFNULL(mp.spell1_casts, 0) + IFNULL(mp.spell2_casts, 0)
             + IFNULL(mp.spell3_casts, 0) + IFNULL(mp.spell4_casts, 0)) AS bestSpellCasts,
           TOTAL((SELECT COUNT(*) BETWEEN 2 AND 5 AND SUM(t.total_damage_dealt) > 0
             AND mp.total_damage_dealt * 10 >= SUM(t.total_damage_dealt) * 3 ${team})) AS carryGames,
           TOTAL((SELECT COUNT(*) BETWEEN 2 AND 5 AND SUM(t.kills) > 0
             AND (mp.kills + mp.assists) * 10 >= SUM(t.kills) * 8 ${team})) AS bloodyGames
         ${own} WHERE ${where.join(" AND ")} LIMIT 1`,
      )
      .get(...params) as Record<string, number | null>;

    const challenges = db
      .prepare(
        `SELECT c.challenge_key AS key, TOTAL(c.value) AS total ${own}
         JOIN match_participant_challenges c
           ON c.game_id = mp.game_id AND c.participant_id = mp.participant_id
         WHERE ${where.join(" AND ")} AND c.challenge_key IN
           ('skillshotsHit', 'skillshotsDodged', 'snowballsHit', 'soloKills',
            'enemyChampionImmobilizations', 'saveAllyFromDeath')
         GROUP BY c.challenge_key LIMIT 6`,
      )
      .all(...params) as { key: string; total: number }[];

    return {
      skillshotsHit: 0,
      skillshotsDodged: 0,
      snowballsHit: 0,
      soloKills: 0,
      enemyChampionImmobilizations: 0,
      saveAllyFromDeath: 0,
      ...Object.fromEntries(challenges.map((row) => [row.key, row.total])),
      ...Object.fromEntries(
        Object.entries({ ...days, ...detail }).map(([key, value]) => [key, value ?? 0]),
      ),
      augmentsPicked: augments.n,
      ...Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value ?? 0])),
      bestStreak,
      mainGames: mains[0]?.games ?? 0,
      masteredChampions: mains.filter((row) => row.games >= 10).length,
    } as AchievementTotals;
  });
}

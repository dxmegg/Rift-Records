// Which games go to the online ranking, and what each upload holds
import { LADDER_PLATFORMS, type LadderResult } from "../../shared/ladder";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_ARAM } from "../../shared/queues";
import { db } from "../db";
import { HAS_FULL_DATA } from "./timeline";

// A sent game is never sent again, so it waits this long for its full stats before going as it is
const FULL_DATA_WAIT_MS = 24 * 60 * 60 * 1000;

// Exactly the fields of the server's MatchSchema (rift-ladder/src/schema.ts): it refuses unknown ones
export interface LadderMatch {
  platform: string;
  gameId: number;
  queueId: number;
  gameCreation: number;
  gameDuration: number;
  gameVersion: string;
  participants: Record<string, string | number | boolean | null>[];
}

// Ten named players with League client ids (36 characters). A game can also hold 78-character Riot
// API ids; sending those would split players in two, so it waits until it has the client's.
const SENDABLE = `(SELECT COUNT(*) = 10
     AND SUM(LENGTH(p.puuid) = 36 AND COALESCE(p.game_name, '') <> '') = 10
    FROM match_participants p WHERE p.game_id = g.game_id)`;

// The account's own participant. games.puuid may be the id of an older summoner row for the same
// account (see upsertSummoner), so the Riot ID is the second way to find it.
const UPLOADER = `COALESCE(
    (SELECT p.puuid FROM match_participants p
      WHERE p.game_id = g.game_id AND p.puuid = g.puuid
      LIMIT 1),
    (SELECT p.puuid FROM match_participants p
      WHERE p.game_id = g.game_id
        AND LOWER(TRIM(p.game_name)) = LOWER(TRIM(s.game_name))
        AND LOWER(TRIM(p.tag_line)) = LOWER(TRIM(s.tag_line))
      LIMIT 1))`;

// An account switched off in Settings sends nothing. Its other summoner rows share the Riot ID, and
// hiding any of them counts.
// Nor does a game a hidden account only played in
const SHOWN = `NOT EXISTS (SELECT 1 FROM summoner h
    WHERE h.puuid NOT IN (SELECT puuid FROM visible_summoner)
      AND (h.puuid = s.puuid
        OR (LOWER(TRIM(h.game_name)) = LOWER(TRIM(s.game_name))
          AND LOWER(TRIM(h.tag_line)) = LOWER(TRIM(s.tag_line)))
        OR EXISTS (SELECT 1 FROM match_participants p
          WHERE p.game_id = g.game_id
            AND (p.puuid = h.puuid
              OR (LOWER(TRIM(p.game_name)) = LOWER(TRIM(h.game_name))
                AND LOWER(TRIM(p.tag_line)) = LOWER(TRIM(h.tag_line)))))))`;

// Only games the League client reported. aramSince: left out, no ARAM game is pending
export function pendingLadderGames(since: number, limit: number, aramSince = Infinity): number[] {
  const rows = db
    .prepare(
      `SELECT g.game_id AS gameId
         FROM games g
         JOIN summoner s ON s.puuid = g.puuid
        WHERE g.queue_id IN (${[...MAYHEM_QUEUE_IDS, QUEUE_ID_ARAM].join(",")})
          AND g.is_remake = 0 AND g.source = 'lcu' AND g.puuid <> ''
          AND g.game_version <> ''
          AND ${SENDABLE} AND ${SHOWN} AND ${UPLOADER} IS NOT NULL
          AND LOWER(s.platform) IN (${LADDER_PLATFORMS.map((p) => `'${p}'`).join(",")})
          AND g.game_creation >= ?
          AND (g.queue_id <> ${QUEUE_ID_ARAM} OR g.game_creation >= ?)
          AND (g.game_creation < ? OR ${HAS_FULL_DATA})
          AND NOT EXISTS (SELECT 1 FROM ladder_uploads u WHERE u.game_id = g.game_id)
        ORDER BY g.game_creation
        LIMIT ?`,
    )
    .all(since, aramSince, Date.now() - FULL_DATA_WAIT_MS, limit) as { gameId: number }[];
  return rows.map((row) => row.gameId);
}

// Null when the game is not sendable (see pendingLadderGames) or is gone
export function ladderMatch(gameId: number): { uploaderPuuid: string; match: LadderMatch } | null {
  const game = db
    .prepare(
      `SELECT ${UPLOADER} AS uploaderPuuid, LOWER(s.platform) AS platform, g.queue_id AS queueId,
              g.game_creation AS gameCreation, g.game_duration AS gameDuration,
              COALESCE(g.game_version, '') AS gameVersion
         FROM games g
         JOIN summoner s ON s.puuid = g.puuid
        WHERE g.game_id = ? AND ${SENDABLE} AND ${SHOWN}
        LIMIT 1`,
    )
    .get(gameId) as
    | (Omit<LadderMatch, "gameId" | "participants"> & { uploaderPuuid: string | null })
    | undefined;
  if (!game?.uploaderPuuid) return null;
  const rows = db
    .prepare(
      `SELECT participant_id AS participantId, puuid, game_name AS gameName,
              COALESCE(tag_line, '') AS tagLine, COALESCE(profile_icon, 0) AS profileIcon,
              champion_id AS championId, team_id AS teamId, win, kills, deaths, assists,
              double_kills AS doubleKills, triple_kills AS tripleKills,
              quadra_kills AS quadraKills, penta_kills AS pentaKills,
              total_damage_dealt AS damageDealtToChampions, total_damage_taken AS damageTaken,
              total_heal AS totalHeal, total_heal_on_teammates AS totalHealOnTeammates,
              total_damage_shielded_on_teammates AS totalDamageShieldedOnTeammates,
              damage_self_mitigated AS damageSelfMitigated,
              damage_to_turrets AS damageDealtToTurrets, gold_earned AS goldEarned, cs,
              time_cc_others AS timeCCingOthers,
              COALESCE(item0, 0) AS item0, COALESCE(item1, 0) AS item1,
              COALESCE(item2, 0) AS item2, COALESCE(item3, 0) AS item3,
              COALESCE(item4, 0) AS item4, COALESCE(item5, 0) AS item5,
              COALESCE(item6, 0) AS item6,
              COALESCE(spell1, 0) AS spell1, COALESCE(spell2, 0) AS spell2
         FROM match_participants
        WHERE game_id = ?
        ORDER BY participant_id
        LIMIT 10`,
    )
    .all(gameId) as (Record<string, string | number | null> & { participantId: number })[];
  const augments = db
    .prepare(
      `SELECT participant_id AS participantId, slot, augment_id AS augmentId
         FROM match_participant_augments
        WHERE game_id = ?
        LIMIT 100`,
    )
    .all(gameId) as { participantId: number; slot: number; augmentId: number }[];
  const participants = rows.map(({ participantId, ...row }) => {
    const sent: LadderMatch["participants"][number] = { ...row, win: row.win === 1 };
    for (let slot = 1; slot <= 6; slot++) {
      const taken = augments.find((a) => a.participantId === participantId && a.slot === slot);
      sent[`playerAugment${slot}`] = taken?.augmentId ?? 0;
    }
    return sent;
  });
  const { uploaderPuuid, ...match } = game;
  return { uploaderPuuid, match: { ...match, gameId, participants } };
}

export function markLadderUpload(gameId: number, result: LadderResult): void {
  db.prepare(
    "INSERT OR REPLACE INTO ladder_uploads (game_id, done_at, result) VALUES (?, ?, ?)",
  ).run(gameId, Date.now(), result);
}

// Which games go to the online ranking, and what each upload holds
import { LADDER_PLATFORMS, LADDER_RECORD_STATS, type LadderResult } from "../../shared/ladder";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_ARAM } from "../../shared/queues";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { getSetting, setSetting } from "./settings";
import { damageToAll } from "../../shared/match-extras";
import { pentakillMs } from "../../shared/match-insights";
import { db } from "../db";
import { goldSwingsOf } from "./gold-swings";
import { getGameExtra } from "./live-stats";
import { HAS_FULL_DATA } from "./timeline";
import { extractRunes } from "./payload-parse";

type RuneSetup = {
  primaryStyle: number;
  secondaryStyle: number;
  runes: number[];
  shards?: number[];
};

function readRuneSetup(player: unknown): RuneSetup | undefined {
  try {
    const { runeIds, primaryStyle, secondaryStyle, statShardIds } = extractRunes(player);
    if (!primaryStyle || !secondaryStyle || primaryStyle === secondaryStyle) return;
    if (runeIds.length !== 8 || runeIds[0] !== primaryStyle || runeIds[5] !== secondaryStyle)
      return;
    const runes = [...runeIds.slice(1, 5), ...runeIds.slice(6)];
    const validId = (id: number) => Number.isSafeInteger(id) && id > 0 && id <= 100_000;
    if (![primaryStyle, secondaryStyle, ...runes].every(validId) || new Set(runes).size !== 6)
      return;
    return {
      primaryStyle,
      secondaryStyle,
      runes,
      ...(statShardIds.length === 3 && statShardIds.every(validId) ? { shards: statShardIds } : {}),
    };
  } catch {
    // A malformed perks block does not make the rest of the match unusable.
    return undefined;
  }
}

type LadderRosterRow = Record<string, string | number | null> & { participantId: number };

function fullRuneSetups(gameId: number, platform: string, roster: LadderRosterRow[]) {
  type Summary = {
    participants?: {
      puuid?: string;
      participantId?: number;
      teamId?: number;
      championId?: number;
    }[];
  };
  const setups = new Map<string, RuneSetup>();
  for (const kind of ["sgp_summary", "match_v5"]) {
    try {
      const payload = getGameExtra(gameId, kind) as
        | (Summary & { info?: Summary; metadata?: { matchId?: string } })
        | null;
      const players = (payload?.info ?? payload)?.participants;
      if (!Array.isArray(players)) continue;
      if (
        kind === "match_v5" &&
        payload?.metadata?.matchId !== `${platform.toUpperCase()}_${gameId}`
      )
        continue;
      const bySlot = new Map(players.map((player) => [player?.participantId, player]));
      // Match-V5 can use different PUUIDs. Only fall back to slots when the platform, match
      // and the entire roster's team and champion assignments agree with the LCU game.
      const confirmedSlots =
        kind === "match_v5" &&
        players.length === 10 &&
        bySlot.size === 10 &&
        roster.every((row) => {
          const player = bySlot.get(row.participantId);
          return (
            player &&
            player.teamId === row.teamId &&
            player.championId === row.championId &&
            !roster.some((other) => other.puuid === player.puuid && other !== row)
          );
        });
      for (const row of roster) {
        if (typeof row.puuid !== "string" || setups.get(row.puuid)?.shards) continue;
        const player =
          players.find((candidate) => candidate?.puuid === row.puuid) ??
          (confirmedSlots ? bySlot.get(row.participantId) : undefined);
        const setup = readRuneSetup(player);
        if (setup && (setup.shards || !setups.has(row.puuid))) setups.set(row.puuid, setup);
      }
    } catch {
      // An unreadable enriched summary leaves the local match payload available.
    }
  }
  return setups;
}

// The score line goes out once. Old uploads can only be completed with record stats.
const FULL_DATA_WAIT_MS = 24 * 60 * 60 * 1000;
const peakKeys = LADDER_RECORD_STATS.filter((key) => key.startsWith("raw_")).map((key) =>
  key.slice(4),
);

// Exactly the fields of the server's MatchSchema (rift-ladder/src/schema.ts): it refuses unknown ones
export interface LadderMatch {
  platform: string;
  gameId: number;
  queueId: number;
  gameCreation: number;
  gameDuration: number;
  gameVersion: string;
  participants: (Record<
    string,
    string | number | boolean | null | Record<string, number> | RuneSetup
  > & {
    extra: Record<string, number>;
    runeSetup?: RuneSetup;
  })[];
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
const HIDDEN = "h.puuid NOT IN (SELECT puuid FROM visible_summoner)";
const SAME_ACCOUNT = `h.puuid = s.puuid
        OR (LOWER(TRIM(h.game_name)) = LOWER(TRIM(s.game_name))
          AND LOWER(TRIM(h.tag_line)) = LOWER(TRIM(s.tag_line)))`;

export function ladderLiveAccount(puuid: string): { platform: string | null } | undefined {
  return db
    .prepare(
      `SELECT LOWER(s.platform) AS platform FROM summoner s WHERE s.puuid = ?
         AND NOT EXISTS (SELECT 1 FROM summoner h WHERE ${HIDDEN} AND (${SAME_ACCOUNT}))
       LIMIT 1`,
    )
    .get(puuid) as { platform: string | null } | undefined;
}

// A finished game also stays private if a hidden account only played in it.
const SHOWN = `NOT EXISTS (SELECT 1 FROM summoner h
    WHERE ${HIDDEN}
      AND (${SAME_ACCOUNT}
        OR EXISTS (SELECT 1 FROM match_participants p
          WHERE p.game_id = g.game_id
            AND (p.puuid = h.puuid
              OR (LOWER(TRIM(p.game_name)) = LOWER(TRIM(h.game_name))
                AND LOWER(TRIM(p.tag_line)) = LOWER(TRIM(h.tag_line)))))))`;

const ELIGIBLE = `g.queue_id IN (${[...MAYHEM_QUEUE_IDS, QUEUE_ID_ARAM].join(",")})
  AND g.is_remake = 0 AND g.source = 'lcu' AND g.puuid <> '' AND g.game_version <> ''
  AND ${SENDABLE} AND ${SHOWN} AND ${UPLOADER} IS NOT NULL
  AND LOWER(s.platform) IN (${LADDER_PLATFORMS.map((p) => `'${p}'`).join(",")})
  AND g.game_creation >= ?
  AND (g.queue_id <> ${QUEUE_ID_ARAM} OR g.game_creation >= ?)
  AND (g.game_creation < ? OR ${HAS_FULL_DATA})`;

// Only games the League client reported. aramSince: left out, no ARAM game is pending
export function pendingLadderGames(
  since: number,
  limit: number,
  aramSince = Infinity,
  recordsOnly = false,
  includeRuneBackfill = false,
  newestFirst = false,
): number[] {
  // Only the original sender may complete a game. Imported, rejected and duplicate games stay out.
  const pending = recordsOnly
    ? `EXISTS (SELECT 1 FROM ladder_uploads u WHERE u.game_id = g.game_id AND (u.result = 'created'
         ${
           includeRuneBackfill
             ? `OR (g.queue_id = ${QUEUE_ID_ARAM} AND (u.result = 'recorded'
           OR (u.result = 'recorded-runes' AND EXISTS (SELECT 1 FROM post_game_data p
             WHERE p.game_id = g.game_id AND p.kind IN ('sgp_summary', 'match_v5')
               AND p.recorded_at >= u.done_at))))`
             : ""
         }))`
    : "NOT EXISTS (SELECT 1 FROM ladder_uploads u WHERE u.game_id = g.game_id)";
  const rows = db
    .prepare(
      `SELECT g.game_id AS gameId
         FROM games g
         JOIN summoner s ON s.puuid = g.puuid
        WHERE ${ELIGIBLE}
          AND ${pending}
        ORDER BY ${newestFirst ? "g.game_creation DESC, g.game_id DESC" : "g.game_creation"}
        LIMIT ?`,
    )
    .all(since, aramSince, Date.now() - FULL_DATA_WAIT_MS, limit) as { gameId: number }[];
  return rows.map((row) => row.gameId);
}

const PINGS = [
  "enemy_missing",
  "danger",
  "on_my_way",
  "assist_me",
  "get_back",
  "vision_cleared",
  "need_vision",
  "push",
  "all_in",
  "basic",
  "command",
];
const sum = (columns: string[]) => columns.map((c) => `IFNULL(mp.${c}, 0)`).join(" + ");
const challenge = (key: string, name: string) =>
  `(SELECT c.value FROM match_participant_challenges c WHERE c.game_id = mp.game_id
     AND c.participant_id = mp.participant_id AND c.challenge_key = '${key}') AS ${name}`;

// The stats of the server's record list beyond the score line (EXTRA_STATS and RAW_STATS in
// rift-ladder/src/schema.ts). A 0 or a missing value sets no record, so it is left out.
function recordExtras(gameId: number, uploaderPuuid: string, includeRunes: boolean) {
  const rows = db
    .prepare(
      `SELECT mp.participant_id AS participantId, mp.puuid, mp.win, mp.penta_kills AS pentaKills,
              mp.pentakill_time AS fastestPentakill,
              mp.largest_killing_spree AS killingSpree, mp.longest_alive AS longestAlive,
              mp.total_damage_dealt_all AS totalDamage, mp.true_damage_dealt AS trueDamage,
              mp.largest_critical_strike AS criticalStrike,
              mp.physical_damage_dealt AS physicalDamage, mp.magic_damage_dealt AS magicDamage,
              mp.physical_damage_taken AS physicalTaken, mp.magic_damage_taken AS magicTaken,
              mp.true_damage_taken AS trueTaken, mp.gold_spent AS goldSpent,
              mp.damage_to_objectives AS objectiveDamage, mp.turret_kills AS turretKills,
              mp.total_cc_dealt AS ccDealt,
              ${sum([1, 2, 3, 4].map((n) => `spell${n}_casts`))} AS spellCasts,
              ${sum(["summoner1_casts", "summoner2_casts"])} AS summonerCasts,
              ${sum(PINGS.map((ping) => `${ping}_pings`))} AS pings,
              ${challenge("soloKills", "soloKills")},
              ${challenge("saveAllyFromDeath", "saves")},
              ${challenge("skillshotsHit", "skillshotsHit")},
              ${challenge("skillshotsDodged", "skillshotsDodged")},
              ${challenge("snowballsHit", "snowballsHit")},
              (SELECT MAX(e.shutdown_bounty) FROM match_timeline_events e
                WHERE e.game_id = mp.game_id AND e.event_type = 'CHAMPION_KILL'
                  AND e.killer_id = mp.participant_id) AS shutdown
         FROM match_participants mp
        WHERE mp.game_id = ?
        LIMIT 10`,
    )
    .all(gameId) as (Record<string, number | null> & { participantId: number; puuid: string })[];
  const comeback = goldSwingsOf([gameId]).get(gameId) ?? 0;
  const raw = db
    .prepare("SELECT raw_gz FROM games WHERE game_id = ? LIMIT 1")
    .pluck()
    .get(gameId) as Buffer | null | undefined;
  let payload: unknown = null;
  try {
    if (raw) payload = JSON.parse(zlib.gunzipSync(raw).toString("utf8"));
  } catch {
    // An unreadable payload leaves the raw record fields unavailable.
  }
  type RawStats = Record<string, unknown>;
  type RawPlayer = RawStats & { participantId?: number; stats?: RawStats };
  type RawMatch = {
    participants?: RawPlayer[];
    gameStartTimestamp?: number;
    gameEndTimestamp?: number;
  };
  const match = payload as (RawMatch & { info?: RawMatch }) | null;
  const { participants, gameStartTimestamp, gameEndTimestamp } = match?.info ?? match ?? {};
  const rawPlayers = Array.isArray(participants) ? participants : [];
  const runeSetups = new Map<number, RuneSetup>();
  if (includeRunes) {
    for (const [index, player] of rawPlayers.entries()) {
      const setup = readRuneSetup(player);
      if (setup) runeSetups.set(player.participantId ?? index + 1, setup);
    }
  }
  const hasNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value);
  // Bit order matches the Ladder worker's record coverage contract.
  const fields = [
    "kills",
    "deaths",
    "assists",
    "doubleKills",
    "tripleKills",
    "quadraKills",
    "pentaKills",
    "totalDamageDealtToChampions",
    "totalDamageTaken",
    "totalHeal",
    "goldEarned",
    "farm",
    "damageDealtToTurrets",
    "damageSelfMitigated",
    "totalHealOnTeammates",
    "totalDamageShieldedOnTeammates",
    "timeCCingOthers",
  ];
  const missingCore = fields.reduce((mask, key, index) => {
    const complete =
      rawPlayers.length === 10 &&
      rawPlayers.every((entry) => {
        if (!entry) return false;
        const stats = entry.stats ?? entry;
        if (key === "farm") {
          return (
            hasNumber(stats.totalCreepScore) ||
            (hasNumber(stats.totalMinionsKilled ?? entry.totalMinionsKilled) &&
              hasNumber(stats.neutralMinionsKilled ?? entry.neutralMinionsKilled))
          );
        }
        if (key === "totalHealOnTeammates") {
          return hasNumber(
            stats.totalHealsOnTeammates ??
              stats.totalHealOnTeammates ??
              entry.totalHealsOnTeammates ??
              entry.totalHealOnTeammates,
          );
        }
        return hasNumber(stats[key] ?? entry[key]);
      });
    return complete ? mask : mask | (1 << index);
  }, 0);
  // Whole days and seconds within the day fit older Workers' record field limit.
  const dayMs = 86_400_000;
  const timing: Record<string, number> =
    typeof gameStartTimestamp === "number" &&
    typeof gameEndTimestamp === "number" &&
    Number.isSafeInteger(gameStartTimestamp) &&
    Number.isSafeInteger(gameEndTimestamp) &&
    gameStartTimestamp >= Date.UTC(2024, 0, 1) &&
    gameEndTimestamp > gameStartTimestamp
      ? {
          gameStartDay: Math.floor(gameStartTimestamp / dayMs),
          gameStartSeconds: (gameStartTimestamp % dayMs) / 1000,
          gameEndDay: Math.floor(gameEndTimestamp / dayMs),
          gameEndSeconds: (gameEndTimestamp % dayMs) / 1000,
        }
      : {};
  const kills = db.prepare(
    `SELECT timestamp_ms, victim_id FROM match_timeline_events
      WHERE game_id = ? AND event_type = 'CHAMPION_KILL' AND killer_id = ?
      ORDER BY timestamp_ms LIMIT 200`,
  );
  // The recorder can use the saved account id while the roster uses the client id.
  const peaks = db
    .prepare(
      `SELECT p.stat, MAX(p.peak) AS peak FROM live_stat_peaks p
         JOIN games g ON g.game_id = p.game_id
        WHERE p.game_id = ? AND p.puuid IN (?, g.puuid)
          AND p.stat IN (${peakKeys.map(() => "?").join(",")})
        GROUP BY p.stat LIMIT ${peakKeys.length}`,
    )
    .all(gameId, uploaderPuuid, ...peakKeys) as { stat: string; peak: number }[];
  const extras = new Map(
    rows.map(({ participantId, puuid, win, pentaKills, ...stats }) => {
      if (stats.fastestPentakill == null && pentaKills) {
        const ms = pentakillMs(
          kills.all(gameId, participantId) as Parameters<typeof pentakillMs>[0],
        );
        stats.fastestPentakill = ms == null ? null : Math.round(ms / 1000);
      }
      const all = damageToAll(payload, participantId);
      const values: Record<string, number | null | undefined> = {
        ...stats,
        comeback: win ? comeback : 0,
        physicalDamageAll: all?.[0],
        magicDamageAll: all?.[1],
        trueDamageAll: all?.[2],
        ...(puuid === uploaderPuuid &&
          Object.fromEntries(peaks.map(({ stat, peak }) => [`raw_${stat}`, peak]))),
      };
      // The server drops the whole block over one value out of range
      const kept = Object.entries(values).filter(
        (e): e is [string, number] => typeof e[1] === "number" && e[1] > 0 && e[1] <= 10_000_000,
      );
      const source = rawPlayers.find(
        (entry, index) => (entry?.participantId ?? index + 1) === participantId,
      );
      const { firstBloodKill, turretKills } = source?.stats ?? source ?? {};
      return [
        participantId,
        {
          ...Object.fromEntries(kept),
          ...timing,
          ...(missingCore > 0 && { missingCore }),
          ...(typeof firstBloodKill === "boolean" && { firstBlood: Number(firstBloodKill) }),
          ...(typeof turretKills === "number" && Number.isInteger(turretKills) && turretKills >= 0
            ? { turrets: turretKills }
            : {}),
        },
      ];
    }),
  );
  return { extras, runeSetups };
}

// Null when the game is not sendable (see pendingLadderGames) or is gone
export function ladderMatch(
  gameId: number,
  includeRunes = true,
): { uploaderPuuid: string; match: LadderMatch } | null {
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
    .all(gameId) as LadderRosterRow[];
  const augments = db
    .prepare(
      `SELECT participant_id AS participantId, slot, augment_id AS augmentId
         FROM match_participant_augments
        WHERE game_id = ?
        LIMIT 100`,
    )
    .all(gameId) as { participantId: number; slot: number; augmentId: number }[];
  const sendRunes = includeRunes && game.queueId === QUEUE_ID_ARAM;
  const { extras, runeSetups } = recordExtras(gameId, game.uploaderPuuid, sendRunes);
  const fullRunes = sendRunes ? fullRuneSetups(gameId, game.platform, rows) : undefined;
  const participants = rows.map(({ participantId, ...row }) => {
    const sent: LadderMatch["participants"][number] = {
      ...row,
      win: row.win === 1,
      extra: extras.get(participantId) ?? {},
    };
    for (let slot = 1; slot <= 6; slot++) {
      const taken = augments.find((a) => a.participantId === participantId && a.slot === slot);
      sent[`playerAugment${slot}`] = taken?.augmentId ?? 0;
    }
    const enriched = typeof row.puuid === "string" ? fullRunes?.get(row.puuid) : undefined;
    const local = runeSetups.get(participantId);
    const runeSetup = enriched?.shards ? enriched : local?.shards ? local : (enriched ?? local);
    if (runeSetup) sent.runeSetup = runeSetup;
    return sent;
  });
  const { uploaderPuuid, ...match } = game;
  return { uploaderPuuid, match: { ...match, gameId, participants } };
}

export function ladderRecordPatch({
  uploaderPuuid,
  match,
}: NonNullable<ReturnType<typeof ladderMatch>>) {
  const { platform, gameId, participants } = match;
  return {
    platform,
    gameId,
    uploaderPuuid,
    participants: participants.map(({ puuid, extra, runeSetup }) => ({
      puuid,
      extra,
      ...(runeSetup && { runeSetup }),
    })),
  };
}

export function markLadderUpload(
  gameId: number,
  result: LadderResult | "recorded" | "recorded-runes",
  doneAt = Date.now(),
  receipt?: { requestId: string; result: "created" | "duplicate" },
): void {
  db.transaction(() => {
    db.prepare(
      `INSERT INTO ladder_uploads (game_id, done_at, result) VALUES (?, ?, ?)
       ON CONFLICT(game_id) DO UPDATE SET done_at = excluded.done_at, result = excluded.result`,
    ).run(gameId, doneAt, result);
    if (receipt) {
      db.prepare(
        `INSERT INTO ladder_upload_receipts (request_id, game_id, done_at, result)
         SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM games WHERE game_id = ?)
         ON CONFLICT(request_id) DO NOTHING`,
      ).run(receipt.requestId, gameId, Date.now(), receipt.result, gameId);
    }
  })();
}

// The first item-capable upload pass makes earlier timelines eligible once more.
const RAW_SOURCE_AT = `MAX(
  COALESCE((SELECT MAX(t.fetched_at, ?) FROM match_timeline_status t
            WHERE t.game_id = g.game_id AND t.raw_gz IS NOT NULL), 0),
  COALESCE((SELECT MAX(l.recorded_at) FROM live_game_data l WHERE l.game_id = g.game_id), 0)
)`;

const RAW_ROSTER = `(SELECT json_group_array(p.puuid ORDER BY p.participant_id)
  FROM match_participants p WHERE p.game_id = g.game_id)`;

export function freshLadderBatch(
  ids: readonly number[],
  since: number,
  aramSince: number,
  resendSince: number,
) {
  const rows = db
    .prepare(`
    SELECT g.game_id AS gameId, LOWER(s.platform) AS platform, ${UPLOADER} AS uploaderPuuid,
           g.game_version AS version, g.game_duration AS duration, ${RAW_SOURCE_AT} AS sourceAt,
           EXISTS (SELECT 1 FROM live_game_data l WHERE l.game_id = g.game_id) AS hasLive,
           ${RAW_ROSTER} AS roster
    FROM json_each(?) j CROSS JOIN games g ON g.game_id = j.value
    JOIN summoner s ON s.puuid = g.puuid
    WHERE ${ELIGIBLE}
      AND NOT EXISTS (SELECT 1 FROM ladder_uploads u WHERE u.game_id = g.game_id)
    LIMIT ?
  `)
    .all(
      resendSince,
      JSON.stringify(ids),
      since,
      aramSince,
      Date.now() - FULL_DATA_WAIT_MS,
      ids.length,
    ) as {
    gameId: number;
    platform: string;
    uploaderPuuid: string;
    version: string;
    duration: number;
    sourceAt: number;
    hasLive: 0 | 1;
    roster: string;
  }[];
  return new Map(rows.map((row) => [row.gameId, row]));
}

const RAW_UPLOADS = `
  FROM ladder_uploads u JOIN games g USING (game_id) JOIN summoner s ON s.puuid = g.puuid
  WHERE u.result IN ('created', 'recorded', 'recorded-runes')
    AND g.is_remake = 0 AND g.source = 'lcu'
    AND g.queue_id IN (${[...MAYHEM_QUEUE_IDS, QUEUE_ID_ARAM].join(",")})
    AND g.game_creation >= ? AND (g.queue_id <> ${QUEUE_ID_ARAM} OR g.game_creation >= ?)
    AND ${SHOWN} AND ${SENDABLE} AND ${UPLOADER} IS NOT NULL
    AND LOWER(s.platform) IN (${LADDER_PLATFORMS.map((platform) => `'${platform}'`).join(", ")})
`;

const RAW_SIGNATURE = `json_array(${UPLOADER}, LOWER(s.platform), g.game_version,
  g.game_duration, ${RAW_ROSTER}, ${RAW_SOURCE_AT})`;

function rawDenials() {
  const token = getSetting("ladder_token");
  const installation = token ? createHash("sha256").update(token).digest("hex") : null;
  let games: Record<string, string> = {};
  if (installation) {
    try {
      const saved = JSON.parse(getSetting("ladder_raw_denials") ?? "null");
      if (
        saved?.installation === installation &&
        saved.games &&
        typeof saved.games === "object" &&
        !Array.isArray(saved.games)
      ) {
        games = saved.games;
      }
    } catch {
      // A damaged retry setting must not stop uploads.
    }
  }
  return { installation, games };
}

export function markRawLadderDenied(gameId: number, signature: string): void {
  const denials = rawDenials();
  if (!denials.installation) return;
  denials.games[gameId] = signature;
  setSetting("ladder_raw_denials", JSON.stringify(denials));
}

export function pendingRawLadderGames(
  since: number,
  aramSince: number,
  attemptedBefore: number,
  itemsSince: number,
) {
  return db
    .prepare(`
    SELECT g.game_id AS gameId
    ${RAW_UPLOADS}
      AND u.raw_done_at < ${RAW_SOURCE_AT} AND u.raw_attempt_at <= ?
      AND NOT EXISTS (SELECT 1 FROM json_each(?) denied
        WHERE denied.key = CAST(g.game_id AS TEXT) AND denied.value = ${RAW_SIGNATURE})
    ORDER BY u.raw_attempt_at, g.game_creation DESC LIMIT 8
  `)
    .all(
      since,
      aramSince,
      itemsSince,
      attemptedBefore,
      JSON.stringify(rawDenials().games),
      itemsSince,
    ) as { gameId: number }[];
}

export function rawLadderGame(
  since: number,
  aramSince: number,
  gameId: number,
  itemsSince: number,
) {
  return db
    .prepare(`
    SELECT g.game_id AS gameId, LOWER(s.platform) AS platform, ${UPLOADER} AS uploaderPuuid,
           g.game_version AS version, g.game_duration AS duration, ${RAW_SOURCE_AT} AS sourceAt,
           EXISTS (SELECT 1 FROM live_game_data l WHERE l.game_id = g.game_id) AS hasLive,
           ${RAW_ROSTER} AS roster, ${RAW_SIGNATURE} AS signature
    ${RAW_UPLOADS}
      AND g.game_id = ?
    LIMIT 1
  `)
    .get(itemsSince, itemsSince, since, aramSince, gameId) as
    | {
        gameId: number;
        platform: string;
        uploaderPuuid: string;
        version: string | null;
        duration: number;
        sourceAt: number;
        hasLive: 0 | 1;
        roster: string;
        signature: string;
      }
    | undefined;
}

export function markRawLadderAttempt(gameId: number, sourceAt: number) {
  db.prepare(`
    UPDATE ladder_uploads SET raw_attempt_at = ?, raw_done_at = MAX(raw_done_at, ?) WHERE game_id = ?
  `).run(Date.now(), sourceAt, gameId);
}

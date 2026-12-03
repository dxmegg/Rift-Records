import type { MissingDataCheck, MissingDataScan } from "../../shared/api";
import {
  ARENA_QUEUE_IDS,
  MAYHEM_QUEUE_IDS,
  NO_STATS_QUEUE_IDS,
  QUEUE_ID_MAYHEM_CUSTOM,
} from "../../shared/queues";
import { db } from "../db";
import { localGamesFilter } from "./filters";
import { NO_CHALLENGES_QUEUE_IDS } from "./timeline";

// The Dev tab's scanner: which stored games lack data the app shows. Counts only, read-only, and
// never reads raw payloads, so a scan stays fast.

const SHOWN_GAMES = 100;

const list = (ids: readonly number[]) => ids.join(", ");
// Queues whose games come with picks and bans (draft and Arena); in the stored games every other
// queue has none
const BAN_QUEUE_IDS = [400, 420, 440, 1700, 1750];
const AUGMENT_QUEUE_IDS = [...MAYHEM_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM, ...ARENA_QUEUE_IDS];

type Check = {
  id: string;
  label: string;
  text: string;
  // Which games are expected to have it; the alias is g
  expected: string;
  missing: string;
};

const ownerStats = `SELECT 1 FROM tracked_game_stats t WHERE t.game_id = g.game_id AND t.puuid = g.puuid`;

// Expectations follow listGamesMissingFullData, so the scanner and the downloader agree on a gap
const CHECKS: Check[] = [
  {
    id: "participants",
    label: "Players",
    text: "No players stored: the match page and every stat over all players is empty",
    expected: "1",
    missing: "NOT EXISTS (SELECT 1 FROM match_participants p WHERE p.game_id = g.game_id)",
  },
  {
    id: "owner-stats",
    label: "Your stats",
    text: "No stat line for the account that played: the game is missing from your stats",
    expected: "1",
    missing: `NOT EXISTS (${ownerStats})`,
  },
  {
    id: "timeline",
    label: "Timeline",
    text: "No timeline: no graphs, skill order or kill map. Custom Mayhem games have none to get",
    expected: `g.queue_id != ${QUEUE_ID_MAYHEM_CUSTOM}`,
    missing:
      "NOT EXISTS (SELECT 1 FROM match_timeline_status s WHERE s.game_id = g.game_id AND s.frame_count > 0)",
  },
  {
    id: "teams",
    label: "Teams",
    text: "No team rows: team kills, objectives and sides are missing",
    expected: "1",
    missing: "NOT EXISTS (SELECT 1 FROM match_teams t WHERE t.game_id = g.game_id)",
  },
  {
    id: "bans",
    label: "Bans",
    text: "No bans, in queues that have a ban phase (draft and Arena)",
    expected: `g.queue_id IN (${list(BAN_QUEUE_IDS)})`,
    missing: "NOT EXISTS (SELECT 1 FROM match_bans b WHERE b.game_id = g.game_id)",
  },
  {
    id: "challenges",
    label: "Challenges",
    text: "No challenge counters (time dead, skillshots and the like), in queues that have them",
    expected: `g.queue_id NOT IN (${list([...NO_CHALLENGES_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM])})`,
    missing:
      "NOT EXISTS (SELECT 1 FROM match_participant_challenges c WHERE c.game_id = g.game_id AND c.challenge_key = 'totalTimeSpentDead')",
  },
  {
    id: "pings",
    label: "Pings",
    text: "No ping counts on your own row, in queues that have challenges",
    expected: `g.queue_id NOT IN (${list([...NO_CHALLENGES_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM])})`,
    missing:
      "NOT EXISTS (SELECT 1 FROM match_participants p WHERE p.game_id = g.game_id AND p.puuid = g.puuid AND p.enemy_missing_pings IS NOT NULL)",
  },
  {
    id: "augments",
    label: "Augments",
    text: "No augments of your own, in Mayhem and Arena",
    expected: `g.queue_id IN (${list(AUGMENT_QUEUE_IDS)}) AND g.is_remake = 0`,
    missing: "NOT EXISTS (SELECT 1 FROM game_augments a WHERE a.game_id = g.game_id)",
  },
  {
    id: "raw",
    label: "Raw game",
    text: "The stored copy of the whole game is missing: nothing can be rebuilt locally",
    expected: "1",
    missing: "g.raw_gz IS NULL",
  },
  {
    id: "score",
    label: "Score",
    text: "Your stat line has no score or badge, in queues that are scored",
    expected: `g.queue_id NOT IN (${list(NO_STATS_QUEUE_IDS)}) AND g.is_remake = 0 AND EXISTS (${ownerStats})`,
    missing: `NOT EXISTS (${ownerStats} AND t.score IS NOT NULL)`,
  },
  {
    id: "version",
    label: "Game version",
    text: "No game version: the game is left out of every patch filter",
    expected: "1",
    missing: "(g.game_version IS NULL OR g.game_version = '')",
  },
];

// One account, or every saved account; games looked up for other players never count
export function scanMissingData(puuid: string | null): MissingDataScan {
  const startedAt = performance.now();
  const scope = puuid ? "g.source != 'search-import' AND g.puuid = ?" : localGamesFilter("g");
  const params = puuid ? [puuid] : [];
  const games = (
    db.prepare(`SELECT COUNT(*) AS n FROM games g WHERE ${scope}`).get(...params) as { n: number }
  ).n;
  const checks: MissingDataCheck[] = CHECKS.map((check) => {
    const where = `${scope} AND ${check.expected}`;
    const counts = db
      .prepare(
        `SELECT COUNT(*) AS expected, COALESCE(SUM(${check.missing}), 0) AS missing
         FROM games g WHERE ${where}`,
      )
      .get(...params) as { expected: number; missing: number };
    const shown =
      counts.missing === 0
        ? []
        : (db
            .prepare(
              `SELECT g.game_id AS gameId, g.queue_id AS queueId, g.game_creation AS createdAt
               FROM games g WHERE ${where} AND ${check.missing}
               ORDER BY g.game_creation DESC LIMIT ${SHOWN_GAMES}`,
            )
            .all(...params) as MissingDataCheck["games"]);
    return {
      id: check.id,
      label: check.label,
      text: check.text,
      expected: counts.expected,
      missing: counts.missing,
      games: shown,
    };
  });
  return { games, checks, tookMs: Math.round(performance.now() - startedAt), at: Date.now() };
}

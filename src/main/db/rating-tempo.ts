import { db } from "../db";
import { gunzipSync } from "node:zlib";
import type { StoredLiveBody } from "../../shared/api";
import {
  ratingTagConfig,
  riftGoldTrends,
  type RiftGoldFrame,
  type RiftTagEvidence,
} from "../../shared/rating-tags";
import { ratingConfig, type RatingMode, type TempoEvidence } from "../../shared/rift-rating";

interface Player {
  participant_id: number;
  team_id: number;
  team_position?: string | null;
  game_name?: string | null;
  tag_line?: string | null;
}
interface Sample {
  id: number;
  bucket: number;
  gold: number | null;
  xp: number | null;
  cs: number | null;
}
interface Frame {
  id: number;
  seconds: number;
  gold: number | null;
  xp: number | null;
  cs: number | null;
}
const checkpoint = (seconds: number) => Math.round(seconds / 300);
const nearCheckpoint = (seconds: number, lastCheckpoint: number) => {
  const bucket = checkpoint(seconds);
  return bucket > 0 && bucket <= lastCheckpoint && Math.abs(seconds - 300 * bucket) <= 35;
};
function compare(
  samples: Sample[],
  players: Player[],
  source: TempoEvidence["source"],
  minCheckpoints: number,
) {
  const result = new Map<number, TempoEvidence>();
  for (const p of players) {
    const opponents = players.filter((peer) => peer.team_id !== p.team_id);
    const lane = opponents.filter(
      (peer) => peer.team_position && peer.team_position === p.team_position,
    );
    const ids = new Set((lane.length === 1 ? lane : opponents).map((peer) => peer.participant_id));
    const values: number[] = [];
    for (const sample of samples.filter((s) => s.id === p.participant_id)) {
      const peers = samples.filter((s) => s.bucket === sample.bucket && ids.has(s.id));
      const differences: number[] = [];
      for (const field of ["gold", "xp", "cs"] as const) {
        const own = sample[field],
          peersWithData = peers
            .map((s) => s[field])
            .filter((n): n is number => n != null && Number.isFinite(n));
        if (own == null || !peersWithData.length) continue;
        const ref = peersWithData.reduce((a, b) => a + b, 0) / peersWithData.length;
        if (ref > 0) differences.push(Math.max(0, Math.min(1, 0.5 + (own / ref - 1))));
      }
      if (differences.length)
        values.push(differences.reduce((a, b) => a + b, 0) / differences.length);
    }
    if (values.length >= minCheckpoints)
      result.set(p.participant_id, {
        source,
        checkpoints: values.length,
        score: (100 * values.reduce((a, b) => a + b, 0)) / values.length,
      });
  }
  return result;
}
function laneAt(x: number, y: number) {
  if ((y > 10500 && x < 10500) || (x < 3300 && y > 5000)) return "TOP";
  if ((x > 10500 && y < 10500) || (y < 3300 && x > 5000)) return "BOTTOM";
  if (Math.abs(x - y) < 1700 && x > 4000 && x < 11000) return "MIDDLE";
  return null;
}
export function gameTempo(
  gameId: number,
  players: Player[],
  mode: RatingMode,
  duration?: number | null,
) {
  const swiftplay = mode === "swiftplay";
  const lastCheckpoint = swiftplay ? ratingConfig.swiftplay.lastCheckpoint : Infinity;
  const lastTimestamp = swiftplay ? (lastCheckpoint * 300 + 35) * 1000 : Number.MAX_SAFE_INTEGER;
  const minCheckpoints = duration != null && duration > 0 && duration < 720 ? 1 : 2;
  const frames = db
    .prepare(`SELECT participant_id AS id, timestamp_ms / 1000.0 AS seconds, gold,xp,cs
    FROM match_timeline_frames WHERE game_id=? AND timestamp_ms BETWEEN 265000 AND ?
    AND ((timestamp_ms+35000)%300000)<=70000 ORDER BY timestamp_ms LIMIT 4000`)
    .all(gameId, lastTimestamp) as Frame[];
  const byKey = new Map<string, Frame>();
  for (const frame of frames) {
    const key = frame.id + "-" + checkpoint(frame.seconds),
      prior = byKey.get(key);
    if (
      !prior ||
      Math.abs(frame.seconds - checkpoint(frame.seconds) * 300) <
        Math.abs(prior.seconds - checkpoint(prior.seconds) * 300)
    )
      byKey.set(key, frame);
  }
  const samples = [...byKey.values()].map((f) => ({ ...f, bucket: checkpoint(f.seconds) }));
  const result = compare(samples, players, "timeline", minCheckpoints);
  if (result.size < players.length) {
    const recordings = db
      .prepare(
        "SELECT payload FROM live_game_data WHERE game_id=? ORDER BY recorded_at DESC LIMIT 10",
      )
      .iterate(gameId) as Iterable<{ payload: Buffer }>;
    for (const recording of recordings) {
      let live: Partial<StoredLiveBody> | null;
      try {
        live = JSON.parse(gunzipSync(recording.payload).toString("utf8"));
      } catch {
        // A damaged optional recording must not prevent rating a match from its end-of-game data.
        continue;
      }
      if (
        !Array.isArray(live?.playerIds) ||
        !live.playerIds.every((id) => typeof id === "string") ||
        new Set(live.playerIds.map((id) => id.toLowerCase())).size !== live.playerIds.length ||
        !Array.isArray(live.series)
      )
        continue;
      const byBucket = new Map<number, (typeof live.series)[number]>();
      for (const point of live.series) {
        if (
          !point ||
          !Number.isFinite(point.t) ||
          !Array.isArray(point.players) ||
          !nearCheckpoint(point.t, lastCheckpoint)
        )
          continue;
        const bucket = checkpoint(point.t),
          old = byBucket.get(bucket);
        if (!old || Math.abs(point.t - bucket * 300) < Math.abs(old.t - bucket * 300))
          byBucket.set(bucket, point);
      }
      const liveSamples: Sample[] = [];
      for (const p of players) {
        if (!p.game_name || !p.tag_line) continue;
        const key = (p.game_name + "#" + p.tag_line).toLowerCase();
        const i = live.playerIds.findIndex((id) => id.toLowerCase() === key);
        if (i < 0) continue;
        for (const [bucket, point] of byBucket) {
          const data = point.players?.[i];
          // The recorder writes an all-zero slot when the player is absent from a sample.
          if (!Array.isArray(data) || data.every((value) => value === 0)) continue;
          // Inventory value and champion level are proxies for gold and experience in Live.
          liveSamples.push({
            id: p.participant_id,
            bucket,
            gold: Number.isFinite(data[4]) && data[4] >= 0 ? data[4] : null,
            xp: Number.isInteger(data[5]) && data[5] >= 1 ? data[5] : null,
            cs: Number.isInteger(data[3]) && data[3] >= 0 ? data[3] : null,
          });
        }
      }
      for (const [id, value] of compare(liveSamples, players, "live", minCheckpoints)) {
        const previous = result.get(id);
        if (!previous || (previous.source === "live" && previous.checkpoints < value.checkpoints))
          result.set(id, value);
      }
    }
  }
  if (mode === "rift" || swiftplay) {
    const late = db
      .prepare(`SELECT DISTINCT killer_id FROM match_timeline_events WHERE game_id=? AND event_type='ELITE_MONSTER_KILL'
      AND (monster_type='BARON_NASHOR' OR monster_subtype='ELDER_DRAGON')
      AND timestamp_ms>=MAX(900000,((SELECT game_duration FROM games WHERE game_id=?)-300)*1000) LIMIT 10`)
      .all(gameId, gameId) as { killer_id: number }[];
    const lateTeams = new Set(
      players
        .filter((p) => late.some((e) => e.killer_id === p.participant_id))
        .map((p) => p.team_id),
    );
    for (const p of players) {
      const evidence = result.get(p.participant_id);
      if (!evidence) continue;
      evidence.momentum = lateTeams.has(p.team_id) ? 1.5 : 0;
      const opponents = players.filter(
        (peer) =>
          peer.team_id !== p.team_id && p.team_position && p.team_position === peer.team_position,
      );
      if (opponents.length === 1 && evidence.source === "timeline")
        evidence.laneLead = [1, 2].every((bucket) => {
          const own = samples.find((s) => s.id === p.participant_id && s.bucket === bucket)?.gold;
          const other = samples.find(
            (s) => s.id === opponents[0].participant_id && s.bucket === bucket,
          )?.gold;
          return own != null && other != null && other > 0 && own >= other * 1.1;
        });
    }
  }
  return result;
}

export function gameTagEvidence(gameId: number, players: Player[], mode: "rift" | "swiftplay") {
  const result = new Map<number, RiftTagEvidence>();
  if (
    players.length !== 10 ||
    new Set(players.map((p) => p.participant_id)).size !== 10 ||
    players.filter((p) => p.team_id === 100).length !== 5 ||
    players.filter((p) => p.team_id === 200).length !== 5
  )
    return result;

  const frames = db
    .prepare(`
    SELECT f.timestamp_ms AS timestampMs,
           SUM(CASE WHEN p.team_id = 100 THEN f.gold ELSE 0 END) AS blueGold,
           SUM(CASE WHEN p.team_id = 200 THEN f.gold ELSE 0 END) AS redGold
    FROM match_timeline_frames f
    JOIN match_participants p ON p.game_id = f.game_id AND p.participant_id = f.participant_id
    WHERE f.game_id = ? AND f.timestamp_ms >= ? AND f.gold > 0
    GROUP BY f.timestamp_ms, f.frame_index
    HAVING COUNT(*) = 10 AND SUM(p.team_id = 100) = 5 AND SUM(p.team_id = 200) = 5
    ORDER BY f.timestamp_ms, f.frame_index
    LIMIT 500
  `)
    .all(gameId, ratingTagConfig.gold.firstMinute * 60_000 - 20_000) as RiftGoldFrame[];
  const gold = frames.length > 0 ? riftGoldTrends(frames, mode) : undefined;

  const events = db
    .prepare(`
    SELECT event_type, killer_id, assisting_participant_ids, position_x, position_y
    FROM match_timeline_events WHERE game_id = ? AND (
      (event_type = 'CHAMPION_KILL' AND timestamp_ms >= 0 AND timestamp_ms < ?
        AND position_x IS NOT NULL AND position_y IS NOT NULL)
      OR (event_type = 'ELITE_MONSTER_KILL' AND monster_type IN ('DRAGON', 'BARON_NASHOR', 'RIFTHERALD'))
    )
    ORDER BY event_index LIMIT 1000
  `)
    .all(gameId, ratingTagConfig.roam.beforeMs) as {
    event_type: string;
    killer_id: number | null;
    assisting_participant_ids: string | null;
    position_x: number | null;
    position_y: number | null;
  }[];

  let epicTotal = 0;
  const byId = new Map(players.map((p) => [p.participant_id, p]));
  for (const p of players) {
    result.set(p.participant_id, { roams: 0, epics: 0, epicTotal: 0, gold: gold?.get(p.team_id) });
  }
  for (const event of events) {
    const epic = event.event_type === "ELITE_MONSTER_KILL";
    if (epic) epicTotal++;
    const lane =
      event.position_x != null && event.position_y != null
        ? laneAt(event.position_x, event.position_y)
        : null;
    if (!epic && !lane) continue;
    const credited = new Set((event.assisting_participant_ids?.match(/\d+/g) ?? []).map(Number));
    if (event.killer_id != null) credited.add(event.killer_id);
    for (const id of credited) {
      const p = byId.get(id);
      const evidence = result.get(id);
      if (!p || !evidence) continue;
      const role = p.team_position === "UTILITY" ? "BOTTOM" : p.team_position;
      if (epic) evidence.epics++;
      else if ((role === "TOP" || role === "MIDDLE" || role === "BOTTOM") && lane !== role)
        evidence.roams++;
    }
  }
  for (const evidence of result.values()) evidence.epicTotal = epicTotal;
  return result;
}

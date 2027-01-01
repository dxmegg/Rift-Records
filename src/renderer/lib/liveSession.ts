import type { LiveFull, LivePlayer, TeammateStats } from "../../shared/api";
import { riotIdKey, uniqueMatch } from "../../shared/live-identity";

type PlayerMetric = {
  [K in keyof LivePlayer]-?: LivePlayer[K] extends number ? K : never;
}[keyof LivePlayer];

export function playerTotal(players: LivePlayer[], key: PlayerMetric): number | null {
  if (!players.length || players.some((player) => player.missing?.includes(key))) return null;
  return players.reduce((total, player) => total + player[key], 0);
}

export const LIVE_HISTORY_STEP_SEC = 5;

export type LiveTeam = "ORDER" | "CHAOS";
export type TeamPoint = { kills: number | null; cs: number | null; itemValue: number | null };
export type LiveHistoryPoint = { t: number } & Record<LiveTeam, TeamPoint>;

export function scoreboardPoint(snap: LiveFull): LiveHistoryPoint | null {
  if (!snap.game || snap.players.some((p) => p.team !== "ORDER" && p.team !== "CHAOS")) return null;
  const team = (name: LiveTeam): TeamPoint => {
    const players = snap.players.filter((p) => p.team === name);
    return {
      kills: playerTotal(players, "kills"),
      cs: playerTotal(players, "creepScore"),
      itemValue: playerTotal(players, "itemValue"),
    };
  };
  return { t: snap.game.timeSec, ORDER: team("ORDER"), CHAOS: team("CHAOS") };
}

// Puts what the recorder saw before this screen started sampling in front of the screen's own points
export function withRecorded(local: LiveHistoryPoint[], recorded: LiveHistoryPoint[]) {
  const first = local[0]?.t ?? Infinity;
  return [...recorded.filter((point) => point.t < first), ...local];
}

export function maxValues(current: Record<string, number>, next: Record<string, unknown>) {
  const values = { ...current };
  for (const [key, value] of Object.entries(next)) {
    if (typeof value === "number" && (values[key] === undefined || value > values[key])) {
      values[key] = value;
    }
  }
  return values;
}

export function leadReadings(
  history: LiveHistoryPoint[],
  allyTeam: LiveTeam,
  metric: keyof TeamPoint,
) {
  const enemyTeam = allyTeam === "ORDER" ? "CHAOS" : "ORDER";
  return history.flatMap((point, index) => {
    const ally = point[allyTeam]?.[metric] ?? null;
    const enemy = point[enemyTeam]?.[metric] ?? null;
    const reading = {
      t: point.t,
      ally,
      enemy,
      value: ally === null || enemy === null ? null : ally - enemy,
    };
    const previous = history[index - 1];
    if (previous && point.t - previous.t > 9) {
      // A null point keeps the line broken if sampling was interrupted.
      return [{ t: (previous.t + point.t) / 2, ally: null, enemy: null, value: null }, reading];
    }
    return [reading];
  });
}

export type LiveSession = {
  snapshot: LiveFull | null;
  phase: string | null;
  gameId: number | null;
  generation: number;
  status: "waiting" | "live" | "reconnecting" | "paused" | "ended";
};

export const initialLiveSession: LiveSession = {
  snapshot: null,
  phase: null,
  gameId: null,
  generation: 0,
  status: "waiting",
};

const END_PHASES = new Set(["WaitingForStats", "PreEndOfGame", "EndOfGame"]);
const START_PHASES = new Set(["Lobby", "Matchmaking", "ReadyCheck", "ChampSelect", "GameStart"]);

export function advanceLiveSession(
  current: LiveSession,
  next: LiveFull,
  paused: boolean,
): LiveSession {
  const phase = next.gameflowPhase;
  const id = next.gameflowGameId ?? next.game?.gameId ?? null;
  const differentId = id !== null && current.gameId !== null && id !== current.gameId;
  const ended =
    END_PHASES.has(phase ?? "") || (phase === "None" && !next.game && current.snapshot !== null);
  const between = START_PHASES.has(phase ?? "") && phase !== "GameStart";
  const starting = phase === "GameStart" && current.phase !== "GameStart";
  const reset = () => ({ ...initialLiveSession, phase, generation: current.generation + 1 });
  if (current.snapshot && next.fetchedAt < current.snapshot.fetchedAt) return current;
  if (between) return current.snapshot || current.gameId !== null ? reset() : { ...current, phase };
  if (ended) {
    if (differentId) return current;
    const finalSample =
      next.game &&
      (!current.snapshot || (!paused && next.game.timeSec >= (current.snapshot.game?.timeSec ?? 0)))
        ? next
        : current.snapshot;
    return {
      ...current,
      phase,
      snapshot: finalSample,
      gameId: current.gameId ?? id,
      status: "ended",
    };
  }
  if (current.status === "ended" && !differentId && !starting) return { ...current, phase };
  const before = differentId || (starting && current.snapshot) ? reset() : current;
  const gameId = id ?? before.gameId;
  if (phase === "GameStart") return { ...before, phase, gameId, status: "waiting" };
  if (!next.game) {
    return {
      ...before,
      phase,
      gameId,
      status: before.snapshot ? (paused ? "paused" : "reconnecting") : "waiting",
    };
  }
  const oldTime = before.snapshot?.game?.timeSec;
  if (oldTime !== undefined && next.game.timeSec + 1 < oldTime) {
    if (gameId === null) return reset();
    return { ...before, phase, gameId, status: paused ? "paused" : "reconnecting" };
  }
  if (next.events.some((event) => event.name === "GameEnd")) {
    if (differentId) return { ...before, phase, gameId, status: "waiting" };
    return {
      ...before,
      phase,
      gameId,
      snapshot: paused ? (before.snapshot ?? next) : next,
      status: "ended",
    };
  }
  if (paused && before.snapshot) return { ...before, phase, gameId, status: "paused" };
  return { ...before, phase, gameId, snapshot: next, status: "live" };
}

export function isSavedLiveMatch(requested: number, found: number | null | undefined): boolean {
  return requested === found;
}

export function scoutingIdentity(p: LivePlayer) {
  return riotIdKey(p.riotId) || riotIdKey(`${p.gameName}#${p.tagLine}`);
}

export function findScoutingHistory(rows: TeammateStats[], p: LivePlayer) {
  if (p.puuid) {
    const match = rows.find((row) => row.puuid === p.puuid);
    if (match) return match;
  }
  const identity = scoutingIdentity(p);
  if (!identity) return undefined;
  const match = uniqueMatch(rows, (row) => riotIdKey(row.name) === identity);
  return match && (!p.puuid || !match.puuid || match.puuid === p.puuid) ? match : undefined;
}

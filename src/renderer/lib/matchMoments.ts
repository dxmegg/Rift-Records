import type { TimelineEvent } from "../../shared/api";

const MONSTERS: Record<string, string> = {
  DRAGON: "Dragon",
  BARON_NASHOR: "Baron",
  RIFTHERALD: "Herald",
  HORDE: "Void grubs",
  ATAKHAN: "Atakhan",
};
const BUILDINGS: Record<string, string> = {
  TOWER_BUILDING: "Tower",
  INHIBITOR_BUILDING: "Inhibitor",
};

type MomentEvent = Pick<
  TimelineEvent,
  | "event_index"
  | "timestamp_ms"
  | "event_type"
  | "victim_id"
  | "shutdown_bounty"
  | "building_type"
  | "monster_type"
>;

export function objectiveName(event: MomentEvent, hasEpicMonsters = true): string | undefined {
  if (event.event_type === "BUILDING_KILL") return BUILDINGS[event.building_type ?? ""];
  if (hasEpicMonsters && event.event_type === "ELITE_MONSTER_KILL")
    return MONSTERS[event.monster_type ?? ""];
}

export type MatchMoment = { eventIndex: number; ms: number; label: string };

export function matchMoments(
  events: readonly MomentEvent[],
  playerId: number,
  champion: string,
  hasEpicMonsters: boolean,
): MatchMoment[] {
  const timed = events.toSorted(
    (a, b) => a.timestamp_ms - b.timestamp_ms || a.event_index - b.event_index,
  );
  const firstDeath = timed.find(
    (event) => event.event_type === "CHAMPION_KILL" && event.victim_id === playerId,
  );
  const firstShutdown = timed.find(
    (event) => event.event_type === "CHAMPION_KILL" && (event.shutdown_bounty ?? 0) > 0,
  );
  const firstObjective = timed.find((event) => objectiveName(event, hasEpicMonsters));
  const choices = [
    { event: firstDeath, label: `${champion}'s first death` },
    { event: firstShutdown, label: "First shutdown" },
  ];
  if (firstObjective)
    choices.push({
      event: firstObjective,
      label: `First objective · ${objectiveName(firstObjective, hasEpicMonsters)}`,
    });
  return choices.flatMap(({ event, label }) =>
    event ? [{ eventIndex: event.event_index, ms: event.timestamp_ms, label }] : [],
  );
}

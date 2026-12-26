// One player's build out of the timeline events, and premade groups out of the lobby.
// Type imports only, so a script can test them.
import type { TimelineEvent } from "./api";

export interface Purchase {
  ms: number;
  itemId: number;
  sold: boolean;
}

// Buys and sales in order. An undo takes back the purchase or the sale it names.
// The stored event has no item (only the raw timeline does); then it is the latest one, as in the game.
export function purchaseOrder(
  events: Pick<TimelineEvent, "event_type" | "timestamp_ms" | "participant_id" | "item_id">[],
  participantId: number,
): Purchase[] {
  const out: Purchase[] = [];
  for (const e of events) {
    if (e.participant_id !== participantId) continue;
    if (e.event_type === "ITEM_UNDO" && !e.item_id) out.pop();
    if (!e.item_id) continue;
    if (e.event_type === "ITEM_PURCHASED" || e.event_type === "ITEM_SOLD") {
      out.push({ ms: e.timestamp_ms, itemId: e.item_id, sold: e.event_type === "ITEM_SOLD" });
    } else if (e.event_type === "ITEM_UNDO") {
      const i = out.findLastIndex((p) => p.itemId === e.item_id);
      if (i >= 0) out.splice(i, 1);
    }
  }
  return out;
}

// "Q", "W", "E" or "R" for every skill point, in the order they were spent
export function skillOrder(
  events: Pick<TimelineEvent, "event_type" | "participant_id" | "skill_slot" | "level_up_type">[],
  participantId: number,
): string[] {
  return events
    .filter(
      (e) =>
        e.event_type === "SKILL_LEVEL_UP" &&
        e.participant_id === participantId &&
        // Evolutions are not a skill point
        e.level_up_type !== "EVOLVE",
    )
    .map((e) => "QWER"[(e.skill_slot ?? 0) - 1] ?? "?");
}

// What each rune counted during the game, by rune id; runes that counted nothing are left out
export function runeNumbers(raw: any): Record<number, number[]> {
  const stats = raw?.stats ?? raw ?? {};
  const styles: any[] | undefined = raw?.perks?.styles ?? stats.perks?.styles;
  const runes: [unknown, unknown[]][] = styles
    ? styles.flatMap((style) =>
        (style.selections ?? []).map((s: any) => [s.perk, [s.var1, s.var2, s.var3]]),
      )
    : [0, 1, 2, 3, 4, 5].map((n) => [
        stats[`perk${n}`],
        [1, 2, 3].map((v) => stats[`perk${n}Var${v}`]),
      ]);
  return Object.fromEntries(
    runes
      .map(([id, values]) => [Number(id), values.map((v) => Number(v) || 0)] as const)
      .filter(([id, values]) => id > 0 && values.some((v) => v !== 0)),
  );
}

// Riot's end-of-game texts for a rune ("Damage Dealt: @eogvar1@") with its numbers filled in
export function runeStatLines(
  texts: string[],
  values: number[],
  format: (value: number) => string,
): string[] {
  const value = (n: string) => values[Number(n) - 1] ?? 0;
  return texts
    .flatMap((text) => text.split(/<br\s*\/?>/i))
    .map((text) =>
      text
        .replace(/<[^>]+>/g, "")
        // Seconds after minutes; a longer time comes as separate digits instead
        .replace(/:@eogvar(\d)@(?!@)/g, (_, n) => `:${String(value(n)).padStart(2, "0")}`)
        .replace(/@eogvar(\d)@/g, (_, n) => format(value(n)))
        .trim(),
    )
    .filter(Boolean);
}

// When each level was reached
export function levelTimes(events: TimelineEvent[], participantId: number): Map<number, number> {
  const times = new Map<number, number>();
  for (const e of events) {
    if (e.event_type === "LEVEL_UP" && e.participant_id === participantId && e.level) {
      times.set(e.level, e.timestamp_ms);
    }
  }
  return times;
}

// Items that left the inventory on their own: drunk, used up or turned into something else.
// A component eaten by a purchase shares its moment, and the game's setup removals come at 0:00.
export function usedItems(events: TimelineEvent[], participantId: number) {
  const mine = events.filter((e) => e.participant_id === participantId && e.item_id);
  const bought = mine.filter((e) => e.event_type === "ITEM_PURCHASED").map((e) => e.timestamp_ms);
  return mine
    .filter(
      (e) =>
        e.event_type === "ITEM_DESTROYED" &&
        e.timestamp_ms >= 2000 &&
        !bought.some((ms) => Math.abs(ms - e.timestamp_ms) <= 50),
    )
    .map((e) => ({ ms: e.timestamp_ms, itemId: e.item_id as number }));
}

export function lastTakedownMs(events: TimelineEvent[], participantId: number): number | null {
  const mine = events.filter((e) => {
    if (e.event_type !== "CHAMPION_KILL") return false;
    if (e.killer_id === participantId) return true;
    return (JSON.parse(e.assisting_participant_ids ?? "[]") as number[]).includes(participantId);
  });
  return mine.length ? Math.max(...mine.map((e) => e.timestamp_ms)) : null;
}

// Premade groups as the client's lobby numbers them: teammates sharing teamParticipantId.
// Keyed "teamId:championId"; groups are numbered from 1 across both teams.
// shortcut: the meaning of the field is not confirmed against a known premade yet, compare it
// after a game with a known premade and drop this note or fix the grouping
export function premadeGroups(session: any): Map<string, number> {
  const out = new Map<string, number>();
  let next = 1;
  for (const [teamId, team] of [
    [100, session?.teamOne],
    [200, session?.teamTwo],
  ] as const) {
    const byId = new Map<number, number[]>();
    for (const p of Array.isArray(team) ? team : []) {
      if (p?.teamParticipantId == null || !p.championId) continue;
      byId.set(p.teamParticipantId, [...(byId.get(p.teamParticipantId) ?? []), p.championId]);
    }
    for (const champions of byId.values()) {
      if (champions.length < 2) continue;
      for (const championId of champions) out.set(`${teamId}:${championId}`, next);
      next++;
    }
  }
  return out;
}

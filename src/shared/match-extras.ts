// What the match page reads from replays, champion select and the stored match payload.
// No app imports, so a script can test this.
type Row = Record<string, any>;

export const endedInSurrender = (rawMatch: string) =>
  /"gameEndedInSurrender":\s*true/.test(rawMatch);

const REPLAY_KEYS = {
  wasAfk: "WAS_AFK",
  leaver: "WAS_LEAVER",
  secondsDisconnected: "TIME_SPENT_DISCONNECTED",
  mutedAll: "MUTED_ALL",
  playersMuted: "PLAYERS_I_MUTED",
  mutedBy: "PLAYERS_THAT_MUTED_ME",
};
export type ReplayStats = Partial<Record<keyof typeof REPLAY_KEYS, number>>;

// The replay's numbers for each player, by puuid; a number it does not have stays missing
export function replayStats(rofl: unknown): Map<string, ReplayStats> {
  const players = (rofl as Row | null)?.statsJson;
  return new Map(
    (Array.isArray(players) ? players : []).map((player: Row) => [
      String(player.PUUID),
      Object.fromEntries(
        Object.entries(REPLAY_KEYS)
          .filter(([, key]) => player[key] != null && !Number.isNaN(Number(player[key])))
          .map(([name, key]) => [name, Number(player[key])]),
      ),
    ]),
  );
}

export interface TradeOffer {
  kind: "champion" | "pickOrder";
  sentByMe: boolean;
  myChampionId: number;
  theirChampionId: number;
}

// Only offers you sent or received; the client's other states (BUSY and so on) are not offers to
// you. Whether an offer was accepted is not recorded.
export function tradeOffers(champSelect: unknown): TradeOffer[] {
  const { swaps, team } = (champSelect ?? {}) as { swaps?: Row[]; team?: Row[] };
  const me = team?.find((p) => p.isMe);
  return (swaps ?? []).flatMap((swap) => {
    const them = team?.find((p) => p.cellId === swap.cellId);
    if (!me || !them || (swap.state !== "SENT" && swap.state !== "RECEIVED")) return [];
    return [
      {
        kind: swap.list === "trades" ? ("champion" as const) : ("pickOrder" as const),
        sentByMe: swap.state === "SENT",
        myChampionId: Number(me.championId),
        theirChampionId: Number(them.championId),
      },
    ];
  });
}

// Mayhem's own counters in the full summary. Their names carry the season, and the set changes
// from one season to the next: what a game does not have stays missing.
export function mayhemCounters(missions: unknown): Record<string, number> | null {
  const counters: Record<string, number> = {};
  for (const [key, value] of Object.entries((missions ?? {}) as Row)) {
    const name = /_Kiwi_(\w+)$/.exec(key)?.[1];
    if (name && Number(value) > 0) counters[name] = Number(value);
  }
  return Object.keys(counters).length ? counters : null;
}

// Physical, magic and true damage to everything, from either shape of the stored match payload
export function damageToAll(payload: unknown, participantId: number): number[] | null {
  const match = payload as Row | null;
  const player = (match?.info?.participants ?? match?.participants)?.find(
    (p: Row) => Number(p.participantId) === participantId,
  );
  const stats = player?.stats ?? player;
  if (!stats) return null;
  return ["physicalDamageDealt", "magicDamageDealt", "trueDamageDealt"].map(
    (key) => Number(stats[key]) || 0,
  );
}

export interface SpellChange {
  t: number;
  p: string;
  from: string;
  to: string;
}

// The recorder's spell log starts with what everybody had; only what came after is a change
export function spellChanges(
  log: Array<{ t: number; p: string; slot: number; name: string }>,
): SpellChange[] {
  const held = new Map<string, string>();
  return log.flatMap(({ t, p, slot, name }) => {
    const id = `${p}|${slot}`;
    const from = held.get(id);
    held.set(id, name);
    return from && from !== name ? [{ t, p, from, to: name }] : [];
  });
}

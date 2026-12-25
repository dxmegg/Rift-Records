import type { DamageSplit, DeathHit, DeathSummary, TimelineEvent } from "./api";

export type HitKind =
  | "Passive"
  | "Q"
  | "W"
  | "E"
  | "R"
  | "Auto attack"
  | "Summoner spell"
  | "Item"
  | "Augment"
  | "Turret"
  | "Minions"
  | "Other";

export interface DeathSource extends DamageSplit {
  // 0 for turrets, minions and monsters
  attackerId: number;
  kind: HitKind;
}

export interface Death extends DamageSplit {
  ms: number;
  killerId: number;
  assistIds: number[];
  sources: DeathSource[]; // biggest first
  // Damage dealt just before dying; missing when the timeline does not carry it
  dealt?: number;
}

export const totalDamage = (d: DamageSplit): number => d.physical + d.magic + d.true;

export function sumDamage(parts: DamageSplit[]): DamageSplit {
  const sum = { physical: 0, magic: 0, true: 0 };
  for (const part of parts) {
    sum.physical += part.physical;
    sum.magic += part.magic;
    sum.true += part.true;
  }
  return sum;
}

// The client names a spell by its internal id, so the kind comes from that name and the slot.
// Anything not recognised stays "Other" rather than being guessed.
export function hitKind(hit: DeathHit): HitKind {
  const name = hit.spellName;
  if (hit.type === "TOWER") return "Turret";
  if (hit.type === "MINION") return "Minions";
  if (name.startsWith("augment_")) return "Augment";
  // Not any "snowball": Nunu's E is one too
  if (name.startsWith("summoner") || name === "snowballfollowupcast") return "Summoner spell";
  if (
    (hit.spellSlot >= 6 && hit.spellSlot <= 11) ||
    /^\d+active$|^item|^elixir|hextechgunblade/.test(name)
  )
    return "Item";
  if (hit.participantId === 0) return "Other";
  if (hit.basic || /basicattack|critattack/.test(name)) return "Auto attack";
  if (hit.spellSlot === 63 || name.includes("passive")) return "Passive";
  if (!name || name === "burning" || name.startsWith("srx_")) return "Other";
  return (["Q", "W", "E", "R"] as const)[hit.spellSlot] ?? "Other";
}

function assists(json: string | null): number[] {
  const value: unknown = json ? JSON.parse(json) : [];
  return Array.isArray(value) ? value.filter((id) => typeof id === "number") : [];
}

export function playerDeaths(events: TimelineEvent[], participantId: number): Death[] {
  return events
    .filter((e) => e.event_type === "CHAMPION_KILL" && e.victim_id === participantId)
    .map((e) => {
      const sources = new Map<string, DeathSource>();
      for (const hit of e.damage_received ?? []) {
        const kind = hitKind(hit);
        const attackerId = kind === "Turret" || kind === "Minions" ? 0 : hit.participantId;
        const key = `${attackerId}:${kind}`;
        const source = sources.get(key) ?? { attackerId, kind, physical: 0, magic: 0, true: 0 };
        sources.set(key, { ...source, ...sumDamage([source, hit]) });
      }
      const list = [...sources.values()].sort((a, b) => totalDamage(b) - totalDamage(a));
      return {
        ms: e.timestamp_ms,
        killerId: e.killer_id ?? 0,
        assistIds: assists(e.assisting_participant_ids),
        sources: list,
        dealt: e.damage_dealt,
        ...sumDamage(list),
      };
    });
}

// Champions that did the most damage before the deaths, biggest first
export function topAttackers(deaths: Death[], count: number) {
  const totals = new Map<number, number>();
  for (const source of deaths.flatMap((d) => d.sources)) {
    if (source.attackerId === 0) continue;
    totals.set(source.attackerId, (totals.get(source.attackerId) ?? 0) + totalDamage(source));
  }
  return [...totals]
    .map(([attackerId, total]) => ({ attackerId, total }))
    .sort((a, b) => b.total - a.total)
    .slice(0, count);
}

// The damage report of a kill event as the client or Match-V5 sends it
export function readHits(raw: any[]): DeathHit[] {
  return raw.map((hit) => ({
    participantId: Number(hit.participantId) || 0,
    type: String(hit.type ?? ""),
    spellName: String(hit.spellName ?? ""),
    spellSlot: Number(hit.spellSlot ?? -1),
    basic: hit.basic === true,
    physical: Number(hit.physicalDamage) || 0,
    magic: Number(hit.magicDamage) || 0,
    true: Number(hit.trueDamage) || 0,
  }));
}

// One death as stored for the summary over many games
export interface StoredDeath {
  p: number;
  ms: number;
  k: number;
  s: DamageSplit;
  turret: number;
  minions: number;
  // Damage by attacking participant
  by: Record<number, number>;
}

export function storedDeaths(rawTimeline: any): StoredDeath[] {
  const frames: any[] = rawTimeline?.info?.frames ?? rawTimeline?.frames ?? [];
  return frames
    .flatMap((frame) => frame?.events ?? [])
    .filter((event) => event?.type === "CHAMPION_KILL")
    .map((event) => {
      const death: StoredDeath = {
        p: Number(event.victimId) || 0,
        ms: Number(event.timestamp) || 0,
        k: Number(event.killerId) || 0,
        s: { physical: 0, magic: 0, true: 0 },
        turret: 0,
        minions: 0,
        by: {},
      };
      const hits = readHits(event.victimDamageReceived ?? []);
      death.s = sumDamage(hits);
      for (const hit of hits) {
        const kind = hitKind(hit);
        if (kind === "Turret") death.turret += totalDamage(hit);
        else if (kind === "Minions") death.minions += totalDamage(hit);
        else if (hit.participantId)
          death.by[hit.participantId] = (death.by[hit.participantId] ?? 0) + totalDamage(hit);
      }
      return death;
    });
}

// Your row in one game, with what the timeline holds about it
export interface DeathGame {
  participantId: number;
  championId: number;
  // Champion of every participant of the other team; the client also lists some damage by allies
  enemies: Map<number, number>;
  deaths: StoredDeath[];
}

export function summarizeDeaths(
  games: DeathGame[],
  championId: number | null,
): Omit<DeathSummary, "withoutTimeline"> {
  const yours = new Map<number, DeathSummary["yourChampions"][number]>();
  const threats = new Map<number, DeathSummary["threats"][number]>();
  const byMinute: number[] = [];
  const splits: DamageSplit[] = [];
  let count = 0;
  let turretDamage = 0;
  let minionDamage = 0;

  for (const game of games) {
    const own = game.deaths.filter((d) => d.p === game.participantId);
    const champion = yours.get(game.championId) ?? {
      championId: game.championId,
      games: 0,
      deaths: 0,
      split: { physical: 0, magic: 0, true: 0 },
    };
    champion.games++;
    champion.deaths += own.length;
    champion.split = sumDamage([champion.split, ...own.map((d) => d.s)]);
    yours.set(game.championId, champion);
    if (championId !== null && game.championId !== championId) continue;

    count++;
    const faced = (id: number) => {
      const row = threats.get(id) ?? { championId: id, damage: 0, games: 0, kills: 0 };
      threats.set(id, row);
      return row;
    };
    for (const id of new Set(game.enemies.values())) faced(id).games++;
    const threat = (participant: number) => {
      const id = game.enemies.get(participant);
      return id === undefined ? undefined : faced(id);
    };
    for (const death of own) {
      splits.push(death.s);
      turretDamage += death.turret;
      minionDamage += death.minions;
      const minute = Math.floor(death.ms / 60_000);
      while (byMinute.length <= minute) byMinute.push(0);
      byMinute[minute]++;
      const killer = threat(death.k);
      if (killer) killer.kills++;
      for (const [participant, damage] of Object.entries(death.by)) {
        const row = threat(Number(participant));
        if (row) row.damage += damage;
      }
    }
  }

  return {
    games: count,
    deaths: splits.length,
    split: sumDamage(splits),
    turretDamage,
    minionDamage,
    byMinute,
    threats: [...threats.values()]
      .filter((t) => t.damage > 0 || t.kills > 0)
      .sort((a, b) => b.damage - a.damage),
    yourChampions: [...yours.values()].sort((a, b) => b.games - a.games),
  };
}

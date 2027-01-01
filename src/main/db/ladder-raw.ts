import { setImmediate } from "node:timers/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { livePlayerKey } from "../../shared/live-identity";
import { completedPurchases, type CompletedItem } from "../../shared/completed-item";
import { skillOrder } from "../../shared/match-build";
import type { StoredLiveBody } from "../../shared/api";
import { getChampionData } from "../dragon";
import { db } from "./index";
const unpack = promisify(gunzip);
const MAX_RAW_BYTES = 64 * 1024 * 1024;

type RosterPlayer = {
  participantId: number;
  puuid: string;
  riotId: string;
  championId: number;
  teamId: number;
};

const fields = {
  abilityPower: ["abilityPower", 1],
  attackDamage: ["attackDamage", 1],
  moveSpeed: ["movementSpeed", 1],
  maxHealth: ["healthMax", 1],
  armor: ["armor", 1],
  magicResist: ["magicResist", 1],
  lifeSteal: ["lifesteal", 100],
  omnivamp: ["omnivamp", 100],
  magicPenetrationFlat: ["magicPen", 1],
  healthRegenRate: ["healthRegen", 10],
  resourceMax: ["powerMax", 1],
  resourceRegenRate: ["powerRegen", 10],
} as const;
const timelineFields = Object.entries(fields);
type Metric =
  | keyof typeof fields
  | "gold"
  | "effectiveHpPhysical"
  | "effectiveHpMagic"
  | "itemValue";
type Samples = Partial<Record<`raw_${Metric}`, number>>;

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const number = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const normalized = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

function peak(stats: Samples, metric: Metric, value: unknown) {
  if (!number(value) || value < 0 || value > 10_000_000) return;
  const key = `raw_${metric}` as const;
  stats[key] = Math.max(stats[key] ?? value, value);
}

export function collectTimelineRaw(
  payload: unknown,
  roster: readonly RosterPlayer[],
  sample: (puuid: string) => Samples,
  useLegacyRoster = false,
) {
  const raw = record(payload);
  const info = record(raw.info ?? raw);
  const participants = array(info.participants).map(record);
  const champions = new Map(roster.map((p) => [p.puuid, p.championId]));
  // The legacy LCU timeline can omit identities. Its caller verifies the game ID.
  const legacy = useLegacyRoster && participants.length === 0;
  if (
    legacy &&
    (roster.length !== 10 ||
      roster.some(
        ({ participantId, puuid }) =>
          typeof puuid !== "string" ||
          !puuid ||
          !Number.isInteger(participantId) ||
          participantId < 1 ||
          participantId > 10,
      ))
  )
    return;
  const mapped = new Map<number, string>();
  const seen = new Set<string>();
  for (const { participantId, puuid } of legacy ? roster : participants) {
    if (!number(participantId) || typeof puuid !== "string" || !champions.has(puuid)) continue;
    if (mapped.has(participantId) || seen.has(puuid)) return;
    mapped.set(participantId, puuid);
    seen.add(puuid);
  }
  for (const frame of array(info.frames).map(record)) {
    if (!number(frame.timestamp) || frame.timestamp < 60_000) continue;
    const participantFrames = record(frame.participantFrames);
    for (const id of Object.keys(participantFrames)) {
      const participantId = Number(id);
      const participant = record(participantFrames[id]);
      if (participantId !== participant.participantId) continue;
      const puuid = mapped.get(participantId);
      if (!puuid) continue;
      const stats = sample(puuid);
      const champ = record(participant.championStats);
      for (const [metric, [key, scale]] of timelineFields) {
        if (metric === "resourceMax" && champions.get(puuid) === 200) continue;
        const value = champ[key];
        if (number(value)) peak(stats, metric as keyof typeof fields, value / scale);
      }
      const { healthMax, armor, magicResist } = champ;
      if (number(healthMax) && healthMax > 0) {
        if (number(armor)) peak(stats, "effectiveHpPhysical", healthMax * (1 + armor / 100));
        if (number(magicResist))
          peak(stats, "effectiveHpMagic", healthMax * (1 + magicResist / 100));
      }
      peak(stats, "gold", participant.currentGold);
    }
  }
  if (!legacy) return mapped;
}

function itemTotal(items: ReadonlyMap<number, number>, prices: ReadonlyMap<number, number>) {
  let total = 0;
  for (const [id, count] of items) {
    if (count === 0) continue;
    const price = prices.get(id);
    if (count < 0 || price === undefined) return;
    total += count * price;
  }
  return total;
}

export function collectItemRaw(
  live: StoredLiveBody,
  roster: readonly RosterPlayer[],
  prices: ReadonlyMap<number, number>,
  sample: (puuid: string) => Samples,
) {
  const champions = getChampionData();
  const byPlayer = new Map<string, NonNullable<StoredLiveBody["itemLog"]>>();
  for (const change of live.itemLog ?? []) {
    const list = byPlayer.get(change.p) ?? [];
    list.push(change);
    byPlayer.set(change.p, list);
  }
  const matches = live.snapshot.players.map((player) => {
    const direct = roster.filter(
      (p) =>
        (player.puuid && p.puuid === player.puuid) ||
        (player.riotId && p.riotId.toLowerCase() === player.riotId.toLowerCase()),
    );
    const teamId = player.team === "ORDER" ? 100 : player.team === "CHAOS" ? 200 : 0;
    const name = normalized(player.championName);
    const byChampion = roster.filter((p) => {
      const champ = champions[p.championId];
      return (
        p.teamId === teamId &&
        (player.championId
          ? player.championId === p.championId
          : champ && name && [normalized(champ.name), normalized(champ.key)].includes(name))
      );
    });
    const [match] = direct.length ? direct : byChampion;
    const candidates = direct.length ? direct : byChampion;
    const conflict =
      match &&
      ((teamId && match.teamId !== teamId) ||
        (player.championId && match.championId !== player.championId) ||
        (direct.length === 1 && byChampion.length === 1 && match !== byChampion[0]));
    return { player, match: candidates.length === 1 && !conflict ? match : undefined };
  });
  for (const { player, match } of matches) {
    const key = livePlayerKey(player);
    if (
      !match ||
      matches.filter((p) => p.match === match || livePlayerKey(p.player) === key).length !== 1
    )
      continue;
    const final = new Map<number, number>();
    let validFinal = !player.missing?.includes("items");
    for (const item of player.items) {
      if (item.missing?.includes("count") || !Number.isSafeInteger(item.count) || item.count < 0) {
        validFinal = false;
        break;
      }
      final.set(item.id, (final.get(item.id) ?? 0) + item.count);
    }
    const stats = sample(match.puuid);
    if (validFinal) peak(stats, "itemValue", itemTotal(final, prices));
    const inventory = new Map<number, number>();
    let best: number | undefined;
    const changes = byPlayer.get(key) ?? [];
    for (let index = 0; index < changes.length; ) {
      const t = changes[index].t;
      if (!number(t)) break;
      do {
        const { id, d } = changes[index++];
        inventory.set(id, (inventory.get(id) ?? 0) + d);
      } while (changes[index]?.t === t);
      const value = itemTotal(inventory, prices);
      if (value !== undefined) best = Math.max(best ?? value, value);
      if ([...inventory.values()].some((count) => !Number.isSafeInteger(count) || count < 0)) {
        best = undefined;
        break;
      }
    }
    // Older captures can contain a gap or a restarted log. A different ending inventory
    // disqualifies that log while the explicitly observed final snapshot remains usable.
    if (
      validFinal &&
      [...new Set([...inventory.keys(), ...final.keys()])].every(
        (id) => (inventory.get(id) ?? 0) === (final.get(id) ?? 0),
      )
    )
      peak(stats, "itemValue", best);
  }
}

export async function ladderRawPatch(
  game: { gameId: number; platform: string; uploaderPuuid: string; duration: number },
  prices: ReadonlyMap<number, number> | null,
  completed?: Readonly<Record<number, number>>,
  withItemTimes = false,
  withSkillOrder = false,
) {
  await setImmediate();
  const roster = db
    .prepare(`
    SELECT participant_id AS participantId, puuid, game_name || '#' || COALESCE(tag_line, '') AS riotId,
           champion_id AS championId, team_id AS teamId
    FROM match_participants WHERE game_id = ? ORDER BY participant_id LIMIT 10
  `)
    .all(game.gameId) as RosterPlayer[];
  const values = new Map<string, Samples>();
  const skills = new Map<string, string>();
  const purchases = new Map<string, CompletedItem[]>();
  const sample = (puuid: string) => {
    const stats = values.get(puuid) ?? {};
    values.set(puuid, stats);
    return stats;
  };
  const row = db
    .prepare("SELECT raw_gz FROM match_timeline_status WHERE game_id = ? LIMIT 1")
    .get(game.gameId) as { raw_gz: Buffer | null } | undefined;
  if (row?.raw_gz) {
    try {
      const unpacked = await unpack(row.raw_gz, { maxOutputLength: MAX_RAW_BYTES });
      const raw = record(JSON.parse(unpacked.toString("utf8")));
      const matchId = record(raw.metadata).matchId;
      const expected = `${game.platform.toUpperCase()}_${game.gameId}`;
      if (matchId === expected || (matchId == null && raw.gameId === game.gameId)) {
        const mapped = collectTimelineRaw(
          raw,
          roster,
          sample,
          matchId == null && raw.gameId === game.gameId,
        );
        if (withSkillOrder && mapped?.size === 10) {
          const events = array(record(raw.info ?? raw).frames)
            .flatMap((frame) =>
              array(record(frame).events).flatMap((entry) => {
                const { type, timestamp, participantId, skillSlot, levelUpType } = record(entry);
                if (
                  type !== "SKILL_LEVEL_UP" ||
                  !number(timestamp) ||
                  timestamp < 0 ||
                  timestamp > game.duration * 1000 ||
                  !number(participantId)
                )
                  return [];
                return [
                  {
                    timestamp,
                    event_type: type,
                    participant_id: participantId,
                    skill_slot: number(skillSlot) ? skillSlot : null,
                    level_up_type: typeof levelUpType === "string" ? levelUpType : null,
                  },
                ];
              }),
            )
            .sort((a, b) => a.timestamp - b.timestamp);
          for (const [participantId, puuid] of mapped) {
            const order = skillOrder(events, participantId).join("");
            if (!/^[QWER]{1,30}$/.test(order)) continue;
            sample(puuid);
            skills.set(puuid, order);
          }
        }
        if (
          mapped?.size === 10 &&
          completed &&
          (raw.gameId == null || raw.gameId === game.gameId)
        ) {
          for (const [participantId, bought] of completedPurchases(raw, game.duration, completed)) {
            const puuid = mapped.get(participantId);
            if (!puuid) continue;
            sample(puuid);
            purchases.set(puuid, bought);
          }
        }
      }
    } catch (error) {
      console.warn(
        "[ladder] stored timeline could not be read for raw records:",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }
  if (prices) {
    try {
      const row = db
        .prepare(
          "SELECT payload FROM live_game_data WHERE game_id = ? ORDER BY recorded_at DESC LIMIT 1",
        )
        .get(game.gameId) as { payload: Buffer } | undefined;
      if (row) {
        const unpacked = await unpack(row.payload, { maxOutputLength: MAX_RAW_BYTES });
        const live = JSON.parse(unpacked.toString("utf8")) as StoredLiveBody;
        collectItemRaw(live, roster, prices, sample);
      }
    } catch (error) {
      console.warn(
        "[ladder] stored recording could not be read for raw records:",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }
  return {
    gameId: game.gameId,
    platform: game.platform,
    uploaderPuuid: game.uploaderPuuid,
    participants: [...values].flatMap(([puuid, stats]) => {
      const bought = purchases.get(puuid);
      const fastestCompletedItem = bought?.[0];
      const order = skills.get(puuid);
      if (!fastestCompletedItem && !order && !Object.keys(stats).length) return [];
      return [
        {
          puuid,
          stats,
          ...(fastestCompletedItem && { fastestCompletedItem }),
          // The server takes at most 30 per player.
          ...(withItemTimes && bought && { itemTimes: bought.slice(0, 30) }),
          ...(order && { skillOrder: order }),
        },
      ];
    }),
  };
}

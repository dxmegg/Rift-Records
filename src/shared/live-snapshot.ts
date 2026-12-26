import type {
  LiveAbility,
  LiveActivePlayer,
  LiveEvent,
  LiveFull,
  LiveItem,
  LivePlayer,
  LiveRuneRef,
  LiveSpell,
} from "./api";
import { riotIdKey, uniqueMatch } from "./live-identity";

export type LiveSessionMetadata = {
  phase: string | null;
  queueId: number | null;
  gameId: number | null;
  roster: Record<string, unknown>[];
  data?: Record<string, unknown>;
};

const rec = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number => (isNumber(value) ? value : 0);

function runeRef(v: unknown): LiveRuneRef | null {
  const r = rec(v);
  const id = num(r.id);
  if (!id && !r.displayName) return null;
  return { id, name: str(r.displayName) };
}

function liveSpell(v: unknown, id: number | null): LiveSpell {
  return { name: str(rec(v).displayName), id, key: str(rec(v).rawDescription) };
}

const fullId = (row: Record<string, unknown>) =>
  riotIdKey(str(row.riotId)) || riotIdKey(`${str(row.riotIdGameName)}#${str(row.riotIdTagLine)}`);

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// The champion a player has in the gameflow session's game data. The Live Client API gives no
// champion ids, and its players cannot be matched to the session by name (the session has none).
export function sessionChampionId(data: unknown, puuid: string): number | null {
  const game = rec(data);
  const entry = [
    ...list(game.teamOne),
    ...list(game.teamTwo),
    ...list(game.playerChampionSelections),
  ]
    .map(rec)
    .find((p) => p.puuid === puuid && num(p.championId) > 0);
  return entry ? num(entry.championId) : null;
}

export function normalizeLiveSnapshot(
  raw: Record<string, unknown>,
  session: LiveSessionMetadata,
  fetchedAt: number,
  // Full shop price of an item: the game reports only what its last combine step cost
  priceOf?: (id: number) => number | undefined,
): LiveFull {
  const gd = rec(raw.gameData);
  const ap = rec(raw.activePlayer);
  const activeId = fullId(ap) || riotIdKey(str(ap.summonerName));
  const activePuuid = str(ap.puuid);
  const activeName = str(ap.summonerName).trim().toLowerCase();
  const roster = list(raw.allPlayers).map(rec);
  const activeRow =
    (activePuuid ? uniqueMatch(roster, (p) => p.puuid === activePuuid) : undefined) ??
    uniqueMatch(
      roster,
      (p) =>
        (!activePuuid || !p.puuid) &&
        (activeId
          ? (fullId(p) || riotIdKey(str(p.summonerName))) === activeId
          : !!activeName && str(p.summonerName).trim().toLowerCase() === activeName),
    );
  const metadata = { gameflowPhase: session.phase, gameflowGameId: session.gameId };
  if (!isNumber(gd.gameTime) || gd.gameTime < 0) {
    return {
      fetchedAt,
      ...metadata,
      state: "no-game",
      game: null,
      me: null,
      players: [],
      events: [],
      raw,
    };
  }

  const players: LivePlayer[] = roster.map((p) => {
    const key = fullId(p) || riotIdKey(str(p.summonerName));
    const puuid = str(p.puuid);
    const id = uniqueMatch(session.roster, (other) =>
      puuid
        ? puuid === other.puuid
        : !!key && key === (fullId(other) || riotIdKey(str(other.summonerName))),
    );
    const scores = rec(p.scores);
    const runes = rec(p.runes);
    const items: LiveItem[] = list(p.items)
      .map(rec)
      .filter((it) => num(it.itemID) > 0)
      .map((it) => {
        // A free item is free; a paid one the price list does not know has no known value
        const price = priceOf
          ? (priceOf(num(it.itemID)) ?? (it.price === 0 ? 0 : undefined))
          : isNumber(it.price)
            ? it.price
            : undefined;
        return {
          missing: [
            ...(price === undefined ? ["price"] : []),
            ...["count", "slot"].filter((key) => !isNumber(it[key])),
            ...["consumable", "canUse"].filter((key) => typeof it[key] !== "boolean"),
          ],
          id: num(it.itemID),
          name: str(it.displayName),
          count: Math.max(1, num(it.count)),
          price: price ?? 0,
          slot: num(it.slot),
          consumable: it.consumable === true,
          canUse: it.canUse === true,
        };
      });
    const spells = rec(p.summonerSpells);
    // The game sends a bare "#" for a player whose name it hides
    const riotId =
      str(p.riotId).replace(/^#$/, "") ||
      (fullId(p) ? `${str(p.riotIdGameName)}#${str(p.riotIdTagLine)}` : "");
    const missing = [
      ...["kills", "deaths", "assists", "creepScore", "wardScore"].filter(
        (k) => !isNumber(scores[k]),
      ),
      ...["level", "respawnTimer"].filter((k) => !isNumber(p[k])),
    ];
    if (typeof p.isDead !== "boolean") missing.push("isDead");
    if (!Array.isArray(p.items)) missing.push("items", "itemValue");
    else if (
      items.some((item) => item.missing?.includes("price") || item.missing?.includes("count"))
    )
      missing.push("itemValue");
    return {
      missing,
      riotId,
      gameName: str(p.riotIdGameName) || riotId.split("#")[0],
      tagLine: str(p.riotIdTagLine) || riotId.split("#")[1] || "",
      summonerName: str(p.summonerName),
      championName: str(p.championName),
      championId: num(id?.championId) || null,
      team: str(p.team) || (isNumber(p.team) ? String(p.team) : ""),
      position: str(p.position),
      level: num(p.level),
      isBot: p.isBot === true,
      isDead: p.isDead === true,
      respawnTimer: num(p.respawnTimer),
      skinId: num(p.skinID),
      skinName: str(p.skinName),
      kills: num(scores.kills),
      deaths: num(scores.deaths),
      assists: num(scores.assists),
      creepScore: num(scores.creepScore),
      wardScore: num(scores.wardScore),
      items,
      itemValue: items.reduce((sum, it) => sum + it.price * it.count, 0),
      spellOne: liveSpell(spells.summonerSpellOne, num(id?.spell1Id) || null),
      spellTwo: liveSpell(spells.summonerSpellTwo, num(id?.spell2Id) || null),
      keystone: runeRef(runes.keystone),
      primaryTree: runeRef(runes.primaryRuneTree),
      secondaryTree: runeRef(runes.secondaryRuneTree),
      isMe: p === activeRow,
      puuid: puuid || str(id?.puuid) || null,
    };
  });

  const abilities: LiveAbility[] = (["Passive", "Q", "W", "E", "R"] as const)
    .map((key) => {
      const a = rec(rec(ap.abilities)[key]);
      return {
        key,
        name: str(a.displayName),
        level: num(a.abilityLevel),
        rankKnown: isNumber(a.abilityLevel),
      };
    })
    .filter((a) => a.name || a.rankKnown)
    // Some champions (Aphelios) send raw "{{ ... }}" templates; the view fills in the static name
    .map((a) => (a.name.includes("{{") ? { ...a, name: "" } : a));
  const full = rec(ap.fullRunes);
  const me: LiveActivePlayer | null = raw.activePlayer
    ? {
        missing: ["level", "currentGold"].filter((k) => !isNumber(ap[k])),
        riotId:
          str(ap.riotId) ||
          (fullId(ap) ? `${str(ap.riotIdGameName)}#${str(ap.riotIdTagLine)}` : ""),
        summonerName: str(ap.summonerName),
        level: num(ap.level),
        currentGold: num(ap.currentGold),
        stats: Object.fromEntries(
          Object.entries(rec(ap.championStats)).filter(
            (entry): entry is [string, number | string] =>
              isNumber(entry[1]) || typeof entry[1] === "string",
          ),
        ),
        abilities,
        keystone: runeRef(full.keystone),
        primaryTree: runeRef(full.primaryRuneTree),
        secondaryTree: runeRef(full.secondaryRuneTree),
        generalRunes: list(full.generalRunes)
          .map(runeRef)
          .filter((r): r is LiveRuneRef => r !== null),
        statRunes: list(full.statRunes)
          .map((r) => ({ id: isNumber(r) ? r : num(rec(r).id), name: str(rec(r).rawDescription) }))
          .filter((r) => r.id > 0),
        teamRelativeColors:
          typeof ap.teamRelativeColors === "boolean" ? ap.teamRelativeColors : null,
      }
    : null;

  // Events keep every field they arrive with: the named ones feed the feed, the rest go to `extra`.
  const known = new Set([
    "EventID",
    "EventName",
    "EventTime",
    "KillerName",
    "VictimName",
    "Assisters",
    "DragonType",
    "Stolen",
    "TurretKilled",
    "InhibKilled",
    "Acer",
    "AcingTeam",
    "KillStreak",
    "Recipient",
  ]);
  const rawEvents = rec(raw.events).Events;
  const events: LiveEvent[] = list(rawEvents)
    .map(rec)
    .filter((e) => typeof e.EventName === "string" && isNumber(e.EventTime))
    .map((e, index) => ({
      id: isNumber(e.EventID) ? e.EventID : -1 - index,
      name: str(e.EventName),
      time: num(e.EventTime),
      killer: e.KillerName ? str(e.KillerName) : null,
      victim: e.VictimName ? str(e.VictimName) : null,
      assisters: list(e.Assisters).map(str),
      dragonType: e.DragonType ? str(e.DragonType) : null,
      stolen: e.Stolen === true || str(e.Stolen).trim().toLowerCase() === "true",
      turret: e.TurretKilled ? str(e.TurretKilled) : null,
      inhib: e.InhibKilled ? str(e.InhibKilled) : null,
      acer: e.Acer ? str(e.Acer) : null,
      acingTeam: e.AcingTeam ? str(e.AcingTeam) : null,
      killStreak: e.KillStreak != null ? num(e.KillStreak) : null,
      recipient: e.Recipient ? str(e.Recipient) : null,
      extra: Object.fromEntries(Object.entries(rec(e)).filter(([k]) => !known.has(k))),
    }));

  return {
    fetchedAt,
    state: "in-game",
    ...metadata,
    game: {
      mode: str(gd.gameMode),
      mapName: str(gd.mapName),
      mapNumber: num(gd.mapNumber),
      mapTerrain: str(gd.mapTerrain),
      timeSec: num(gd.gameTime),
      queueId: session.queueId,
      gameId: session.gameId,
    },
    me,
    players,
    events,
    eventsAvailable: Array.isArray(rawEvents),
    raw,
    session: session.data,
  };
}

// A stored game's JSON with the players' ids and names turned into "Player N", for the inspector's
// view of stored data (it may end up in a screenshot). Covers the LCU and Match-V5 shapes; the same
// player gets the same number everywhere. No imports, so a script can test it.

const ID_KEYS = new Set([
  "puuid",
  "summonerId",
  "accountId",
  "currentAccountId",
  "summonerName",
  "gameName",
  "tagLine",
  "matchHistoryUri",
  "riotIdGameName",
  "riotIdTagline",
  // Older Match-V5 games
  "riotIdName",
  // Added by the app: the saved account the game was stored for
  "_ownerPuuid",
]);

// Ids that name one player; names and tags can be shared, so they are never used to match
const UNIQUE_KEYS = ["puuid", "summonerId", "accountId", "currentAccountId"];

type Json = unknown;

const isRecord = (value: Json): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isId = (value: Json) =>
  (typeof value === "string" && value !== "") || (typeof value === "number" && value !== 0);

export function anonymizeRaw(raw: Json): Json {
  const labels = new Map<string, string>();
  let next = 0;
  const label = (id: string) => {
    let found = labels.get(id);
    if (!found) {
      found = `Player ${++next}`;
      labels.set(id, found);
    }
    return found;
  };

  // First the players, in the order they appear: the Match-V5 list comes first, as in the game
  const collect = (value: Json, key: string | null) => {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (key === "participants" && typeof item === "string") label(item);
        else collect(item, null);
      }
    } else if (isRecord(value)) {
      if (typeof value.puuid === "string" && value.puuid !== "") {
        const player = label(value.puuid);
        for (const unique of UNIQUE_KEYS) {
          const id = value[unique];
          if (isId(id) && !labels.has(String(id))) labels.set(String(id), player);
        }
      }
      for (const [child, item] of Object.entries(value)) collect(item, child);
    }
  };

  const replace = (value: Json, key: string | null): Json => {
    if (Array.isArray(value)) {
      return value.map((item) =>
        key === "participants" && typeof item === "string" ? label(item) : replace(item, null),
      );
    }
    if (!isRecord(value)) return value;
    const own = typeof value.puuid === "string" && value.puuid !== "" ? label(value.puuid) : null;
    return Object.fromEntries(
      Object.entries(value).map(([child, item]) => [
        child,
        (ID_KEYS.has(child) || /puuid/i.test(child)) && isId(item)
          ? /owner/i.test(child)
            ? (labels.get(String(item)) ?? "Your account")
            : (own ?? labels.get(String(item)) ?? label(String(item)))
          : replace(item, child),
      ]),
    );
  };

  collect(raw, null);
  return replace(raw, null);
}

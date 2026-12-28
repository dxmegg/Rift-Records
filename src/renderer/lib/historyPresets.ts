import type { MatchFilters, MatchSort } from "../../shared/api";
import { MAX_MATCH_TAG_LENGTH } from "../../shared/match-annotations.ts";
import { QUEUE_GROUP_ARENA, QUEUE_SCOPE_IDS } from "../../shared/queues.ts";

export const HISTORY_PRESETS_KEY = "history-presets";
export const HISTORY_PRESET_NAME_LIMIT = 48;
export const HISTORY_PRESET_LIMIT = 30;
export type HistoryPresetFilters = Pick<
  MatchFilters,
  "championId" | "patch" | "queue" | "result" | "turn" | "favorites" | "tag" | "sort" | "sortDir"
>;
export type HistoryPreset = { id: string; name: string; filters: HistoryPresetFilters };

const sorts: readonly MatchSort[] = [
  "date",
  "kda",
  "kills",
  "duration",
  "score",
  "damageDealt",
  "damageTaken",
  "healing",
  "deaths",
  "cs",
  "gold",
  "doubles",
  "triples",
  "quadras",
  "pentas",
];

export function parseHistoryPresets(raw: string | null): HistoryPreset[] | null {
  try {
    const stored: unknown = JSON.parse(raw ?? "null");
    if (!stored || typeof stored !== "object" || !("version" in stored)) return [];
    // Keep an unsupported format intact when opening this profile in an older app.
    if (stored.version !== 1) return null;
    if (!("views" in stored) || !Array.isArray(stored.views)) return [];
    const views = new Map<string, HistoryPreset>();
    for (const candidate of stored.views.slice(0, HISTORY_PRESET_LIMIT)) {
      if (!candidate || typeof candidate !== "object") continue;
      const { id, name, filters } = candidate as Record<string, unknown>;
      if (
        typeof id !== "string" ||
        !id ||
        id.length > 64 ||
        typeof name !== "string" ||
        !name.trim() ||
        name.length > HISTORY_PRESET_NAME_LIMIT ||
        !filters ||
        typeof filters !== "object" ||
        views.has(id)
      )
        continue;
      const { championId, patch, queue, result, turn, favorites, tag, sort, sortDir } =
        filters as Record<string, unknown>;
      views.set(id, {
        id,
        name: name.trim(),
        filters: {
          championId:
            typeof championId === "number" && Number.isSafeInteger(championId) && championId > 0
              ? championId
              : undefined,
          patch: typeof patch === "string" && /^\d+\.\d+$/.test(patch) ? patch : undefined,
          queue:
            typeof queue === "number" &&
            Number.isSafeInteger(queue) &&
            (queue >= 0 || queue === QUEUE_GROUP_ARENA || Object.hasOwn(QUEUE_SCOPE_IDS, queue))
              ? queue
              : undefined,
          result: result === "win" || result === "loss" ? result : undefined,
          turn: turn === "comeback" || turn === "thrown" ? turn : undefined,
          favorites: favorites === true,
          tag:
            typeof tag === "string" && tag.trim() && tag.length <= MAX_MATCH_TAG_LENGTH
              ? tag.trim()
              : undefined,
          sort: sorts.find((option) => option === sort),
          sortDir: sortDir === "asc" ? "asc" : "desc",
        },
      });
    }
    return [...views.values()];
  } catch {
    // A corrupted or obsolete settings value should not prevent opening history.
    return [];
  }
}

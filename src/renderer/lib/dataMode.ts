import {
  QUEUE_SCOPE_ARAM,
  QUEUE_SCOPE_ARENA,
  QUEUE_SCOPE_MAYHEM,
  QUEUE_SCOPE_RANKED,
  QUEUE_SCOPE_SR,
} from "../../shared/queues";

export type DataMode = "mayhem" | "aram" | "sr" | "ranked" | "arena" | "all";

// Every mode in the order the switch lists them. queue: what its games are filtered by; undefined = every queue.
export const MODES: Record<
  DataMode,
  { label: string; description: string; queue: number | undefined }
> = {
  mayhem: {
    label: "ARAM Mayhem",
    description: "Mayhem games only",
    queue: QUEUE_SCOPE_MAYHEM,
  },
  aram: { label: "ARAM", description: "ARAM games only, no Mayhem", queue: QUEUE_SCOPE_ARAM },
  sr: {
    label: "Summoner's Rift",
    description: "All Rift games, bots too",
    queue: QUEUE_SCOPE_SR,
  },
  ranked: { label: "Ranked", description: "Solo/Duo and Flex only", queue: QUEUE_SCOPE_RANKED },
  arena: { label: "Arena", description: "Arena games only", queue: QUEUE_SCOPE_ARENA },
  all: { label: "All matches", description: "Every queue in your history", queue: undefined },
};

export const MODE_IDS = Object.keys(MODES) as DataMode[];

// What a mode's games can hold at all, so a page does not show an empty panel for the rest
export const modeHasRunes = (mode: DataMode) => mode !== "mayhem" && mode !== "arena";
export const modeHasAugments = (mode: DataMode) =>
  mode === "mayhem" || mode === "arena" || mode === "all";
// Riot's position codes; ARAM-style queues report none
export const ROLE_LABELS: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "Bot",
  UTILITY: "Support",
  UNKNOWN: "No role",
};

export const modeHasRoles = (mode: DataMode) =>
  mode === "sr" || mode === "ranked" || mode === "all";

export const ACTIVE_MODE_KEY = "active_mode";
export const ACTIVE_MODE_EVENT = "active-mode-changed";

// Mayhem is the app's primary mode; any other is an explicit choice stored in settings.
export const DEFAULT_MODE: DataMode = "mayhem";

export function parseMode(value: unknown): DataMode {
  return MODE_IDS.find((id) => id === value) ?? DEFAULT_MODE;
}

// Last mode seen in this window, so a consumer mounting later starts from the right value instead of flashing the default.
let lastMode: DataMode = DEFAULT_MODE;

export function getLastMode(): DataMode {
  return lastMode;
}

export function applyMode(mode: DataMode): void {
  lastMode = mode;
  // CSS keys the Mayhem accent off this attribute (see global.css).
  document.documentElement.setAttribute("data-mode", mode);
}

export function broadcastActiveMode(mode: DataMode): void {
  applyMode(mode);
  window.dispatchEvent(new CustomEvent(ACTIVE_MODE_EVENT, { detail: mode }));
}

if (typeof document !== "undefined") applyMode(DEFAULT_MODE);

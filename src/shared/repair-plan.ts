// The repair plan: which fix each scanner finding needs, and for which games. No imports, so a
// script can test it. The table follows the `fix` texts of the checks in db/scanner.ts.

export type RepairActionId =
  | "rebuild-local"
  | "download"
  | "recalculate-scores"
  | "repair-owners"
  | "merge-accounts"
  | "none";

export type RepairAction = {
  id: RepairActionId;
  label: string;
  // Sorted, each game once
  games: number[];
  needsBackup: boolean;
  source: string;
  note: string | null;
};

export type RepairFinding = { check: string; gameIds: number[] };

// rebuild-local turns into download for a game without its stored data (see buildRepairPlan)
export const REPAIR_FOR: Record<string, RepairActionId> = {
  teams: "rebuild-local",
  bans: "rebuild-local",
  timeline: "rebuild-local",
  participants: "download",
  augments: "download",
  raw: "download",
  version: "download",
  duration: "download",
  challenges: "download",
  pings: "download",
  // Download again brings the teams with the game
  "team-win": "download",
  "owner-stats": "repair-owners",
  "your-win": "repair-owners",
  score: "recalculate-scores",
  accounts: "merge-accounts",
  "riot-owner-review": "none",
  champions: "none",
  "deep-participants": "rebuild-local",
  "deep-teams": "rebuild-local",
  "deep-timeline": "rebuild-local",
  "deep-owner-win": "repair-owners",
  file: "none",
  "file-full": "none",
};

// Checks whose local rebuild reads the stored timeline rather than the stored game
const FROM_TIMELINE = new Set(["timeline", "deep-timeline"]);
// Checks whose local rebuild needs the teams in the stored game, which games saved by the old
// Riot sync lack
export const FROM_TEAMS = new Set(["teams", "bans", "deep-teams"]);

const NONE_NOTES: Record<string, string> = {
  champions: "Usually a new champion: it shows once Data Dragon has it",
  "riot-owner-review": "Review the stored Riot match owner before making any change",
  file: "Restore a backup: rows cannot mend the database file",
  "file-full": "Restore a backup: rows cannot mend the database file",
};

const ACTIONS: Record<RepairActionId, { label: string; source: string; note: string | null }> = {
  "rebuild-local": { label: "Rebuild from stored data", source: "local", note: null },
  download: {
    label: "Download again",
    source: "SGP single (refresh)",
    note: "Opens the downloader with these games; you start it there",
  },
  "recalculate-scores": { label: "Recalculate scores", source: "local", note: null },
  "repair-owners": {
    label: "Repair accounts and your stats",
    source: "local",
    note: "Runs on the whole database",
  },
  "merge-accounts": {
    label: "Merge duplicate accounts",
    source: "local",
    note: "Runs on the whole database",
  },
  none: { label: "Can't be fixed here", source: "–", note: null },
};

const ORDER = Object.keys(ACTIONS) as RepairActionId[];

// Actions the Repair button runs; download opens the downloader and none has nothing to run
export const RUNS_LOCALLY: ReadonlySet<RepairActionId> = new Set([
  "rebuild-local",
  "recalculate-scores",
  "repair-owners",
  "merge-accounts",
]);

// findings: only checks that found something. hasRaw: games with their stored game;
// hasTimelineRaw: games with their stored timeline; hasTeamsRaw: games whose stored game holds
// the teams (all with a stored game when not given)
export function buildRepairPlan(
  findings: readonly RepairFinding[],
  hasRaw: ReadonlySet<number>,
  hasTimelineRaw: ReadonlySet<number>,
  hasTeamsRaw: ReadonlySet<number> = hasRaw,
): RepairAction[] {
  const games = new Map<RepairActionId, Set<number>>();
  const notes = new Map<RepairActionId, Set<string>>();
  const add = (id: RepairActionId, gameIds: number[]) => {
    const set = games.get(id) ?? new Set<number>();
    for (const gameId of gameIds) set.add(gameId);
    games.set(id, set);
  };
  for (const finding of findings) {
    const id = REPAIR_FOR[finding.check] ?? "none";
    // A finding without games (accounts, the database file) still names its action
    if (id === "rebuild-local" && finding.gameIds.length > 0) {
      const stored = FROM_TIMELINE.has(finding.check)
        ? hasTimelineRaw
        : FROM_TEAMS.has(finding.check)
          ? hasTeamsRaw
          : hasRaw;
      const local = finding.gameIds.filter((gameId) => stored.has(gameId));
      const rest = finding.gameIds.filter((gameId) => !stored.has(gameId));
      if (local.length > 0) add("rebuild-local", local);
      if (rest.length > 0) add("download", rest);
      continue;
    }
    add(id, finding.gameIds);
    if (id === "none") {
      const note = NONE_NOTES[finding.check] ?? "No repair is known for this check";
      notes.set("none", (notes.get("none") ?? new Set()).add(note));
    }
  }
  return ORDER.filter((id) => games.has(id)).map((id) => ({
    id,
    label: ACTIONS[id].label,
    games: [...(games.get(id) ?? [])].sort((a, b) => a - b),
    needsBackup: id !== "none",
    source: ACTIONS[id].source,
    note: id === "none" ? [...(notes.get("none") ?? [])].join(". ") : ACTIONS[id].note,
  }));
}

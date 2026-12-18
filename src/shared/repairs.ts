// The repairs that exist today (Repair Center and Saved accounts), as the Repair
// Center lists them. Texts come from the code they run; see repair-job.ts.

export type RepairToolId =
  | "repair"
  | "recalculate-scores"
  | "rebuild-thresholds"
  | "teams-and-bans"
  | "timeline-fields"
  | "merge-accounts"
  | "restore-older-games";

export type RepairTool = {
  id: RepairToolId;
  title: string;
  what: string;
  risk: string;
  needsBackup: boolean;
};

export const REPAIR_TOOLS: RepairTool[] = [
  {
    id: "repair",
    title: "Repair",
    what: "Rebuilds every game's players from its stored data, works out which saved account played each game, adds accounts found that way, and rebuilds your stat lines, augments, remake flags and scores.",
    risk: "Reassigns game owners and rewrites every derived stat. Only a backup undoes it.",
    needsBackup: true,
  },
  {
    id: "recalculate-scores",
    title: "Recalculate scores",
    what: "Rescores every stored game with the current system, for your accounts and every other player.",
    risk: "Rewrites every score and badge. Only a backup brings the old ones back.",
    needsBackup: true,
  },
  {
    id: "rebuild-thresholds",
    title: "Rebuild score thresholds",
    what: "Learns what each champion usually reaches with each build from your stored games (where you have fewer games than the built-in table, its values stay), keeps the table in the app (a full export carries it), then rescores every game with it.",
    risk: "Rewrites every score and badge, and replaces the table the scores used before. Only a backup brings them back.",
    needsBackup: true,
  },
  {
    id: "teams-and-bans",
    title: "Teams and bans",
    what: "Builds team rows and bans from the stored game, for games that have none yet.",
    risk: "Adds rows only; games that already have teams are left as they are.",
    needsBackup: true,
  },
  {
    id: "timeline-fields",
    title: "Timeline fields",
    what: "Rebuilds timelines from the stored timelines, for timelines saved before the newer fields (bounties, positions, jungle camps) were read.",
    risk: "Rewrites those timelines' frames and events.",
    needsBackup: true,
  },
  {
    id: "merge-accounts",
    title: "Merge duplicate accounts",
    what: "Merges saved accounts that share a Riot ID into one, moving their games and stat lines.",
    risk: "Removes the duplicate account rows. Only a backup brings them back.",
    needsBackup: true,
  },
  {
    id: "restore-older-games",
    title: "Restore older games",
    what: "Clears games from the skipped list once they are stored after all, so downloads look at the rest again.",
    risk: "Changes only the skipped list; no game is touched.",
    needsBackup: false,
  },
];

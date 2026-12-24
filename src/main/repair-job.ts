import type { BrowserWindow } from "electron";
import type { RepairRunResult } from "../shared/api";
import {
  buildRepairPlan,
  type RepairAction,
  FROM_TEAMS,
  REPAIR_FOR,
  RUNS_LOCALLY,
} from "../shared/repair-plan";
import { unpackRaw } from "./db/payload-parse";
import type { RepairToolId } from "../shared/repairs";
import { REPAIR_TOOLS } from "../shared/repairs";
import { verifySummary } from "../shared/scan";
import * as db from "./db";
import { backfillTeamsLocal } from "./db/backfill-teams-local";
import { backfillTimelineLocal } from "./db/backfill-timeline-local";
import { invalidateAllCaches } from "./db/cache";
import { rebuildGamesFromRaw } from "./db/rebuild-games";
import { alignOwnerPuuids, rebuildParticipantsFromPayloads } from "./db/schema";
import { db as connection } from "./db";
import { missingGameIds } from "./db/scanner";
import { backfillScores } from "./db/scoring";
import { forgetDeepFindings, lastScanFindings } from "./scan-job";
import * as dragon from "./dragon";
import { jobs } from "./jobs";
import type { JobContext } from "./jobs/engine";
import { notifyGamesUpdated } from "./lcu/backfill";

// Repairs as Database Manager jobs: the existing ones from Settings one by one, and a repair plan
// from the scanner. Both write, so only one runs at a time and never beside another writer.
// The backup question is asked by the IPC handler before a job starts.

const BATCH = 50;

// The functions behind the Settings buttons, unchanged; each returns a line for the log and window
const TOOLS: Record<RepairToolId, (ctx: JobContext) => Promise<string>> = {
  repair: async (ctx) => {
    // Rescoring needs champion classes, as in the Settings handler
    await dragon.waitForChampionData();
    const ids = (
      connection
        .prepare("SELECT game_id FROM games WHERE raw_gz IS NOT NULL ORDER BY game_id")
        .all() as { game_id: number }[]
    ).map((row) => row.game_id);
    // The long step in batches, so the window answers and Stop works
    let unusable = 0;
    for (let start = 0; start < ids.length; start += BATCH) {
      await ctx.checkpoint();
      const batch = ids.slice(start, start + BATCH);
      unusable += rebuildParticipantsFromPayloads(batch).unusable;
      alignOwnerPuuids(batch);
      // Rebuilt rows come without a score
      backfillScores(batch);
      ctx.progress({ done: start + batch.length, total: ids.length });
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    if (unusable > 0) console.warn(`Repair: ${unusable} stored payloads could not be read`);
    // Games with no stored payload too: the owner's other id would pass for a new account
    alignOwnerPuuids();
    const result = db.repairPuuids(true);
    return `${result.repairedGames} games reassigned, ${result.discoveredAccounts} accounts found, ${result.rebuiltGames} games rebuilt`;
  },
  "recalculate-scores": async (ctx) => {
    await dragon.waitForChampionData();
    return `${(await db.recalculateAllScores((done, total) => ctx.progress({ done, total }))).games} games rescored`;
  },
  "teams-and-bans": async () => {
    const result = backfillTeamsLocal();
    return `${result.inserted} games got teams, ${result.skipped} already had them, ${result.errors} failed`;
  },
  "timeline-fields": async () => {
    const result = backfillTimelineLocal();
    return `${result.updated} timelines rebuilt, ${result.skipped} already up to date, ${result.errors} failed`;
  },
  "merge-accounts": async () => {
    const merged = db.mergeDuplicateAccounts().merged;
    if (merged === 0) return "0 accounts merged";
    // Moved rows can lose their score (seen on a copy): rescore the games left without one
    await dragon.waitForChampionData();
    const rescored = backfillScores(missingGameIds({ puuid: null, everything: true }, "score"));
    return `${merged} accounts merged, ${rescored} games rescored`;
  },
  "restore-older-games": async () => {
    const result = db.restoreOlderGames();
    return `${result.restored} games back from the skipped list, ${result.remaining} still skipped`;
  },
};

function finishWrite(win: BrowserWindow | null): void {
  invalidateAllCaches();
  // Also drops the home page's cache and tells the window to reload its views
  notifyGamesUpdated(win);
}

// Starts a writing job and settles with its result; busy when another writer holds the database
function startJob(
  title: string,
  win: BrowserWindow | null,
  run: (ctx: JobContext) => Promise<Extract<RepairRunResult, { ok: true }>>,
): Promise<RepairRunResult> {
  return new Promise((resolve) => {
    const started = jobs.start({
      kind: "repair",
      title,
      phases: [],
      writes: true,
      logFile: "database-manager",
      run: async (ctx) => {
        try {
          resolve(await run(ctx));
        } catch (err) {
          resolve({
            ok: false,
            reason: ctx.signal.aborted ? "stopped" : "failed",
            message: err instanceof Error ? err.message : String(err),
          });
          throw err;
        } finally {
          // A stop between batches still leaves written batches behind: the views must see them
          finishWrite(win);
        }
      },
    });
    if (!started.started) resolve({ ok: false, reason: "busy", message: started.by });
  });
}

export function runRepairTool(
  id: RepairToolId,
  win: BrowserWindow | null,
): Promise<RepairRunResult> {
  const tool = REPAIR_TOOLS.find((t) => t.id === id);
  if (!tool)
    return Promise.resolve({ ok: false, reason: "failed", message: `Unknown repair ${id}` });
  return startJob(tool.title, win, async (ctx) => {
    ctx.setPhases([{ id, label: tool.title }]);
    ctx.phase(0, tool.title);
    const summary = await TOOLS[id](ctx);
    ctx.log("info", `${tool.title}: ${summary}`);
    ctx.progress({ done: 1, total: 1 });
    return { ok: true, summary, verify: null, skipped: [] };
  });
}

export function runRepairPlanJob(
  plan: readonly RepairAction[],
  win: BrowserWindow | null,
): Promise<RepairRunResult> {
  const actions = plan.filter((action) => RUNS_LOCALLY.has(action.id));
  const gameIds = [...new Set(actions.flatMap((action) => action.games))];
  return startJob("Repair plan", win, async (ctx) => {
    ctx.setPhases(actions.map((action) => ({ id: action.id, label: action.label })));
    // Before anything changes, or before and after would both be after
    const before = db.countMissing({ puuid: null, everything: true, gameIds });
    const lines: string[] = [];
    const skipped: Array<{ gameId: number; reason: string }> = [];
    for (const [index, action] of actions.entries()) {
      await ctx.checkpoint();
      ctx.phase(index, action.label);
      if (action.id === "rebuild-local") {
        let rebuilt = 0;
        for (let start = 0; start < action.games.length; start += BATCH) {
          await ctx.checkpoint();
          const batch = action.games.slice(start, start + BATCH);
          const result = rebuildGamesFromRaw(batch);
          rebuilt += result.rebuilt;
          skipped.push(...result.skipped);
          const left = new Set(result.skipped.map((skip) => skip.gameId));
          forgetDeepFindings(batch.filter((gameId) => !left.has(gameId)));
          ctx.progress({
            phaseDone: Math.min(start + BATCH, action.games.length),
            phaseTotal: action.games.length,
          });
        }
        lines.push(`${rebuilt} games rebuilt from stored data`);
      } else if (action.id === "recalculate-scores") {
        await dragon.waitForChampionData();
        lines.push(`${backfillScores(action.games)} games rescored`);
      } else if (action.id === "repair-owners") {
        lines.push(await TOOLS.repair(ctx));
      } else {
        lines.push(await TOOLS["merge-accounts"](ctx));
      }
      ctx.log("info", `${action.label}: ${lines.at(-1)}`);
      ctx.progress({ done: index + 1, total: actions.length });
    }
    for (const skip of skipped) ctx.log("warn", `Game ${skip.gameId} skipped: ${skip.reason}`);
    const after = db.countMissing({ puuid: null, everything: true, gameIds });
    const verify = {
      games: gameIds.length,
      lines: verifySummary(before, after).map((line) => ({
        ...line,
        label: db.checkLabel(line.id),
      })),
    };
    return { ok: true, summary: lines.join("; "), verify, skipped };
  });
}

// One game rebuilt from its stored data, as the inspector asks: the same local action as a plan
export function planForGame(
  gameId: number,
): { ok: true; plan: RepairAction[] } | { ok: false; message: string } {
  const row = connection
    .prepare("SELECT raw_gz IS NOT NULL AS raw FROM games WHERE game_id = ?")
    .get(gameId) as { raw: number } | undefined;
  if (!row) return { ok: false, message: "No such game is stored" };
  if (!row.raw) return { ok: false, message: "No stored data for this game: download it again" };
  // Any check whose repair is rebuild-local gives that action for a game with its stored data
  const plan = buildRepairPlan(
    [{ check: "deep-participants", gameIds: [gameId] }],
    new Set([gameId]),
    new Set(),
  );
  return { ok: true, plan };
}

// The plan for the chosen checks of the last scan, from the database as it is now: quick checks are
// counted again over the same scope, deep findings are kept for games still stored. Nothing from
// the window but the check ids.
export function planFromLastScan(
  checks: readonly string[],
): { ok: true; plan: RepairAction[] } | { ok: false; message: string } {
  const last = lastScanFindings();
  if (!last) return { ok: false, message: "Run a scan first" };
  // Checks about accounts or the file have no games: they count when the scan found something
  const gameless = new Set(["accounts", "file"]);
  const findings = checks
    .filter((check) => check in REPAIR_FOR)
    .map((check) => ({
      check,
      gameIds: gameless.has(check) ? [] : (last.deep[check] ?? missingGameIds(last.options, check)),
    }))
    .filter((finding) =>
      gameless.has(finding.check)
        ? (last.missing[finding.check] ?? 0) > 0
        : finding.gameIds.length > 0,
    );
  const all = JSON.stringify([...new Set(findings.flatMap((finding) => finding.gameIds))]);
  const ids = (sql: string) =>
    new Set((connection.prepare(sql).all(all) as { id: number }[]).map((row) => row.id));
  const stored = ids(
    "SELECT game_id AS id FROM games WHERE game_id IN (SELECT value FROM json_each(?))",
  );
  const hasRaw = ids(
    "SELECT game_id AS id FROM games WHERE game_id IN (SELECT value FROM json_each(?)) AND raw_gz IS NOT NULL",
  );
  const hasTimelineRaw = ids(
    "SELECT game_id AS id FROM match_timeline_status WHERE game_id IN (SELECT value FROM json_each(?)) AND raw_gz IS NOT NULL",
  );
  const current = findings.map((finding) => ({
    check: finding.check,
    gameIds: finding.gameIds.filter((gameId) => stored.has(gameId)),
  }));
  // Only the games of team findings are unpacked, to see whether their stored game has teams
  const teamGames = current
    .filter((finding) => FROM_TEAMS.has(finding.check))
    .flatMap((finding) => finding.gameIds.filter((gameId) => hasRaw.has(gameId)));
  const readRaw = connection.prepare("SELECT raw_gz FROM games WHERE game_id = ?").pluck();
  const hasTeamsRaw = new Set(
    [...new Set(teamGames)].filter((gameId) =>
      Array.isArray(unpackRaw(readRaw.get(gameId) as Buffer | null)?.teams),
    ),
  );
  return { ok: true, plan: buildRepairPlan(current, hasRaw, hasTimelineRaw, hasTeamsRaw) };
}

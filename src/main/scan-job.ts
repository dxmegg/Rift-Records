import crypto from "crypto";
import fs from "fs";
import path from "path";
import { setImmediate as nextTurn } from "timers/promises";
import type { CoverageResult, MissingDataCheck, QueueCoverage, ScanResult } from "../shared/api";
import type { DeepCheckId, DeepFinding } from "../shared/deep-scan";
import { isActive } from "../shared/jobs";
import { type ScanCounts, scopeKey } from "../shared/scan";
import { getDbPath } from "./db/connection";
import {
  coverageQueues,
  coverageSteps,
  deepChecks,
  planScan,
  type ScanOptions,
  scopeGameIds,
} from "./db/scanner";
import * as dragon from "./dragon";
import { jobs } from "./jobs";
import { getLogsDir } from "./logger";
// oxlint-disable-next-line import/default -- electron-vite turns this import into a worker factory
import createDeepWorker from "./scan-deep-worker?nodeWorker";
import type { DeepWorkerInput, DeepWorkerMessage } from "./scan-deep-worker";

// The scanner as a Database Manager job: one phase per check, the window gets a turn between them.
// Deep adds the stored games and the database file, read in a worker thread.

// The last full scan of each scope, counts only (no player ids), so the next one can say what changed
const REPORT_FILE = "scan-report.json";

// The "By queue" count sits under its own key, with the per-queue rows next to the totals
type Report = Record<string, { at: number; missing: ScanCounts; queues?: QueueCoverage["queues"] }>;
const COVERAGE_KEY = "everything|by-queue";

const hash = (text: string) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 12);

function readReport(file: string): Report {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Report;
  } catch {
    // No report yet, or one from a broken write: the scan just has nothing to compare with
    return {};
  }
}

// What fixes each deep finding today; the repair plan takes over in a later step
const DEEP_FIXES: Record<DeepCheckId, string> = {
  "deep-participants":
    "Database Manager › Repair Center › Repair (rebuilds the players from the stored games)",
  "deep-teams": "Database Manager › Repair Center › Teams and bans (from the stored game)",
  "deep-owner-win": "Database Manager › Repair Center › Repair",
  "deep-timeline": "Database Manager › Repair Center › Timeline fields (from the stored timeline)",
};

function fileCheck(id: string, label: string, problems: string[]): MissingDataCheck {
  return {
    id,
    label,
    group: "file",
    severity: "high",
    text:
      problems.length === 0
        ? "SQLite finds the database file sound"
        : problems.slice(0, 5).join("; ") + (problems.length > 5 ? "; …" : ""),
    fix: problems.length === 0 ? null : "Restore a backup: rows cannot mend the file",
    unit: "problems",
    expected: 1,
    missing: problems.length,
    games: [],
  };
}

// One worker run to its end. Stop asks the worker to finish its batch, and ends it after 5 s.
// Pausing does not reach the worker: it keeps reading until done or stopped.
export function runWorker(
  input: DeepWorkerInput,
  signal: AbortSignal,
  onMessage: (message: DeepWorkerMessage) => void,
): Promise<{ peakHeapBytes: number; stopped: boolean }> {
  return new Promise((resolve, reject) => {
    const worker = createDeepWorker({ workerData: input });
    let kill: ReturnType<typeof setTimeout> | null = null;
    const onAbort = () => {
      worker.postMessage("stop");
      kill = setTimeout(() => void worker.terminate(), 5000);
    };
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    const finish = () => {
      signal.removeEventListener("abort", onAbort);
      if (kill) clearTimeout(kill);
    };
    worker.on("message", (message: DeepWorkerMessage) => {
      if (message.type !== "done") return onMessage(message);
      finish();
      resolve(message);
    });
    worker.on("error", (err) => {
      finish();
      reject(err);
    });
    worker.on("exit", (code) => {
      finish();
      // After done this changes nothing: the promise is settled
      if (code !== 0) reject(new Error(`The worker stopped (exit code ${code})`));
    });
  });
}

// What the last whole scan looked at, and every game each deep check found (the page gets only the
// newest 100). The repair plan starts from here; quick checks are counted again when it is made.
type LastScan = { options: ScanOptions; deep: Record<string, number[]>; missing: ScanCounts };
let lastScan: LastScan | null = null;

export function lastScanFindings(): LastScan | null {
  return lastScan;
}

// Games rebuilt from their stored data no longer hold the deep findings the scan saw in them
export function forgetDeepFindings(gameIds: readonly number[]): void {
  if (!lastScan) return;
  const fixed = new Set(gameIds);
  for (const check of Object.keys(lastScan.deep)) {
    lastScan.deep[check] = lastScan.deep[check].filter((gameId) => !fixed.has(gameId));
  }
}

export function runScanJob(options: ScanOptions): Promise<ScanResult> {
  if (jobs.state().jobs.some((job) => job.kind === "scan" && isActive(job))) {
    return Promise.resolve({ ok: false, reason: "busy", message: "A scan is already running" });
  }
  const mode = options.mode ?? "quick";
  const knownChampions = Object.keys(dragon.getChampionData()).map(Number);
  const title =
    mode === "integrity"
      ? "Database file · full check"
      : `${mode === "deep" ? "Deep database scan" : "Database scan"}${options.only ? ` · ${options.only}` : ""}`;
  return new Promise((resolve) => {
    const started = jobs.start({
      kind: "scan",
      title,
      phases: [],
      writes: false,
      logFile: "database-manager",
      run: async (ctx) => {
        try {
          const startedAt = performance.now();
          const planned = planScan({ ...options, knownChampions });
          const games = planned.games;
          const steps = mode === "integrity" ? [] : planned.steps;
          const extra =
            mode === "deep"
              ? ["Read stored games", "Database file check"]
              : mode === "integrity"
                ? ["Database file (full check)"]
                : [];
          const total = steps.length + extra.length;
          ctx.setPhases([
            ...steps.map((step) => ({ id: step.id, label: step.label })),
            ...extra.map((label) => ({ id: label, label })),
          ]);
          ctx.log("info", `${title} of ${games} games, ${total} checks`);
          const checks: MissingDataCheck[] = [];
          for (const [index, step] of steps.entries()) {
            await ctx.checkpoint();
            ctx.phase(index, step.label);
            checks.push(step.run());
            ctx.progress({ done: index + 1, total });
            // Lets the window paint and answer between checks
            await nextTurn();
          }
          const dbPath = getDbPath();
          const deepFindings: DeepFinding[] = [];
          let phase = steps.length;
          if (mode === "deep") {
            await ctx.checkpoint();
            ctx.phase(phase, "Read stored games");
            const gameIds = scopeGameIds(options);
            const findings = deepFindings;
            let read = 0;
            const run = await runWorker(
              { task: "games", dbPath, gameIds },
              ctx.signal,
              (message) => {
                if (message.type === "findings") {
                  findings.push(...message.findings);
                  read += message.read;
                } else if (message.type === "progress") {
                  ctx.progress({ phaseDone: message.done, phaseTotal: message.total });
                }
              },
            );
            ctx.log(
              "info",
              `Read ${read} stored games, ${findings.length} findings, worker heap peak ${Math.round(run.peakHeapBytes / 1048576)} MB`,
            );
            checks.push(...deepChecks(findings, read, DEEP_FIXES));
            phase++;
            ctx.progress({ done: phase, total });
          }
          if (mode !== "quick") {
            await ctx.checkpoint();
            const full = mode === "integrity";
            ctx.phase(phase, full ? "Database file (full check)" : "Database file check");
            const fileStartedAt = performance.now();
            let problems: string[] = [];
            await runWorker({ task: "file", dbPath, full }, ctx.signal, (message) => {
              if (message.type === "file") problems = message.problems;
            });
            ctx.log(
              "info",
              `${full ? "integrity_check" : "quick_check + foreign_key_check"}: ${problems.length} problems in ${Math.round(performance.now() - fileStartedAt)} ms`,
            );
            checks.push(
              full
                ? fileCheck("file-full", "Database file (full check)", problems)
                : fileCheck("file", "Database file", problems),
            );
            ctx.progress({ done: total, total });
          }
          // A stop asked during the worker ends the job here, as a stopped scan
          await ctx.checkpoint();
          const missing = Object.fromEntries(checks.map((check) => [check.id, check.missing]));
          if (!options.only && mode !== "integrity") {
            const deep: Record<string, number[]> = {};
            for (const finding of deepFindings) (deep[finding.check] ??= []).push(finding.gameId);
            lastScan = { options: { ...options, knownChampions }, deep, missing };
          }
          const gaps = checks.filter((check) => check.missing > 0).length;
          ctx.log("info", `Done: ${gaps} of ${checks.length} checks found gaps`);
          let previous: { at: number; missing: ScanCounts } | undefined;
          if (!options.only && mode !== "integrity") {
            const file = path.join(getLogsDir(), REPORT_FILE);
            const report = readReport(file);
            // A deep scan has more checks, so it compares with the last deep scan
            const key = scopeKey(options, hash) + (mode === "deep" ? "|deep" : "");
            previous = report[key];
            report[key] = { at: Date.now(), missing };
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, JSON.stringify(report, null, 2));
          }
          resolve({
            ok: true,
            scan: {
              games,
              checks,
              tookMs: Math.round(performance.now() - startedAt),
              at: Date.now(),
              previous,
            },
          });
        } catch (err) {
          resolve({
            ok: false,
            reason: ctx.signal.aborted ? "stopped" : "failed",
            message: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      },
    });
    if (!started.started) resolve({ ok: false, reason: "busy", message: started.by });
  });
}

export function lastCoverage(): QueueCoverage | null {
  const entry = readReport(path.join(getLogsDir(), REPORT_FILE))[COVERAGE_KEY];
  return entry?.queues ? { at: entry.at, queues: entry.queues } : null;
}

// The "By queue" view's count: every stored game, one step per check grouped by queue
export function runCoverageJob(): Promise<CoverageResult> {
  if (jobs.state().jobs.some((job) => job.kind === "scan" && isActive(job))) {
    return Promise.resolve({ ok: false, reason: "busy", message: "A scan is already running" });
  }
  return new Promise((resolve) => {
    const started = jobs.start({
      kind: "scan",
      title: "Database scan · by queue",
      phases: [],
      writes: false,
      logFile: "database-manager",
      run: async (ctx) => {
        try {
          const startedAt = performance.now();
          const steps = coverageSteps();
          ctx.setPhases(steps.map((step) => ({ id: step.id, label: step.label })));
          const results = [];
          for (const [index, step] of steps.entries()) {
            await ctx.checkpoint();
            ctx.phase(index, step.label);
            results.push({ id: step.id, rows: step.run() });
            ctx.progress({ done: index + 1, total: steps.length });
            await nextTurn();
          }
          const queues = coverageQueues(results);
          const tookMs = Math.round(performance.now() - startedAt);
          ctx.log("info", `Counted ${queues.length} queues in ${tookMs} ms`);
          const missing = Object.fromEntries(
            results.map(({ id, rows }) => [id, rows.reduce((sum, row) => sum + row.missing, 0)]),
          );
          const coverage = { at: Date.now(), queues };
          const file = path.join(getLogsDir(), REPORT_FILE);
          const report = readReport(file);
          report[COVERAGE_KEY] = { at: coverage.at, missing, queues };
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, JSON.stringify(report, null, 2));
          resolve({ ok: true, coverage: { ...coverage, tookMs } });
        } catch (err) {
          resolve({
            ok: false,
            reason: ctx.signal.aborted ? "stopped" : "failed",
            message: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      },
    });
    if (!started.started) resolve({ ok: false, reason: "busy", message: started.by });
  });
}

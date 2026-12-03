import crypto from "crypto";
import fs from "fs";
import path from "path";
import { setImmediate as nextTurn } from "timers/promises";
import type { ScanResult } from "../shared/api";
import { isActive } from "../shared/jobs";
import type { ScanCounts } from "../shared/scan";
import { planScan, type ScanOptions } from "./db/scanner";
import * as dragon from "./dragon";
import { jobs } from "./jobs";
import { getLogsDir } from "./logger";

// The scanner as a Database Manager job: one phase per check, the window gets a turn between them

// The last full scan of each scope, counts only (no player ids), so the next one can say what changed
const REPORT_FILE = "scan-report.json";

type Report = Record<string, { at: number; missing: ScanCounts }>;

// The account goes in hashed: the file sits in the logs folder, which gets handed on
function scopeKey(options: ScanOptions): string {
  const account = options.puuid
    ? crypto.createHash("sha256").update(options.puuid).digest("hex").slice(0, 12)
    : "all";
  return `${account}|${options.queue ?? "visible"}`;
}

function readReport(file: string): Report {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as Report;
  } catch {
    // No report yet, or one from a broken write: the scan just has nothing to compare with
    return {};
  }
}

export function runScanJob(options: ScanOptions): Promise<ScanResult> {
  if (jobs.state().jobs.some((job) => job.kind === "scan" && isActive(job))) {
    return Promise.resolve({ ok: false, reason: "busy", message: "A scan is already running" });
  }
  const knownChampions = Object.keys(dragon.getChampionData()).map(Number);
  return new Promise((resolve) => {
    const started = jobs.start({
      kind: "scan",
      title: options.only ? `Database scan · ${options.only}` : "Database scan",
      phases: [],
      writes: false,
      logFile: "database-manager",
      run: async (ctx) => {
        try {
          const startedAt = performance.now();
          const { games, steps } = planScan({ ...options, knownChampions });
          ctx.setPhases(steps.map((step) => ({ id: step.id, label: step.label })));
          ctx.log("info", `Scan of ${games} games, ${steps.length} checks`);
          const checks = [];
          for (const [index, step] of steps.entries()) {
            await ctx.checkpoint();
            ctx.phase(index, step.label);
            checks.push(step.run());
            ctx.progress({ done: index + 1, total: steps.length });
            // Lets the window paint and answer between checks
            await nextTurn();
          }
          const missing = Object.fromEntries(checks.map((check) => [check.id, check.missing]));
          const gaps = checks.filter((check) => check.missing > 0).length;
          ctx.log("info", `Done: ${gaps} of ${checks.length} checks found gaps`);
          let previous: { at: number; missing: ScanCounts } | undefined;
          if (!options.only) {
            const file = path.join(getLogsDir(), REPORT_FILE);
            const report = readReport(file);
            const key = scopeKey(options);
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

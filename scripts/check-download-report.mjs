// node --no-warnings scripts/check-download-report.mjs
import assert from "node:assert/strict";
import { buildReport } from "../src/shared/data-download.ts";

const puuid = "aB3dE5fG7hI9jK1lM3nO5pQ7rS9tU1vW3xY5zA7bC9dE1fG3hI5jK7lM9nO1pQ3rS5tU7vW9xY1zA3bC";
const row = (gameId, result, reason = null, account = "Gracz#EUNE") => ({
  at: 2_000,
  gameId,
  queueId: 2400,
  account,
  source: "sgp-single",
  result,
  added: result === "saved" ? "summary + timeline" : "",
  reason,
});
const state = {
  progress: {
    phase: "done",
    source: "sgp-single",
    mode: "missing",
    stepIndex: 1,
    stepCount: 1,
    step: "Done",
    account: "Gracz#EUNE",
    accountIndex: 2,
    accountCount: 2,
    done: 1,
    skipped: 2,
    failed: 1,
    total: 4,
    skippedAtOnce: 0,
    bytes: 3 * 1024 * 1024,
    startedAt: 1_000,
    endedAt: 1_000 + 125_000,
    waitUntil: null,
    cancelled: false,
    riot: null,
    stepResults: [{ source: "sgp-single", mode: "missing", done: 1, skipped: 2, failed: 1 }],
  },
  rows: [
    row(11, "saved"),
    row(12, "skipped", "Not there, set aside: SGP 404"),
    row(13, "skipped", "Not there, set aside: SGP 404", "Drugi#EUW"),
    row(14, "failed", `Gracz#EUNE answered 500 for ${puuid}`, "Drugi#EUW"),
    row(1000000001, "skipped", "Not there: 404 /game-timelines/1000000001"),
    row(1000000002, "skipped", "Not there: 404 /game-timelines/1000000002"),
  ],
  options: { source: "sgp-single", mode: "missing", scope: "all", filter: { patch: "16.23" } },
  verify: { lines: [{ id: "timeline", label: "Timeline", before: 3, after: 1 }], games: 4 },
  canContinue: false,
};

const report = buildReport(state, ["Gracz#EUNE", "Drugi#EUW"]);
// No player name or id
assert.ok(!report.includes("Gracz"), report);
assert.ok(!report.includes("Drugi"), report);
assert.ok(!report.includes(puuid), report);
assert.ok(!report.includes(puuid.slice(0, 40)), report);
// What the run did
assert.ok(report.includes("Account 1"), report);
assert.ok(report.includes("1. SGP single · Fill gaps: 1 saved, 2 skipped, 1 failed"), report);
assert.ok(report.includes("Not there, set aside: SGP 404 · 2"), report);
assert.ok(report.includes("Timeline 3 → 1"), report);
assert.ok(report.includes("targets: patch 16.23"), report);
assert.ok(report.includes("2 min 5 s"), report);
assert.ok(report.includes("3.0 MB"), report);
assert.ok(report.includes("Failed games: 14"), report);
// The same reason for different games is one line
assert.ok(report.includes("Not there: 404 /game-timelines/(game) · 2"), report);
// Nothing has run yet
assert.equal(buildReport({ ...state, progress: null }, []), "No download has run in this session.");
console.log("download report checks passed");

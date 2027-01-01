import assert from "node:assert/strict";
import {
  SOURCE_MODES,
  stepFailureEndsRun,
  downloadSpeed,
  jobProgress,
  riotGamesPerMinute,
  riotRequestsPerGame,
  isRiotSource,
  pushCapped,
  applyTargetFilter,
  checkTargetFilter,
  dayRange,
  describeFilter,
  onlyIdFilter,
  parseGameIds,
  patchOf,
  planTotals,
  preflightBlocks,
  failedGameIds,
  NO_TARGETS,
  targetsFilter,
  MAX_STEPS,
  checkSteps,
  stepsOf,
  continueOptions,
  buildReport,
} from "../src/shared/data-download.ts";
import {
  RIOT_LIMITS,
  finishAt,
  nextSlot,
  scaleLimits,
  windowUsage,
} from "../src/shared/rate-limit.ts";
import { planBatches, retryAfterMs, sgpPageIds } from "../src/shared/bulk-download.ts";
import { fullDataMiss } from "../src/shared/full-data.ts";

assert.deepEqual(sgpPageIds(["EUW1_12", 34, "56"]), [12, 34, 56]);
assert.deepEqual(sgpPageIds([]), []);
assert.throws(() => sgpPageIds({ ids: [] }), /invalid list/);
assert.throws(() => sgpPageIds(["EUW1_12", "EUW1_0"]), /invalid match ID/);
import {
  SOURCE_CAPABILITIES,
  SMART_FILL_ORDER,
  canFill,
  smartFillSteps,
  splitSmartFill,
} from "../src/shared/source-capabilities.ts";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM } from "../src/shared/queues.ts";

// Pacing, progress, targets and resume
// 80% of the personal key: 16 per second, 80 per two minutes
const paced = scaleLimits(RIOT_LIMITS, 0.8);
assert.deepEqual(paced, [
  { max: 16, windowMs: 1_000 },
  { max: 80, windowMs: 120_000 },
]);
assert.equal(scaleLimits([{ max: 1, windowMs: 1 }], 0.5)[0].max, 1);

// The 17th request in a second waits for the window
const starts = Array.from({ length: 16 }, (_, i) => 1_000 + i);
assert.equal(nextSlot(starts, 1_020, paced), 1_000 + 1_000 + 100);
assert.equal(nextSlot(starts.slice(0, 15), 1_020, paced), 1_020);

// Usage counts only what is inside each window
const usage = windowUsage([0, 500, 1_600, 1_900], 2_000, paced);
assert.deepEqual(
  usage.map((w) => w.used),
  [2, 4],
);

// Only the newest rows stay
const list = [1, 2, 3];
pushCapped(list, [4, 5], 4);
assert.deepEqual(list, [2, 3, 4, 5]);

// The LCU timeline never replaces a stored timeline; nothing can refresh LCU game details
assert.deepEqual(SOURCE_MODES["lcu-timeline"], ["missing"]);
assert.deepEqual(SOURCE_MODES["lcu-details"], ["new"]);
assert.equal(isRiotSource("match-v5-ids"), true);
assert.equal(isRiotSource("sgp-bulk"), false);

const progress = {
  phase: "downloading",
  source: "sgp-single",
  mode: "missing",
  step: "",
  account: "a#b",
  accountIndex: 1,
  accountCount: 1,
  done: 30,
  skipped: 5,
  failed: 5,
  total: 100,
  bytes: 10 * 1024 * 1024,
  startedAt: 0,
  endedAt: null,
  waitUntil: null,
  cancelled: false,
  skippedAtOnce: 0,
  riot: null,
};
assert.ok(Math.abs(downloadSpeed(progress, 120_000) - 10 / 120) < 1e-9);
assert.equal(downloadSpeed({ ...progress, endedAt: 0 }, 99), 0);

// The Match-V5 run of 2026-12-03: 1077 Mayhem games set aside at once stay out of the bar
assert.deepEqual(
  jobProgress({ done: 58, skipped: 1077, failed: 0, total: 1584, skippedAtOnce: 1077 }),
  { done: 58, total: 507 },
);
assert.deepEqual(jobProgress(progress), { done: 40, total: 100 });

// 80 requests per 2 minutes is 40 a minute; Fill gaps asks for the timeline too
assert.equal(riotGamesPerMinute(paced, "refresh"), 40);
assert.equal(riotGamesPerMinute(paced, "missing"), 20);
assert.equal(riotRequestsPerGame("new"), 1);

// Time left follows the limits: with the 2-minute window full, 80 more requests need
// another window, whatever the speed so far
const full = Array.from({ length: 80 }, (_, i) => i * 50);
assert.equal(finishAt([], 0, 1, paced), 0);
assert.equal(finishAt(full, 4_000, 1, paced), 120_100);
assert.ok(finishAt(full, 4_000, 80, paced) >= 120_100 + 79 * 50);
assert.ok(finishAt(full, 4_000, 81, paced) >= 240_000);

// ---- download targets ----

const g = (id, at, queue, version) => ({
  game_id: id,
  game_creation: at,
  queue_id: queue,
  game_version: version,
});
const games = [g(1, 1000, 2400, "16.23.1.2"), g(2, 2000, 450, "16.22.5.1"), g(3, 3000, 2400, null)];

assert.equal(patchOf("16.23.734.1234"), "16.23");
assert.equal(patchOf(null), null);
for (const [filter, expected] of [
  [undefined, [1, 2, 3]],
  [{ gameIds: [3, 1] }, [1, 3]],
  [{ from: 2000, to: 3000 }, [2, 3]],
  [{ patch: "16.23" }, [1]],
  [{ queueId: 2400 }, [1, 3]],
  [{ patch: "15.1" }, []],
]) {
  const ids = applyTargetFilter(games, filter).map((game) => game.game_id);
  assert.deepEqual(ids, expected, `Download targets: ${JSON.stringify(filter) ?? "all"}`);
}

assert.equal(onlyIdFilter({ gameIds: [1] }), true);
assert.equal(onlyIdFilter({ gameIds: [1], patch: "16.23" }), false);
assert.equal(onlyIdFilter(undefined), true);

assert.deepEqual(parseGameIds("1234567890, EUN1_1234567891\n1234567890; abc  -5"), {
  ids: [1234567890, 1234567891],
  invalid: ["abc", "-5"],
});
assert.deepEqual(parseGameIds("   "), { ids: [], invalid: [] });

assert.equal(checkTargetFilter("x"), null);
assert.equal(checkTargetFilter({ gameIds: [1.5] }), null);
assert.equal(checkTargetFilter({ from: 5, to: 1 }), null);
assert.equal(checkTargetFilter({ patch: "16" }), null);
assert.equal(checkTargetFilter({ gameIds: Array.from({ length: 5001 }, (_, i) => i + 1) }), null);
assert.deepEqual(checkTargetFilter({ patch: "16.23", queueId: 2400 }), {
  patch: "16.23",
  queueId: 2400,
});
assert.deepEqual(checkTargetFilter({}), {});
// Unknown keys from the window don't pass through
assert.deepEqual(checkTargetFilter({ patch: "16.23", extra: 1 }), { patch: "16.23" });

assert.equal(describeFilter(undefined), "targets: all");
assert.equal(
  describeFilter({ gameIds: [1, 2, 3], patch: "16.23" }),
  "targets: 3 game ids, patch 26.23",
);

// One local day from-to covers the whole day (a day without a clock change)
const day = dayRange("2026-11-10", "2026-11-10");
assert.equal(day.from, new Date(2026, 10, 10).getTime());
assert.equal(day.to - day.from, 86_400_000 - 1);
assert.deepEqual(dayRange("", ""), {});
assert.deepEqual(Object.keys(dayRange("2026-11-10", "")), ["from"]);

// ---- check and plan ----

const check = (status) => ({ id: "client", label: "League client", status, detail: "" });
assert.equal(preflightBlocks([check("ok"), check("warn")]), false);
assert.equal(preflightBlocks([check("ok"), check("fail")]), true);

const acc = (games) => ({ account: "A", games, setAside: 0, notOnSource: 0, note: null });
assert.deepEqual(planTotals([acc(10), acc(5)], null), {
  accounts: [acc(10), acc(5)],
  total: 15,
  riotMinutes: null,
});
assert.equal(planTotals([acc(10), acc(null)], 2).total, null);
assert.equal(planTotals([acc(10), acc(1)], 2).riotMinutes, 6);

// ---- retry failed ----
const row = (gameId, result, at) => ({
  at,
  gameId,
  queueId: null,
  account: "A",
  source: "sgp-single",
  result,
  added: "",
  reason: null,
});
assert.deepEqual(
  failedGameIds(
    [row(1, "failed", 5), row(2, "saved", 6), row(3, "failed", 1), row(1, "failed", 7)],
    5,
  ),
  [1],
);
assert.deepEqual(failedGameIds([], 0), []);

// ---- targets as typed in the window ----
assert.deepEqual(targetsFilter(NO_TARGETS, false), { filter: undefined, invalid: [], error: null });
const typed = { ids: "1, x", from: "2026-11-10", to: "", patch: "16.23", queueId: 2400 };
assert.deepEqual(targetsFilter(typed, false), {
  filter: { gameIds: [1], from: new Date(2026, 10, 10).getTime(), patch: "16.23", queueId: 2400 },
  invalid: ["x"],
  error: "Fix or remove the entries that are not game ids.",
});
// Only bad entries: never an empty filter that would download everything
assert.equal(
  targetsFilter({ ...NO_TARGETS, ids: "EUW1-123" }, false).error,
  "Fix or remove the entries that are not game ids.",
);
const tooMany = Array.from({ length: 5001 }, (_, i) => i + 1).join(" ");
assert.equal(targetsFilter({ ...NO_TARGETS, ids: tooMany }, false).error, "At most 5000 game ids.");
// New games: only the ids go out, whatever else is typed
assert.deepEqual(targetsFilter(typed, true).filter, { gameIds: [1] });
assert.equal(
  targetsFilter({ ...NO_TARGETS, patch: "16" }, false).error,
  "A patch looks like 26.23.",
);
// Typed as shown or as stored; 26.1 and 26.10 stay apart; before 2025 both forms are the same
for (const [typedPatch, stored] of [
  ["26.23", "16.23"],
  [" 16.23 ", "16.23"],
  ["26.1", "16.1"],
  ["26.01", "16.1"],
  ["26.10", "16.10"],
  ["25.4", "15.4"],
  ["14.23", "14.23"],
  ["", undefined],
  ["26.", undefined],
]) {
  assert.equal(targetsFilter({ ...NO_TARGETS, patch: typedPatch }, false).filter?.patch, stored);
}
assert.equal(
  targetsFilter({ ...NO_TARGETS, from: "2026-11-11", to: "2026-11-10" }, false).error,
  "The start date is after the end date.",
);

// ---- several steps in one run ----

const bulk = { source: "sgp-bulk", mode: "missing" };
const lcu = { source: "lcu-timeline", mode: "missing" };
assert.equal(checkSteps([]), null);
assert.equal(checkSteps("x"), null);
assert.equal(checkSteps(Array.from({ length: MAX_STEPS + 1 }, () => bulk)), null);
assert.equal(MAX_STEPS, 6);
// A mode the source cannot do, or an unknown source
assert.equal(checkSteps([{ source: "lcu-timeline", mode: "refresh" }]), null);
assert.equal(checkSteps([{ source: "toString", mode: "missing" }]), null);
// New games only as the first step
assert.equal(checkSteps([bulk, { source: "match-v5", mode: "new" }]), null);
assert.deepEqual(checkSteps([{ source: "lcu-details", mode: "new" }, bulk]), [
  { source: "lcu-details", mode: "new" },
  bulk,
]);
// Unknown keys are dropped
assert.deepEqual(checkSteps([{ ...bulk, extra: 1 }, lcu]), [bulk, lcu]);
// Without steps the run is the one source and mode it names
assert.deepEqual(stepsOf({ source: "sgp-single", mode: "refresh", scope: "all" }), [
  { source: "sgp-single", mode: "refresh" },
]);
assert.deepEqual(stepsOf({ ...bulk, scope: "all", steps: [bulk, lcu] }), [bulk, lcu]);

// ---- continue after a stop ----

const three = {
  source: "sgp-bulk",
  mode: "missing",
  scope: "all",
  filter: { patch: "16.23" },
  steps: [bulk, { source: "sgp-single", mode: "refresh" }, lcu],
};
// Stopped in step 2 of 3 at the fourth account, two games of it done
const resumed = continueOptions({ options: three, stepIndex: 1, accountIndex: 3, doneIds: [5, 6] });
assert.deepEqual(resumed.steps, [
  { source: "sgp-single", mode: "refresh", fromAccount: 3, skipIds: [5, 6] },
  lcu,
]);
assert.deepEqual(
  [resumed.source, resumed.mode, resumed.filter],
  ["sgp-single", "refresh", { patch: "16.23" }],
);
// Gap fills count again from the database: no list of their own, the user's targets stay
const gaps = continueOptions({ options: three, stepIndex: 0, accountIndex: 0, doneIds: [1] });
assert.deepEqual(gaps.steps[0], { ...bulk, fromAccount: 0 });
assert.deepEqual(gaps.filter, { patch: "16.23" });
// Stopped again in the same step: the games done in both runs are left out
const again = continueOptions({ options: resumed, stepIndex: 0, accountIndex: 5, doneIds: [7] });
assert.deepEqual(again.steps[0], {
  source: "sgp-single",
  mode: "refresh",
  fromAccount: 5,
  skipIds: [5, 6, 7],
});
// One source without steps
assert.deepEqual(
  continueOptions({
    options: { source: "sgp-single", mode: "refresh", scope: "current" },
    stepIndex: 0,
    accountIndex: 0,
    doneIds: [9],
  }).steps,
  [{ source: "sgp-single", mode: "refresh", fromAccount: 0, skipIds: [9] }],
);

// A failed step hands over to the next one; a stop or the last step ends the run
assert.equal(stepFailureEndsRun({ aborted: false, stepIndex: 0, stepCount: 4 }), false);
assert.equal(stepFailureEndsRun({ aborted: true, stepIndex: 0, stepCount: 4 }), true);
assert.equal(stepFailureEndsRun({ aborted: false, stepIndex: 3, stepCount: 4 }), true);
assert.equal(stepFailureEndsRun({ aborted: false, stepIndex: 0, stepCount: 1 }), true);

// Batching and retry headers
{
  const ids = Array.from({ length: 120 }, (_, i) => 1000 + i);

  // Only runs of 50 positions that hold a game we lack are fetched
  assert.deepEqual(planBatches(ids, new Set([1000])), [{ startIndex: 0, count: 50 }]);
  assert.deepEqual(planBatches(ids, new Set([1119])), [{ startIndex: 100, count: 20 }]);
  assert.deepEqual(planBatches(ids, new Set([1010, 1060, 1110])), [
    { startIndex: 0, count: 50 },
    { startIndex: 50, count: 50 },
    { startIndex: 100, count: 20 },
  ]);
  assert.deepEqual(planBatches(ids, new Set()), []);
  assert.deepEqual(planBatches(ids, new Set([5])), []); // a game the service no longer lists

  // Rate limit pause: seconds, a date, or the fallback
  assert.equal(retryAfterMs("7"), 7000);
  assert.equal(retryAfterMs(null), 30_000);
  assert.equal(retryAfterMs("soon", 5000), 5000);
  assert.equal(retryAfterMs(new Date(10_000).toUTCString(), 1, 4_000), 6000);
  assert.equal(retryAfterMs(new Date(1_000).toUTCString(), 1, 4_000), 0);
}

// Riot request windows
{
  const starts = [];
  for (let i = 0; i < 250; i++) starts.push(nextSlot(starts, 0));
  for (const { max, windowMs } of RIOT_LIMITS) {
    starts.forEach((at, i) => {
      if (i >= max)
        assert.ok(at - starts[i - max] > windowMs, `${max} per ${windowMs} broken at ${i}`);
    });
  }
  assert.equal(starts[19], 0, "a burst of 20 goes out at once");
  assert.ok(starts[99] < 10_000, "100 requests take seconds, not minutes");
  assert.equal(nextSlot([], 5), 5);
}

// Missing match details
{
  const HOUR = 60 * 60 * 1000;

  // Throttled or down: ask again soon, whatever the game's age
  assert.equal(fullDataMiss(429, 100 * HOUR), "later");
  assert.equal(fullDataMiss(503, 1 * HOUR), "later");
  // A fresh game may not be written yet
  assert.equal(fullDataMiss(404, 2 * HOUR), "next-round");
  // A game played while the app was off is not set aside before three days
  assert.equal(fullDataMiss(404, 48 * HOUR), "session");
  assert.equal(fullDataMiss(404, 73 * HOUR), "set-aside");
  // Only a clear "not there" sets a game aside
  assert.equal(fullDataMiss(null, 100 * HOUR), "session");
  assert.equal(fullDataMiss(403, 100 * HOUR), "session");
}

// Fallback sources
{
  // Every source the downloader knows has a row
  assert.deepEqual(Object.keys(SOURCE_CAPABILITIES).sort(), Object.keys(SOURCE_MODES).sort());
  for (const [source, row] of Object.entries(SOURCE_CAPABILITIES)) assert.equal(row.source, source);
  // Match-V5 has no Mayhem; the history service and Match-V5 do not hold custom Mayhem
  for (const queue of MAYHEM_QUEUE_IDS) assert.equal(canFill("match-v5", queue), false);
  assert.equal(canFill("sgp-single", 2400), true);
  for (const source of ["sgp-bulk", "sgp-single", "match-v5", "match-v5-ids"])
    assert.equal(canFill(source, QUEUE_ID_MAYHEM_CUSTOM), false);
  assert.equal(canFill("match-v5", 450), true);
  // Smart fill only uses sources that can fill gaps, Match-V5 before the client's timeline (D1)
  for (const source of SMART_FILL_ORDER) assert.ok(SOURCE_MODES[source].includes("missing"));
  assert.deepEqual(SMART_FILL_ORDER, ["sgp-bulk", "sgp-single", "match-v5", "lcu-timeline"]);

  // ---- smart fill ----

  assert.deepEqual(
    smartFillSteps(),
    SMART_FILL_ORDER.map((source) => ({ source, mode: "missing" })),
  );
  const games = [
    { game_id: 1, queue_id: 2400 }, // on the service's list
    { game_id: 2, queue_id: 2400 }, // not listed: one by one
    { game_id: 3, queue_id: 450 }, // not listed, Match-V5 serves ARAM: a fallback
    { game_id: 4, queue_id: 3270 }, // custom Mayhem: only the client's timeline is left
  ];
  const split = splitSmartFill(games, new Set([1, 99]), 5);
  const by = Object.fromEntries(split.bySource.map((s) => [s.source, s]));
  assert.equal(by["sgp-bulk"].games, 1);
  assert.equal(by["sgp-single"].games, 2);
  assert.deepEqual([by["match-v5"].games, by["match-v5"].fallback], [0, 1]);
  assert.equal(by["lcu-timeline"].games, 1);
  assert.deepEqual(split.unrecoverable, [
    { reason: "A source answered earlier that it does not have them", games: 5 },
  ]);
  // Every missing game is either planned for a source or counted as lost
  const planned = split.bySource.reduce((sum, s) => sum + s.games, 0);
  const lost = split.unrecoverable.reduce((sum, u) => sum + u.games, 0);
  assert.equal(planned + lost, split.total);
  assert.equal(split.total, games.length + 5);
  // Nothing set aside: no line for it
  assert.deepEqual(splitSmartFill([], new Set(), 0).unrecoverable, []);
}

// Download report and redaction
{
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
  assert.ok(report.includes("targets: patch 26.23"), report);
  assert.ok(report.includes("2 min 5 s"), report);
  assert.ok(report.includes("3.0 MB"), report);
  assert.ok(report.includes("Failed games: 14"), report);
  // The same reason for different games is one line
  assert.ok(report.includes("Not there: 404 /game-timelines/(game) · 2"), report);
  // Nothing has run yet
  assert.equal(
    buildReport({ ...state, progress: null }, []),
    "No download has run in this session.",
  );
}

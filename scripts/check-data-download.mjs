// node --no-warnings scripts/check-data-download.mjs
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
} from "../src/shared/data-download.ts";
import {
  RIOT_LIMITS,
  finishAt,
  nextSlot,
  scaleLimits,
  windowUsage,
} from "../src/shared/rate-limit.ts";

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

console.log("data download checks passed");

// ---- download targets ----
import {
  applyTargetFilter,
  checkTargetFilter,
  dayRange,
  describeFilter,
  onlyIdFilter,
  parseGameIds,
  patchOf,
} from "../src/shared/data-download.ts";

const g = (id, at, queue, version) => ({
  game_id: id,
  game_creation: at,
  queue_id: queue,
  game_version: version,
});
const games = [g(1, 1000, 2400, "16.23.1.2"), g(2, 2000, 450, "16.22.5.1"), g(3, 3000, 2400, null)];

assert.equal(patchOf("16.23.734.1234"), "16.23");
assert.equal(patchOf(null), null);
assert.deepEqual(
  applyTargetFilter(games, undefined).map((x) => x.game_id),
  [1, 2, 3],
);
assert.deepEqual(
  applyTargetFilter(games, { gameIds: [3, 1] }).map((x) => x.game_id),
  [1, 3],
);
assert.deepEqual(
  applyTargetFilter(games, { from: 2000, to: 3000 }).map((x) => x.game_id),
  [2, 3],
);
assert.deepEqual(
  applyTargetFilter(games, { patch: "16.23" }).map((x) => x.game_id),
  [1],
);
assert.deepEqual(
  applyTargetFilter(games, { queueId: 2400 }).map((x) => x.game_id),
  [1, 3],
);
assert.deepEqual(applyTargetFilter(games, { patch: "15.1" }), []);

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
  "targets: 3 game ids, patch 16.23",
);

// One local day from-to covers the whole day (a day without a clock change)
const day = dayRange("2026-11-10", "2026-11-10");
assert.equal(day.from, new Date(2026, 10, 10).getTime());
assert.equal(day.to - day.from, 86_400_000 - 1);
assert.deepEqual(dayRange("", ""), {});
assert.deepEqual(Object.keys(dayRange("2026-11-10", "")), ["from"]);

// ---- check and plan ----
import { planTotals, preflightBlocks } from "../src/shared/data-download.ts";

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
import { failedGameIds } from "../src/shared/data-download.ts";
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
import { NO_TARGETS, targetsFilter } from "../src/shared/data-download.ts";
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
  "A patch looks like 16.23.",
);
assert.equal(
  targetsFilter({ ...NO_TARGETS, from: "2026-11-11", to: "2026-11-10" }, false).error,
  "The start date is after the end date.",
);

// ---- several steps in one run ----
import { MAX_STEPS, checkSteps, stepsOf } from "../src/shared/data-download.ts";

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
import { continueOptions } from "../src/shared/data-download.ts";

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

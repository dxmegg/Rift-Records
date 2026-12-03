// node --no-warnings scripts/check-data-download.mjs
import assert from "node:assert/strict";
import {
  SOURCE_MODES,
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

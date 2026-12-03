// node --no-warnings scripts/check-data-download.mjs
import assert from "node:assert/strict";
import {
  SOURCE_MODES,
  downloadStats,
  isRiotSource,
  pushCapped,
} from "../src/shared/data-download.ts";
import { RIOT_LIMITS, nextSlot, scaleLimits, windowUsage } from "../src/shared/rate-limit.ts";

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
  error: null,
  riot: null,
};
const stats = downloadStats(progress, 120_000);
assert.equal(stats.percent, 40);
assert.equal(stats.perMinute, 15); // 30 saved in 2 minutes
assert.equal(stats.etaMs, 180_000); // 40 handled in 120 s, 60 to go
assert.ok(Math.abs(stats.mbPerSecond - 10 / 120) < 1e-9);
assert.equal(downloadStats({ ...progress, endedAt: 60_000 }, 999_999).elapsedMs, 60_000);
assert.equal(downloadStats({ ...progress, endedAt: 60_000 }, 999_999).etaMs, null);
assert.equal(downloadStats({ ...progress, total: 0 }, 1).percent, null);

console.log("data download checks passed");

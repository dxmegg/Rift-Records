// node --no-warnings scripts/check-bulk-download.mjs
import assert from "node:assert/strict";
import { planBatches, retryAfterMs } from "../src/shared/bulk-download.ts";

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

console.log("bulk download checks passed");

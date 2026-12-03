// node --no-warnings scripts/check-full-data.mjs
import assert from "node:assert/strict";
import { fullDataMiss } from "../src/shared/full-data.ts";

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

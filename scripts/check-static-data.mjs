// node --no-warnings scripts/check-static-data.mjs
import assert from "node:assert/strict";
import { unknownIds } from "../src/shared/static-data.ts";

assert.deepEqual(unknownIds([1, 2], { 1: {}, 2: {} }), []);
assert.deepEqual(unknownIds([3, 1, 950, 950, 3], { 1: {} }), [3, 950]);
assert.deepEqual(unknownIds([], {}), []);

console.log("static data checks passed");

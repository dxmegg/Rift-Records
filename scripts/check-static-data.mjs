// node --no-warnings scripts/check-static-data.mjs
import assert from "node:assert/strict";
import { unknownIds, withModeChampions } from "../src/shared/static-data.ts";

assert.deepEqual(unknownIds([1, 2], { 1: {}, 2: {} }), []);
assert.deepEqual(unknownIds([3, 1, 950, 950, 3], { 1: {} }), [3, 950]);
assert.deepEqual(unknownIds([], {}), []);

// Mode champions (60000 + id) share the champion's entry; the own ids stay as they are
const modes = withModeChampions({ 23: { name: "Tryndamere" }, 1: { name: "Annie" } });
assert.equal(modes[60023].name, "Tryndamere");
assert.equal(modes[23].name, "Tryndamere");
assert.equal(Object.keys(modes).length, 4);

console.log("static data checks passed");

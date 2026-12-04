// node --no-warnings scripts/check-activity.mjs
import assert from "node:assert/strict";
import { isBusy, onBusyChange, tracked } from "../src/main/activity.ts";

const changes = [];
onBusyChange((busy) => changes.push(busy));

// Overlapping work: busy once at the start of the first, idle once after the last
let finishFirst;
const first = tracked(new Promise((resolve) => (finishFirst = resolve)));
const second = tracked(Promise.reject(new Error("failed")));
await assert.rejects(second);
assert.equal(isBusy(), true);
finishFirst(1);
assert.equal(await first, 1);
assert.equal(isBusy(), false);
assert.deepEqual(changes, [true, false]);

console.log("activity checks passed");

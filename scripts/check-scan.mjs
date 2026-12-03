// node --no-warnings scripts/check-scan.mjs
import assert from "node:assert/strict";
import { scanDelta } from "../src/shared/scan.ts";

// New gaps and fixed ones are counted apart, so they do not cancel out
assert.deepEqual(scanDelta({ timeline: 10, bans: 2 }, { timeline: 4, bans: 5 }), {
  added: 3,
  fixed: 6,
});
// A check the last scan did not have counts from zero
assert.deepEqual(scanDelta({}, { champions: 2 }), { added: 2, fixed: 0 });
assert.deepEqual(scanDelta({ raw: 1 }, { raw: 1 }), { added: 0, fixed: 0 });

// node --no-warnings scripts/check-scan.mjs
import assert from "node:assert/strict";
import { scanDelta, verifySummary } from "../src/shared/scan.ts";

// New gaps and fixed ones are counted apart, so they do not cancel out
assert.deepEqual(scanDelta({ timeline: 10, bans: 2 }, { timeline: 4, bans: 5 }), {
  added: 3,
  fixed: 6,
});
// A check the last scan did not have counts from zero
assert.deepEqual(scanDelta({}, { champions: 2 }), { added: 2, fixed: 0 });
assert.deepEqual(scanDelta({ raw: 1 }, { raw: 1 }), { added: 0, fixed: 0 });

// Verify after a download: only checks with gaps before or after; null before for new games
assert.deepEqual(verifySummary({ timeline: 214, bans: 0 }, { timeline: 9, bans: 0 }), [
  { id: "timeline", before: 214, after: 9 },
]);
assert.deepEqual(verifySummary(null, { augments: 2 }), [
  { id: "augments", before: null, after: 2 },
]);
assert.deepEqual(verifySummary({ raw: 0 }, { raw: 0 }), []);
// Fixed completely still shows, as 0 after
assert.deepEqual(verifySummary({ pings: 3 }, { pings: 0 }), [{ id: "pings", before: 3, after: 0 }]);

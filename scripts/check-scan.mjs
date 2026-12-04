// node --no-warnings scripts/check-scan.mjs
import assert from "node:assert/strict";
import { scanDelta, scopeKey, verifySummary } from "../src/shared/scan.ts";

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

// The saved report's key: the same picked accounts in any order share a key, and every scope
// gets its own. The hash comes from outside so this file needs no crypto.
const fakeHash = (text) => `h(${text})`;
assert.equal(scopeKey({ puuid: null }, fakeHash), "all|visible");
assert.equal(scopeKey({ puuid: "a", queue: 450 }, fakeHash), "h(a)|450");
assert.equal(
  scopeKey({ puuid: null, puuids: ["b", "a"] }, fakeHash),
  scopeKey({ puuid: null, puuids: ["a", "b"] }, fakeHash),
);
assert.notEqual(
  scopeKey({ puuid: null, puuids: ["a"] }, fakeHash),
  scopeKey({ puuid: "a" }, fakeHash),
);
assert.notEqual(
  scopeKey({ puuid: null, everything: true }, fakeHash),
  scopeKey({ puuid: null }, fakeHash),
);

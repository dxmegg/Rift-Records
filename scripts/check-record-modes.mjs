// node --no-warnings scripts/check-record-modes.mjs
import assert from "node:assert/strict";
import { hasVision, QUEUE_SCOPE_MAYHEM, QUEUE_SCOPE_RANKED } from "../src/shared/queues.ts";

// Records shows vision cards only where there is a vision game: not in Mayhem, ARAM or Arena
for (const queue of [QUEUE_SCOPE_MAYHEM, 2400, 2450, 450, 1700]) {
  assert.equal(hasVision(queue), false, `vision in ${queue}`);
}
for (const queue of [undefined, QUEUE_SCOPE_RANKED, 420, 400]) {
  assert.equal(hasVision(queue), true, `vision in ${queue}`);
}

console.log("check-record-modes: ok");

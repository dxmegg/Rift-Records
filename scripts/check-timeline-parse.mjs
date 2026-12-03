// node --no-warnings scripts/check-timeline-parse.mjs
import assert from "node:assert/strict";
import { parseTimeline } from "../src/main/timeline.ts";

const { events } = parseTimeline({
  frames: [
    {
      timestamp: 1000,
      events: [
        { type: "WARD_PLACED", wardType: "YELLOW_TRINKET", creatorId: 7, timestamp: 1000 },
        { type: "ITEM_PURCHASED", participantId: 3, itemId: 1055, timestamp: 1100 },
        { type: "WARD_KILL", killerId: 2, timestamp: 1200 },
      ],
    },
  ],
});
assert.equal(events[0].participant_id, 7); // placer comes from creatorId
assert.equal(events[1].participant_id, 3);
assert.equal(events[2].participant_id, null);

console.log("timeline parse checks passed");

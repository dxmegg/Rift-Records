// node --no-warnings scripts/check-format-date.mjs
import assert from "node:assert/strict";
import { formatDate, formatPlain } from "../src/renderer/lib/format.ts";

// Local noon on 5 Dec 2026 as "now"
const now = new Date(2026, 11, 5, 12).getTime();
const at = (y, m, d, h = 12) => new Date(y, m, d, h).getTime();

// Relative for the last week, counted in calendar days
assert.equal(formatDate(at(2026, 11, 5, 0), now), "today");
assert.equal(formatDate(at(2026, 11, 4, 23), now), "yesterday");
assert.equal(formatDate(at(2026, 11, 2), now), "3 days ago");
assert.equal(formatDate(at(2026, 10, 29), now), "6 days ago");

// Then day and month; the year only once it is more than a year old
assert.equal(formatDate(at(2026, 10, 28), now), "28 Nov");
assert.equal(formatDate(at(2026, 0, 3), now), "3 Jan");
assert.equal(formatDate(at(2025, 2, 12), now), "12 Mar 2025");

// Thousands keep a no-break space so a number never splits across lines
assert.equal(formatPlain(1237), "1 237");

console.log("check-format-date: ok");

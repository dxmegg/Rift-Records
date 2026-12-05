// node --no-warnings scripts/check-appearance.mjs
import assert from "node:assert/strict";
import { parseAppearance, toStored } from "../src/renderer/lib/appearance.ts";

// Nothing stored: AMOLED on, matte, animations on
assert.deepEqual(parseAppearance([]), { amoled: true, glossy: false, motion: true });
assert.deepEqual(parseAppearance([null, null, null]), {
  amoled: true,
  glossy: false,
  motion: true,
});

// Stored choices come back
assert.deepEqual(parseAppearance(["false", "glossy", "false"]), {
  amoled: false,
  glossy: true,
  motion: false,
});

// Junk keeps the defaults
assert.deepEqual(parseAppearance(["no", "shiny", 0]), {
  amoled: true,
  glossy: false,
  motion: true,
});

// Round trip through the stored form
for (const a of [
  { amoled: true, glossy: false, motion: true },
  { amoled: false, glossy: true, motion: false },
]) {
  assert.deepEqual(parseAppearance(toStored(a)), a);
}

console.log("check-appearance: ok");

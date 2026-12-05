// node --no-warnings scripts/check-cn.mjs
import assert from "node:assert/strict";
import { cn } from "../src/renderer/lib/utils.ts";

// Type-scale sizes and text colours are different groups: both stay
assert.equal(cn("text-label text-lol-text-bright"), "text-label text-lol-text-bright");
// Two sizes: the later one wins, also against Tailwind's own sizes
assert.equal(cn("text-body text-label"), "text-label");
assert.equal(cn("text-sm text-caption"), "text-caption");
// DESIGN.md radii: the later one wins
assert.equal(cn("rounded-card rounded-tile"), "rounded-tile");
assert.equal(cn("rounded-lg rounded-item"), "rounded-item");

console.log("check-cn: ok");

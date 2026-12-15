import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

// Colour guard: raw hex colours in the renderer may only be the ones recorded in
// colors-golden.json, and they must end up in lib/gamePalettes.ts (plan "porządek kolorów").
// Excluded: global.css (not .ts/.tsx), pages/DebugTesting.tsx (Dev tab) and src/main.
// Regenerate the golden set only on purpose: node scripts/check-colors.mjs --update

const root = join(import.meta.dirname, "..", "src", "renderer");
const goldenPath = join(import.meta.dirname, "colors-golden.json");
const palettes = "lib/gamePalettes.ts";
const skipped = new Set(["pages/DebugTesting.tsx"]);
// Known leftovers outside gamePalettes.ts (decision of the owner)
const allowedOutside = new Set(["components/MatchTimeline.tsx"]);
const HEX = /(?<![\w#])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w])/g;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "node_modules") return [];
    const p = join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

const total = {};
const stray = [];
for (const file of files(root)) {
  const rel = relative(root, file).split(sep).join("/");
  if (skipped.has(rel)) continue;
  for (const m of readFileSync(file, "utf8").matchAll(HEX)) {
    const hex = m[0].toLowerCase();
    total[hex] = (total[hex] ?? 0) + 1;
    if (rel !== palettes && !allowedOutside.has(rel)) stray.push(`${rel}: ${hex}`);
  }
}

if (process.argv.includes("--update")) {
  const sorted = Object.fromEntries(Object.entries(total).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(goldenPath, JSON.stringify(sorted, null, 2) + "\n");
  console.log(`golden updated: ${Object.keys(sorted).length} colours`);
  process.exit(0);
}

const golden = JSON.parse(readFileSync(goldenPath, "utf8"));

// Nothing new, and nothing lost or changed while palettes move into gamePalettes.ts
assert.deepEqual(total, golden, "hex colours differ from scripts/colors-golden.json");

// Game colours live only in gamePalettes.ts
assert.deepEqual(stray, [], `hex colours outside ${palettes}`);

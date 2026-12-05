import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// DESIGN.md type scale: text sizes come from text-label/caption/body/title/section/headline/display,
// never an arbitrary text-[12px] or text-[0.8rem]
const ROOT = "src/renderer";
const ARBITRARY_SIZE = /\btext-\[\d+(?:\.\d+)?(?:px|rem|em)\]/g;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(entry.name) ? [path] : [];
  });
}

test("text sizes stay on the type scale", () => {
  const found = files(ROOT).flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line, i) => (line.match(ARBITRARY_SIZE) ?? []).map((m) => `${file}:${i + 1} ${m}`)),
  );
  assert.deepEqual(found, [], "use a type scale class instead");
});

test("the pattern catches arbitrary sizes", () => {
  assert.deepEqual('className="text-[11px] text-[0.8rem] text-body"'.match(ARBITRARY_SIZE), [
    "text-[11px]",
    "text-[0.8rem]",
  ]);
});

import assert from "node:assert/strict";
import { isSameRelease, lastPublished, releasesSince } from "../src/shared/version.ts";
import fs from "node:fs";
import { parseChangelog } from "../src/shared/changelog.ts";

// Version and release order
assert.ok(isSameRelease("v1.1", "1.1.0"));
assert.ok(isSameRelease("v.1.0.8", "1.0.8"));
assert.ok(!isSameRelease("v1.0.0", "1.4.0"));
assert.ok(!isSameRelease("v1.0.0-hotfix", "1.0.0"));
assert.ok(!isSameRelease("v.blabla", "1.0.0"));

// The last one published wins, whatever its number or its place in GitHub's list
const releases = [
  { tag_name: "v4.0", published_at: "2026-01-01T00:00:00Z" },
  { tag_name: "v0.1", published_at: "2026-03-01T00:00:00Z" },
  { tag_name: "v1.6", published_at: "2026-02-01T00:00:00Z" },
];
assert.equal(lastPublished(releases).tag_name, "v0.1");
assert.equal(lastPublished([]), undefined);
// Skipped releases follow the publish order too
const tags = (current) => releasesSince(releases, current).map((r) => r.tag_name);
assert.deepEqual(tags("4.0"), ["v0.1", "v1.6"]);
assert.deepEqual(tags("0.1"), []);
assert.deepEqual(tags("9.9.9"), ["v0.1"]);

// Shipped changelogs
{
  assert.deepEqual(
    parseChangelog("# T\n## 2.0 (2026-01-02)\n\n- a `b`\ntext\n## Unreleased\n- c"),
    [{ version: "2.0", date: "2026-01-02", changes: ["a b"] }],
  );

  // Both shipped files parse in full: no release without a date or without bullets
  for (const file of ["CHANGELOG.md", "CHANGELOG-EARLY.md"]) {
    const text = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    const releases = parseChangelog(text);
    assert.equal(releases.length, text.match(/^## /gm).length, file);
    assert.ok(
      releases.every((r) => r.changes.length > 0 && new Set(r.changes).size === r.changes.length),
      file,
    );
    assert.equal(new Set(releases.map((r) => r.version)).size, releases.length, file);
  }
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAppearance, parseAppearance, toStored } from "../src/renderer/lib/appearance.ts";
import { cn } from "../src/renderer/lib/utils.ts";
import { usesAltPortrait } from "../src/renderer/lib/portraits.ts";
import { HD_SPLASH_URL } from "../src/shared/championSkins.ts";
import {
  formatAxis,
  formatDate,
  formatPlain,
  formatRecentTime,
} from "../src/renderer/lib/format.ts";
import { initRestoreScroll, restoreScrollEnabled } from "../src/renderer/lib/restoreScroll.ts";

for (const [stored, expected] of [
  [null, true],
  ["true", true],
  ["false", false],
]) {
  initRestoreScroll(stored);
  assert.equal(restoreScrollEnabled(), expected);
}
initRestoreScroll(null);

// Saved appearance
// Nothing stored, or junk: the look stays as it was before these settings
const look = {
  motion: true,
  art: true,
  brightness: 100,
  accent: "violet",
  density: "normal",
  scale: 100,
  theme: "dark",
};
assert.deepEqual(parseAppearance([null]), look);
assert.deepEqual(parseAppearance([0, 0, "", "red", "tiny", "95", "sepia"]), look);
assert.equal(parseAppearance([null, null, "29"]).brightness, 100);
assert.equal(parseAppearance([null, null, "151"]).brightness, 100);

// Round trip through the stored form
for (const a of [
  look,
  {
    motion: false,
    art: false,
    brightness: 30,
    accent: "pink",
    density: "compact",
    scale: 90,
    theme: "light",
  },
  { ...look, brightness: 150, accent: "blue", scale: 110, theme: "system" },
]) {
  assert.deepEqual(parseAppearance(toStored(a)), a);
}

// Previously saved themes all display the dark palette.
for (const theme of ["dark", "light", "system"]) {
  const attrs = new Map([["data-theme", "light"]]);
  globalThis.document = {
    documentElement: {
      setAttribute: (name, value) => attrs.set(name, value),
      removeAttribute: (name) => attrs.delete(name),
      style: { setProperty() {}, removeProperty() {} },
    },
  };
  applyAppearance({ ...look, theme });
  assert.equal(attrs.get("data-theme") ?? null, null, theme);
}
delete globalThis.document;

// Tailwind class precedence
{
  // Type-scale sizes and text colours are different groups: both stay
  assert.equal(cn("text-label text-lol-text-bright"), "text-label text-lol-text-bright");
  // Two sizes: the later one wins, also against Tailwind's own sizes
  assert.equal(cn("text-body text-label"), "text-label");
  assert.equal(cn("text-sm text-caption"), "text-caption");
  // DESIGN.md radii: the later one wins
  assert.equal(cn("rounded-card rounded-tile"), "rounded-tile");
  assert.equal(cn("rounded-lg rounded-item"), "rounded-item");
}

// HD header art: the wiki names files after the display name, spaces as underscores
for (const [name, file] of [
  ["Ahri", "Ahri"],
  ["Dr. Mundo", "Dr._Mundo"],
  ["Kai'Sa", "Kai'Sa"],
]) {
  const hd = `${file}_OriginalSkin_HD.jpg`;
  assert.ok(HD_SPLASH_URL(name).endsWith(`/images/thumb/${hd}/2560px-${hd}`), name);
}

// Champion portraits
{
  assert.equal(usesAltPortrait(106, true), true);
  assert.equal(usesAltPortrait(106, false), false);
  assert.equal(usesAltPortrait(1, true), false);
}

// Date and number labels
{
  // Local noon on 5 Dec 2026 as "now"
  const now = new Date(2026, 11, 5, 12).getTime();
  const at = (y, m, d, h = 12) => new Date(y, m, d, h).getTime();

  // Relative for the last week, counted in calendar days
  assert.equal(formatDate(at(2026, 11, 5, 0), now), "today");
  assert.equal(formatDate(at(2026, 11, 4, 23), now), "yesterday");
  assert.equal(formatDate(at(2026, 11, 2), now), "3 days ago");
  assert.equal(formatDate(at(2026, 10, 29), now), "6 days ago");
  assert.equal(formatRecentTime(at(2026, 10, 28, 13), now), "6d ago");
  assert.equal(formatRecentTime(at(2026, 10, 28), now), null);

  // Then day and month; the year only once it is more than a year old
  assert.equal(formatDate(at(2026, 10, 28), now), "28 Nov");
  assert.equal(formatDate(at(2026, 0, 3), now), "3 Jan");
  assert.equal(formatDate(at(2025, 2, 12), now), "12 Mar 2025");

  // Thousands keep a no-break space so a number never splits across lines
  assert.equal(formatPlain(1237), "1 237");

  // Chart axis labels stay short: whole under 1000, then k, then M, sign kept
  assert.deepEqual([0, 950, 6821, 94536, -6821, 2_500_000].map(formatAxis), [
    "0",
    "950",
    "6.8k",
    "95k",
    "-6.8k",
    "2.5M",
  ]);
}

test("champion skins: number, art URLs from the game file", async () => {
  const { mapChampionSkins } = await import("../src/shared/championSkins.ts");
  const art = "/lol-game-data/assets/ASSETS/Characters/Ahri/A.jpg";
  const [skin, ...rest] = mapChampionSkins({
    skins: [
      {
        id: 103027,
        name: "Spirit Blossom Ahri",
        splashPath: art,
        uncenteredSplashPath: art,
      },
      { id: 103028, name: "No art" },
    ],
  });
  assert.equal(rest.length, 0);
  assert.equal(skin.num, 27);
  assert.match(skin.splash, /global\/default\/assets\/characters\/ahri\/a\.jpg$/);
});

test("header art saves: scopes written close together keep each other", async () => {
  const { createEntrySaver } = await import("../src/renderer/lib/settingQueue.ts");
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  let stored = { old: 1, gone: 2 };
  const saver = createEntrySaver(
    async () => ({ ...stored }),
    async (all) => {
      await wait(5);
      stored = all;
    },
    1,
  );
  saver.save("a", 3);
  saver.save("a", 4);
  saver.save("b", 5);
  saver.save("gone", null);
  assert.equal(saver.waiting("a").value, 4);
  // Until all are written, not a fixed time: a busy computer needs longer
  for (let i = 0; i < 200 && ["a", "b", "gone"].some((scope) => saver.waiting(scope)); i++) {
    await wait(10);
  }
  assert.deepEqual(stored, { old: 1, a: 4, b: 5 });
  assert.equal(saver.waiting("a"), undefined);
});

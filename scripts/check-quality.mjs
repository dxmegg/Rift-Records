import { test } from "node:test";
import assert from "node:assert/strict";
import { qualityColor, qualityTier } from "../src/renderer/lib/quality.ts";
import { qualityMode } from "../src/shared/queues.ts";

test("thresholds are per mode", () => {
  assert.equal(qualityTier("kda", 4.2, "mayhem"), "great");
  assert.equal(qualityTier("kda", 4.2, "aram"), "good");
  assert.equal(qualityTier("kda", 4.19, "mayhem"), "good");
  assert.equal(qualityTier("dpm", 2000, "mayhem"), "poor");
  assert.equal(qualityTier("dpm", 2000, "arena"), "good");
});

test("prestige and the fixed scales", () => {
  assert.equal(qualityTier("kda", 7.9, "mayhem"), "prestige");
  assert.equal(qualityTier("score", 10, null), "prestige");
  assert.equal(qualityTier("score", 9.9, null), "elite");
  assert.equal(qualityTier("score", 4.9, null), "poor");
});

test("win rate: Mayhem steps and small samples pulled to the middle", () => {
  // 7/10 in Mayhem grades as 65 %, 28/40 as 68 %, 10/10 as 80 %
  assert.equal(qualityTier("winRate", 70, "mayhem", 10), "great");
  assert.equal(qualityTier("winRate", 70, "mayhem", 40), "great");
  assert.equal(qualityTier("winRate", 100, "mayhem", 10), "prestige");
  assert.equal(qualityTier("winRate", 60, "mayhem", 30), "good");
  assert.equal(qualityTier("winRate", 40, "mayhem", 10), "fair");
  assert.equal(qualityTier("winRate", 40, "mayhem", 100), "poor");
  // ARAM, Arena and SR keep the plain 45 / 50 / 55 / 60 / 70; the ALL view (no mode) gets no colour
  assert.equal(qualityTier("winRate", 71, "sr", 1000), "prestige");
  assert.equal(qualityTier("winRate", 71, null, 1000), null);
  assert.equal(qualityTier("winRate", 70, "arena", 20), "elite");
});

test("no data means no colour", () => {
  assert.equal(qualityTier("kda", null, "mayhem"), null);
  assert.equal(qualityTier("kda", 5, null), null);
  assert.equal(qualityTier("winRate", 80, null, 9), null);
  assert.equal(qualityTier("dpm", Number.NaN, "aram"), null);
});

test("queues map to modes", () => {
  assert.equal(qualityMode(2400), "mayhem");
  assert.equal(qualityMode(1750), "arena");
  assert.equal(qualityMode(450), "aram");
  assert.equal(qualityMode(420), "sr");
  assert.equal(qualityMode(1820), null);
  assert.equal(qualityMode(undefined), null);
  assert.equal(qualityMode(-1), "mayhem");
  assert.equal(qualityMode(-2), null);
});

test("colours for bars and chart points: fair and no step are plain ink, prestige is gold", () => {
  assert.equal(qualityColor(null), "var(--theme-text)");
  assert.equal(qualityColor("fair"), "var(--theme-text)");
  assert.equal(qualityColor("good"), "var(--theme-quality-good)");
  assert.equal(qualityColor("prestige"), "var(--theme-gold)");
});

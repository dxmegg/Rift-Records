import { test } from "node:test";
import assert from "node:assert/strict";
import { qualityTier } from "../src/renderer/lib/quality.ts";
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
  assert.equal(qualityTier("winRate", 70, null, 20), "prestige");
  assert.equal(qualityTier("winRate", 49.9, null, 20), "fair");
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

import type { TrendsRange } from "./api";

// How far back each Trends date range reaches; null is everything
export const TRENDS_RANGE_DAYS: Record<TrendsRange, number | null> = {
  "7d": 7,
  "14d": 14,
  "30d": 30,
  "90d": 90,
  "180d": 180,
  "1y": 365,
  all: null,
};

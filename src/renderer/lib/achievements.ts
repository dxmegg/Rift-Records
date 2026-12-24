// Achievement definitions. Each has one threshold per ranking tier, Scrap to Ascendant.
import type { AchievementTotals, DashboardData } from "../../shared/api";
import { rankTiers } from "./gamePalettes";

export const TIERS = [
  { name: "Scrap", color: rankTiers.scrap, points: 5 },
  { name: "Copper", color: rankTiers.copper, points: 10 },
  { name: "Pewter", color: rankTiers.pewter, points: 15 },
  { name: "Brass", color: rankTiers.brass, points: 25 },
  { name: "Cobalt", color: rankTiers.cobalt, points: 35 },
  { name: "Jade", color: rankTiers.jade, points: 50 },
  { name: "Obsidian", color: rankTiers.obsidian, points: 70 },
  { name: "Mythic", color: rankTiers.mythic, points: 100 },
  { name: "Sovereign", color: rankTiers.sovereign, points: 140 },
  { name: "Ascendant", color: rankTiers.ascendant, points: 200 },
] as const;

export type Achievement = {
  key: keyof AchievementTotals;
  category: "Career" | "Combat" | "Multikills" | "Economy & damage" | "Champions" | "Feats";
  name: string;
  description: string;
  // Ten ascending values, one per tier
  steps: number[];
};

const list = (
  category: Achievement["category"],
  entries: [Achievement["key"], string, string, number[]][],
): Achievement[] =>
  entries.map(([key, name, description, steps]) => ({
    key,
    category,
    name,
    description,
    steps,
  }));

const K = 1_000;
const M = 1_000_000;

export const ACHIEVEMENTS: Achievement[] = [
  ...list("Career", [
    ["games", "Regular", "Games played", [10, 50, 100, 250, 500, 1000, 1750, 2500, 4000, 6000]],
    ["wins", "Winner", "Games won", [5, 25, 50, 125, 250, 500, 900, 1400, 2200, 3500]],
    ["hours", "Time well spent", "Hours in game", [5, 20, 50, 100, 200, 350, 600, 900, 1400, 2000]],
    ["bestStreak", "On a roll", "Longest win streak", [2, 3, 5, 7, 9, 11, 14, 18, 22, 28]],
  ]),
  ...list("Combat", [
    [
      "kills",
      "Slayer",
      "Total kills",
      [500, 1500, 3 * K, 6 * K, 12 * K, 20 * K, 35 * K, 55 * K, 80 * K, 120 * K],
    ],
    [
      "assists",
      "Team player",
      "Total assists",
      [200, K, 2500, 5 * K, 10 * K, 20 * K, 35 * K, 55 * K, 80 * K, 120 * K],
    ],
    [
      "deaths",
      "Cannon fodder",
      "Total deaths",
      [500, 1500, 3 * K, 6 * K, 10 * K, 16 * K, 25 * K, 40 * K, 60 * K, 90 * K],
    ],
    ["bestKills", "Bloodbath", "Most kills in one game", [10, 15, 20, 26, 32, 40, 50, 65, 75, 90]],
    [
      "bestAssists",
      "Wingman",
      "Most assists in one game",
      [15, 20, 25, 30, 36, 44, 52, 60, 72, 90],
    ],
    ["bestSpree", "Unstoppable", "Longest killing spree", [3, 5, 7, 9, 11, 13, 16, 19, 23, 30]],
  ]),
  ...list("Multikills", [
    [
      "doubles",
      "Double trouble",
      "Double kills",
      [10, 100, 300, 750, 1500, 3 * K, 5 * K, 8 * K, 12 * K, 18 * K],
    ],
    ["triples", "Hat trick", "Triple kills", [3, 20, 75, 200, 500, K, 1750, 2750, 4 * K, 6 * K]],
    ["quadras", "Almost there", "Quadra kills", [1, 5, 20, 50, 125, 250, 450, 700, 1100, 1600]],
    ["pentas", "PENTAKILL", "Penta kills", [1, 5, 15, 30, 60, 100, 180, 300, 500, 800]],
  ]),
  ...list("Economy & damage", [
    [
      "damage",
      "Damage dealer",
      "Damage to champions",
      [M, 5 * M, 10 * M, 25 * M, 50 * M, 100 * M, 175 * M, 275 * M, 400 * M, 600 * M],
    ],
    [
      "damageTaken",
      "Frontline",
      "Damage taken",
      [M, 5 * M, 10 * M, 25 * M, 50 * M, 100 * M, 175 * M, 275 * M, 400 * M, 600 * M],
    ],
    [
      "healing",
      "Field medic",
      "Healing done",
      [100 * K, 500 * K, M, 5 * M, 10 * M, 20 * M, 35 * M, 55 * M, 80 * M, 120 * M],
    ],
    [
      "gold",
      "Treasurer",
      "Gold earned",
      [200 * K, M, 2.5 * M, 5 * M, 10 * M, 20 * M, 35 * M, 60 * M, 100 * M, 150 * M],
    ],
    [
      "cs",
      "Farmer",
      "Minions and monsters killed",
      [K, 5 * K, 10 * K, 25 * K, 50 * K, 100 * K, 175 * K, 275 * K, 400 * K, 600 * K],
    ],
    [
      "bestDamage",
      "One-man army",
      "Most damage in one game",
      [50 * K, 75 * K, 100 * K, 140 * K, 180 * K, 240 * K, 320 * K, 420 * K, 550 * K, 750 * K],
    ],
    [
      "bestCrit",
      "Big number",
      "Largest critical strike",
      [500, 900, 1500, 2200, 3 * K, 4 * K, 5500, 7 * K, 9 * K, 12 * K],
    ],
    [
      "trueDamage",
      "Pure damage",
      "True damage to champions",
      [100 * K, 500 * K, M, 2 * M, 4 * M, 7 * M, 12 * M, 20 * M, 35 * M, 60 * M],
    ],
  ]),
  ...list("Champions", [
    [
      "pentaChampions",
      "Penta roster",
      "Champions you have scored a pentakill with",
      [1, 3, 6, 12, 20, 30, 45, 65, 100, 150],
    ],
    [
      "champions",
      "Explorer",
      "Different champions played",
      [5, 15, 30, 50, 70, 90, 110, 130, 150, 170],
    ],
    [
      "championsWon",
      "Jack of all trades",
      "Champions you have won with",
      [3, 10, 25, 45, 65, 85, 105, 125, 145, 170],
    ],
    [
      "mainGames",
      "One-trick",
      "Games on your most played champion",
      [5, 15, 25, 50, 75, 100, 150, 250, 400, 700],
    ],
    [
      "masteredChampions",
      "Deep pool",
      "Champions with 10+ games",
      [1, 5, 10, 20, 35, 50, 70, 95, 125, 160],
    ],
  ]),
  ...list("Feats", [
    [
      "augmentsPicked",
      "Augment collector",
      "Different augments picked",
      [10, 25, 50, 80, 120, 170, 220, 270, 320, 380],
    ],
    [
      "rampageGames",
      "Rampage",
      "Games with 20 or more kills",
      [10, 25, 75, 150, 300, 500, 800, 1200, 1800, 3000],
    ],
    ["quickWins", "Speedrun", "Wins under 13 minutes", [1, 5, 10, 20, 40, 70, 110, 170, 250, 400]],
    ["deathlessWins", "Untouchable", "Wins without dying", [1, 2, 4, 7, 12, 18, 25, 35, 50, 75]],
    [
      "greatScores",
      "Standout",
      "Games scored 90 or higher",
      [5, 15, 30, 60, 120, 200, 350, 550, 850, 1300],
    ],
    [
      "mvps",
      "Most valuable",
      "Games finished as MVP",
      [5, 15, 40, 80, 150, 300, 500, 800, 1200, 2000],
    ],
    [
      "favorites",
      "Highlight reel",
      "Games marked as favorite",
      [1, 3, 5, 10, 20, 35, 50, 75, 100, 150],
    ],
  ]),
];

// What the numbers of each achievement count
export const UNITS: Record<Achievement["key"], string> = {
  games: "games",
  wins: "wins",
  hours: "hours",
  bestStreak: "wins in a row",
  kills: "kills",
  assists: "assists",
  deaths: "deaths",
  bestKills: "kills",
  bestAssists: "assists",
  bestSpree: "kills in a spree",
  doubles: "double kills",
  triples: "triple kills",
  quadras: "quadra kills",
  pentas: "penta kills",
  damage: "damage",
  damageTaken: "damage",
  healing: "healing",
  gold: "gold",
  cs: "CS",
  bestDamage: "damage",
  bestCrit: "damage",
  champions: "champions",
  championsWon: "champions",
  mainGames: "games",
  masteredChampions: "champions",
  deathlessWins: "wins",
  greatScores: "games",
  mvps: "games",
  favorites: "games",
  trueDamage: "damage",
  pentaChampions: "champions",
  augmentsPicked: "augments",
  rampageGames: "games",
  quickWins: "wins",
};

// Tier reached (-1 = none yet), progress toward the next one and the points earned
export function progressOf(achievement: Achievement, totals: AchievementTotals) {
  const value = Math.floor(totals[achievement.key] ?? 0);
  let tier = -1;
  while (tier + 1 < achievement.steps.length && value >= achievement.steps[tier + 1]) tier++;
  const next = achievement.steps[tier + 1];
  const previous = achievement.steps[tier] ?? 0;
  return {
    value,
    tier,
    next,
    fraction: next === undefined ? 1 : (value - previous) / (next - previous),
    points: TIERS.slice(0, tier + 1).reduce((sum, t) => sum + t.points, 0),
  };
}

type StyleInput = Pick<
  DashboardData,
  | "statsEligibleGames"
  | "damageShare"
  | "avgKills"
  | "avgDeaths"
  | "avgAssists"
  | "avgDamageDealt"
  | "avgDamageTaken"
  | "avgDamageHealed"
  | "avgGameLength"
>;

// Up to three play-style labels for the local player, the strongest first. Each score is the
// player's figure over the label's bar, so 1 or more earns it.
export function styleLabels(d: StyleInput) {
  if (d.statsEligibleGames < 10) return [];
  const takedowns = d.avgKills + d.avgAssists || 1;
  const deathsPer10 = d.avgGameLength > 0 ? d.avgDeaths / (d.avgGameLength / 600) : 0;
  return [
    {
      name: "Damage dealer",
      hint: "At least 23% of your team's damage to champions",
      score: (d.damageShare ?? 0) / 0.23,
    },
    {
      name: "Frontline",
      hint: "You take at least as much damage as you deal",
      score: d.avgDamageDealt > 0 ? d.avgDamageTaken / d.avgDamageDealt : 0,
    },
    {
      name: "Supporter",
      hint: "Assists are 60% of your takedowns and you heal 15,000 a game",
      score: Math.min(d.avgAssists / takedowns / 0.6, d.avgDamageHealed / 15_000),
    },
    {
      name: "Finisher",
      hint: "Kills are at least 40% of your takedowns",
      score: d.avgKills / takedowns / 0.4,
    },
    {
      name: "Survivor",
      hint: "At most 5.5 deaths per 10 minutes",
      score: deathsPer10 > 0 ? 5.5 / deathsPer10 : 0,
    },
  ]
    .filter((label) => label.score >= 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

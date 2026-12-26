// Achievement definitions. Each has one threshold per ranking tier, Scrap to Ascendant.
import type { AchievementTotals, DashboardData, TimelineEvent } from "../../shared/api";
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
  category:
    | "Career"
    | "Combat"
    | "Multikills"
    | "Economy & damage"
    | "Objectives"
    | "Skill"
    | "Records"
    | "Champions"
    | "Feats";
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
  ...list("Career", [
    [
      "daysPlayed",
      "Familiar face",
      "Days with at least one game",
      [3, 10, 25, 50, 100, 175, 300, 450, 700, 1000],
    ],
    ["bestDay", "Binge", "Most games in one day", [3, 5, 8, 10, 13, 16, 20, 25, 30, 40]],
    [
      "longWins",
      "Late bloomer",
      "Wins lasting 20 minutes or more",
      [3, 10, 30, 75, 150, 300, 500, 800, 1200, 2000],
    ],
  ]),
  ...list("Combat", [
    [
      "killingSprees",
      "Serial offender",
      "Killing sprees",
      [20, 100, 250, 600, 1200, 2500, 4500, 7000, 11 * K, 16 * K],
    ],
    [
      "spellCasts",
      "Spellslinger",
      "Abilities cast",
      [K, 5 * K, 15 * K, 35 * K, 75 * K, 150 * K, 250 * K, 375 * K, 600 * K, 900 * K],
    ],
    [
      "ccTime",
      "Lockdown",
      "Seconds of crowd control on enemies",
      [300, 1500, 3500, 8 * K, 16 * K, 32 * K, 55 * K, 85 * K, 130 * K, 200 * K],
    ],
  ]),
  ...list("Economy & damage", [
    [
      "physicalDamage",
      "Cold steel",
      "Physical damage to champions",
      [M, 5 * M, 10 * M, 25 * M, 50 * M, 100 * M, 175 * M, 275 * M, 400 * M, 600 * M],
    ],
    [
      "magicDamage",
      "Arcane",
      "Magic damage to champions",
      [M, 5 * M, 10 * M, 25 * M, 50 * M, 100 * M, 175 * M, 275 * M, 400 * M, 600 * M],
    ],
    [
      "mitigated",
      "Unbreakable",
      "Damage self-mitigated",
      [M, 5 * M, 10 * M, 25 * M, 50 * M, 100 * M, 175 * M, 275 * M, 400 * M, 600 * M],
    ],
    [
      "goldSpent",
      "Big spender",
      "Gold spent",
      [200 * K, M, 2.5 * M, 5 * M, 10 * M, 20 * M, 35 * M, 60 * M, 100 * M, 150 * M],
    ],
  ]),
  ...list("Objectives", [
    [
      "turretKills",
      "Demolisher",
      "Turrets destroyed",
      [3, 15, 40, 100, 200, 400, 700, 1100, 1800, 2800],
    ],
    [
      "turretDamage",
      "Siege engine",
      "Damage to turrets",
      [25 * K, 150 * K, 400 * K, M, 2 * M, 4 * M, 7 * M, 11 * M, 18 * M, 28 * M],
    ],
    [
      "inhibitorKills",
      "Gatecrasher",
      "Inhibitors destroyed",
      [1, 5, 15, 35, 75, 150, 250, 400, 650, 1000],
    ],
    [
      "firstTowers",
      "Door opener",
      "First turrets of the game",
      [1, 3, 10, 25, 50, 100, 175, 275, 450, 700],
    ],
    ["firstBloods", "First strike", "First bloods", [1, 3, 10, 25, 50, 100, 175, 275, 450, 700]],
  ]),
  ...list("Skill", [
    [
      "skillshotsHit",
      "Sharpshooter",
      "Skillshots hit",
      [200, K, 3 * K, 7 * K, 15 * K, 30 * K, 50 * K, 75 * K, 120 * K, 180 * K],
    ],
    [
      "skillshotsDodged",
      "Untargetable",
      "Skillshots dodged",
      [200, K, 3 * K, 7 * K, 15 * K, 30 * K, 50 * K, 75 * K, 120 * K, 180 * K],
    ],
    [
      "snowballsHit",
      "Snowball fight",
      "Snowballs hit",
      [10, 50, 150, 400, 800, 1600, 2800, 4500, 7 * K, 11 * K],
    ],
    ["soloKills", "Lone wolf", "Solo kills", [5, 25, 75, 200, 400, 800, 1400, 2200, 3500, 5500]],
    [
      "enemyChampionImmobilizations",
      "Jailer",
      "Enemies immobilized",
      [100, 600, 1500, 4 * K, 8 * K, 16 * K, 28 * K, 45 * K, 70 * K, 110 * K],
    ],
    [
      "saveAllyFromDeath",
      "Guardian angel",
      "Allies saved from death",
      [1, 5, 15, 40, 80, 160, 280, 450, 700, 1100],
    ],
  ]),
  ...list("Records", [
    [
      "bestHealing",
      "Lifeline",
      "Most healing in one game",
      [5 * K, 10 * K, 18 * K, 27 * K, 38 * K, 50 * K, 65 * K, 85 * K, 110 * K, 150 * K],
    ],
    [
      "bestDamageTaken",
      "Punching bag",
      "Most damage taken in one game",
      [30 * K, 45 * K, 60 * K, 75 * K, 90 * K, 110 * K, 135 * K, 165 * K, 200 * K, 260 * K],
    ],
    [
      "bestGold",
      "Payday",
      "Most gold earned in one game",
      [10 * K, 13 * K, 15 * K, 17 * K, 20 * K, 23 * K, 26 * K, 30 * K, 36 * K, 45 * K],
    ],
    [
      "longestAlive",
      "Survivor",
      "Longest time alive, in seconds",
      [90, 150, 210, 270, 330, 420, 510, 600, 780, 1080],
    ],
    [
      "longestGame",
      "Marathon",
      "Longest game, in minutes",
      [15, 18, 21, 24, 27, 30, 35, 40, 48, 60],
    ],
    [
      "bestCcTime",
      "Warden",
      "Most crowd control in one game, in seconds",
      [15, 30, 45, 60, 80, 100, 130, 170, 220, 300],
    ],
  ]),
  ...list("Feats", [
    [
      "assistGames",
      "Puppet master",
      "Games with 30 or more assists",
      [3, 10, 30, 75, 150, 300, 500, 800, 1200, 2000],
    ],
    [
      "kdaGames",
      "Clean sheet",
      "Games with a KDA of 10 or more",
      [1, 5, 15, 35, 75, 150, 250, 400, 650, 1000],
    ],
    [
      "pings",
      "Chatterbox",
      "Pings sent",
      [50, 250, 750, 2 * K, 4 * K, 8 * K, 14 * K, 22 * K, 35 * K, 55 * K],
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
  ...list("Career", [
    [
      "losses",
      "Character building",
      "Games lost",
      [5, 25, 50, 125, 250, 500, 900, 1400, 2200, 3500],
    ],
    [
      "nightGames",
      "Night owl",
      "Games between midnight and 5 am",
      [1, 10, 25, 60, 125, 250, 450, 700, 1100, 1700],
    ],
    [
      "weekendGames",
      "Weekend warrior",
      "Games played on weekends",
      [5, 25, 60, 125, 250, 500, 850, 1300, 2000, 3000],
    ],
  ]),
  ...list("Combat", [
    [
      "takedowns",
      "In the thick of it",
      "Total takedowns",
      [K, 3 * K, 7 * K, 14 * K, 28 * K, 45 * K, 75 * K, 115 * K, 170 * K, 250 * K],
    ],
    [
      "ccDealt",
      "Stun lock",
      "Total seconds of crowd control dealt",
      [K, 5 * K, 15 * K, 35 * K, 70 * K, 140 * K, 250 * K, 400 * K, 600 * K, 900 * K],
    ],
    [
      "summonerCasts",
      "Summoner's call",
      "Summoner spells cast",
      [100, 500, 1200, 2500, 5 * K, 10 * K, 17500, 25 * K, 40 * K, 60 * K],
    ],
    [
      "ultCasts",
      "Ultimate power",
      "Ultimates cast",
      [50, 250, 750, 2 * K, 4 * K, 8 * K, 14 * K, 22 * K, 35 * K, 55 * K],
    ],
  ]),
  ...list("Economy & damage", [
    [
      "totalDamage",
      "Wrecking ball",
      "All damage dealt",
      [1.5 * M, 7 * M, 15 * M, 35 * M, 70 * M, 140 * M, 250 * M, 400 * M, 600 * M, 900 * M],
    ],
    [
      "physicalTaken",
      "Thick skin",
      "Physical damage taken",
      [500 * K, 2.5 * M, 5 * M, 12 * M, 25 * M, 50 * M, 90 * M, 140 * M, 200 * M, 300 * M],
    ],
    [
      "magicTaken",
      "Spell sponge",
      "Magic damage taken",
      [500 * K, 2.5 * M, 5 * M, 12 * M, 25 * M, 50 * M, 90 * M, 140 * M, 200 * M, 300 * M],
    ],
    [
      "trueTaken",
      "No armor helps",
      "True damage taken",
      [50 * K, 250 * K, 600 * K, 1.5 * M, 3 * M, 5 * M, 9 * M, 15 * M, 25 * M, 40 * M],
    ],
    [
      "allyHealing",
      "Good samaritan",
      "Healing done on allies",
      [50 * K, 250 * K, 600 * K, 2 * M, 4 * M, 8 * M, 15 * M, 25 * M, 40 * M, 60 * M],
    ],
    [
      "allyShielding",
      "Bodyguard",
      "Shielding done on allies",
      [25 * K, 150 * K, 400 * K, M, 2 * M, 4 * M, 7 * M, 12 * M, 20 * M, 30 * M],
    ],
  ]),
  ...list("Objectives", [
    [
      "objectiveDamage",
      "Home wrecker",
      "Damage to objectives",
      [30 * K, 175 * K, 500 * K, 1.2 * M, 2.5 * M, 5 * M, 8.5 * M, 13 * M, 21 * M, 33 * M],
    ],
    [
      "firstBloodAssists",
      "Accomplice",
      "First blood assists",
      [1, 3, 10, 25, 50, 100, 175, 275, 450, 700],
    ],
  ]),
  ...list("Records", [
    [
      "bestTakedowns",
      "Everywhere at once",
      "Most takedowns in one game",
      [20, 30, 40, 50, 60, 70, 80, 95, 110, 130],
    ],
    [
      "bestMitigated",
      "Iron wall",
      "Most damage self-mitigated in one game",
      [20 * K, 35 * K, 50 * K, 70 * K, 90 * K, 120 * K, 150 * K, 190 * K, 240 * K, 320 * K],
    ],
    [
      "bestTurretDamage",
      "Battering ram",
      "Most damage to turrets in one game",
      [3 * K, 5 * K, 8 * K, 11 * K, 15 * K, 19 * K, 24 * K, 30 * K, 38 * K, 50 * K],
    ],
    [
      "bestSpellCasts",
      "Button masher",
      "Most abilities cast in one game",
      [75, 125, 175, 225, 300, 375, 450, 550, 700, 900],
    ],
    [
      "bestDpm",
      "Firepower",
      "Most damage per minute in one game",
      [K, 1500, 2 * K, 2500, 3 * K, 4 * K, 5 * K, 6500, 8 * K, 10 * K],
    ],
  ]),
  ...list("Champions", [
    [
      "quadraChampions",
      "Quadra roster",
      "Champions you have scored a quadrakill with",
      [1, 3, 6, 12, 20, 30, 45, 65, 100, 150],
    ],
    [
      "mvpChampions",
      "Star cast",
      "Champions you have been MVP with",
      [1, 3, 6, 12, 20, 30, 45, 65, 100, 150],
    ],
  ]),
  ...list("Feats", [
    [
      "onMyWayPings",
      "Coming through",
      "On My Way pings sent",
      [10, 50, 150, 400, 800, 1600, 2800, 4500, 7 * K, 11 * K],
    ],
    [
      "legendaryGames",
      "Legendary",
      "Games with a killing spree of 8 or more",
      [3, 10, 25, 60, 120, 250, 400, 650, K, 1600],
    ],
    [
      "heavyDamageGames",
      "Heavy hitter",
      "Games with 50,000 or more damage to champions",
      [5, 15, 40, 90, 180, 350, 600, 900, 1400, 2200],
    ],
    [
      "tankGames",
      "Human shield",
      "Games with 40,000 or more damage taken",
      [5, 15, 40, 90, 180, 350, 600, 900, 1400, 2200],
    ],
    ["deathlessGames", "Immortal", "Games without dying", [1, 2, 4, 8, 13, 20, 28, 40, 55, 85]],
    [
      "feedingGames",
      "Frequent flyer",
      "Games with 15 or more deaths",
      [3, 10, 25, 60, 120, 250, 400, 650, K, 1600],
    ],
    [
      "carryGames",
      "Backbreaker",
      "Games with 30% or more of your team's damage",
      [3, 10, 30, 75, 150, 300, 500, 800, 1200, 2000],
    ],
    [
      "bloodyGames",
      "Omnipresent",
      "Games with 80% or more kill participation",
      [1, 5, 15, 35, 75, 150, 250, 400, 650, 1000],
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
  daysPlayed: "days",
  bestDay: "games",
  longWins: "wins",
  killingSprees: "sprees",
  spellCasts: "casts",
  ccTime: "seconds",
  physicalDamage: "damage",
  magicDamage: "damage",
  mitigated: "damage",
  goldSpent: "gold",
  turretKills: "turrets",
  turretDamage: "damage",
  inhibitorKills: "inhibitors",
  firstTowers: "turrets",
  firstBloods: "first bloods",
  skillshotsHit: "skillshots",
  skillshotsDodged: "skillshots",
  snowballsHit: "snowballs",
  soloKills: "solo kills",
  enemyChampionImmobilizations: "immobilizations",
  saveAllyFromDeath: "saves",
  bestHealing: "healing",
  bestDamageTaken: "damage",
  bestGold: "gold",
  longestAlive: "seconds",
  longestGame: "minutes",
  assistGames: "games",
  kdaGames: "games",
  pings: "pings",
  bestCcTime: "seconds",
  losses: "losses",
  nightGames: "games",
  weekendGames: "games",
  takedowns: "takedowns",
  ccDealt: "seconds",
  summonerCasts: "casts",
  ultCasts: "casts",
  totalDamage: "damage",
  physicalTaken: "damage",
  magicTaken: "damage",
  trueTaken: "damage",
  allyHealing: "healing",
  allyShielding: "shielding",
  objectiveDamage: "damage",
  firstBloodAssists: "assists",
  bestTakedowns: "takedowns",
  bestMitigated: "damage",
  bestTurretDamage: "damage",
  bestSpellCasts: "casts",
  bestDpm: "damage per minute",
  quadraChampions: "champions",
  mvpChampions: "champions",
  onMyWayPings: "pings",
  legendaryGames: "games",
  heavyDamageGames: "games",
  tankGames: "games",
  deathlessGames: "games",
  feedingGames: "games",
  carryGames: "games",
  bloodyGames: "games",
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

const CLOSER_SHOWN = 4;

// What one game changed: tiers it reached, then the achievements it brought closest to a tier
export function achievementMoves(before: AchievementTotals, after: AchievementTotals) {
  const moved = ACHIEVEMENTS.map((a) => {
    const old = progressOf(a, before);
    const now = progressOf(a, after);
    return { ...a, ...now, gained: now.value - old.value, up: now.tier > old.tier };
  }).filter((a) => a.gained > 0);
  return {
    reached: moved.filter((a) => a.up).sort((a, b) => b.tier - a.tier),
    closer: moved
      .flatMap((a) => (!a.up && a.next !== undefined ? [{ ...a, next: a.next }] : []))
      .sort((a, b) => b.fraction - a.fraction)
      .slice(0, CLOSER_SHOWN),
  };
}

// The champions that killed one player, most kills first; towers and minions are not champions
export function topKillers(
  events: Pick<TimelineEvent, "event_type" | "killer_id" | "victim_id">[],
  participantId: number,
): { participantId: number; kills: number }[] {
  const kills = new Map<number, number>();
  for (const e of events) {
    if (e.event_type !== "CHAMPION_KILL" || e.victim_id !== participantId || !e.killer_id) continue;
    kills.set(e.killer_id, (kills.get(e.killer_id) ?? 0) + 1);
  }
  return [...kills]
    .map(([killer, count]) => ({ participantId: killer, kills: count }))
    .sort((x, y) => y.kills - x.kills)
    .slice(0, 3);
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

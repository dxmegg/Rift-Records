import { normalizeLiveSnapshot } from "../../shared/live-snapshot";
import type { LiveAbility, LiveEvent, LiveFull, LiveLog } from "../../shared/api";
import { LIVE_HISTORY_STEP_SEC, scoreboardPoint, type TeamPoint } from "./liveSession";

// A believable ARAM Mayhem snapshot in the exact shape fetchLiveFull() returns, so the Live tab can be
// previewed and checked without a running game. Nothing here is read from or written to the database.

export function makeDemoHistory(snapshot: LiveFull) {
  const final = scoreboardPoint(snapshot);
  if (!final) return [];
  const steps = Math.floor(Math.min(180, final.t) / LIVE_HISTORY_STEP_SEC);
  const scale = (team: TeamPoint, progress: number) => {
    const total = (value: number | null) =>
      value === null ? null : Math.round(value * (0.6 + 0.4 * progress));
    return { kills: total(team.kills), cs: total(team.cs), itemValue: total(team.itemValue) };
  };

  return Array.from({ length: steps + 1 }, (_, index) => {
    if (index === steps) return final;
    const progress = index / steps;
    return {
      t: final.t - (steps - index) * LIVE_HISTORY_STEP_SEC,
      ORDER: scale(final.ORDER, progress ** 2),
      CHAOS: scale(final.CHAOS, 1 - (1 - progress) ** 2),
    };
  });
}

type Seed = {
  name: string;
  champ: string;
  team: "ORDER" | "CHAOS";
  level: number;
  k: number;
  d: number;
  a: number;
  cs: number;
  items: Array<[number, string, number]>;
  spells: [string, string];
  dead?: number;
};

const SEEDS: Seed[] = [
  {
    name: "Ahri Main",
    champ: "Ahri",
    team: "ORDER",
    level: 14,
    k: 9,
    d: 3,
    a: 11,
    cs: 98,
    items: [
      [6655, "Luden's Echo", 3000],
      [3020, "Sorcerer's Shoes", 1100],
      [3089, "Rabadon's Deathcap", 3600],
      [3157, "Zhonya's Hourglass", 3250],
    ],
    spells: ["Flash", "Mark"],
  },
  {
    name: "Garen Enjoyer",
    champ: "Garen",
    team: "ORDER",
    level: 13,
    k: 5,
    d: 6,
    a: 8,
    cs: 74,
    items: [
      [3047, "Plated Steelcaps", 1100],
      [3068, "Sunfire Aegis", 2700],
      [3075, "Thornmail", 2700],
    ],
    spells: ["Flash", "Ghost"],
  },
  {
    name: "Jinx Rocket",
    champ: "Jinx",
    team: "ORDER",
    level: 14,
    k: 12,
    d: 7,
    a: 4,
    cs: 131,
    items: [
      [3006, "Berserker's Greaves", 1100],
      [3031, "Infinity Edge", 3400],
      [3094, "Rapid Firecannon", 2600],
      [3036, "Lord Dominik's Regards", 3000],
    ],
    spells: ["Flash", "Heal"],
  },
  {
    name: "Leona Sun",
    champ: "Leona",
    team: "ORDER",
    level: 12,
    k: 1,
    d: 8,
    a: 17,
    cs: 22,
    items: [
      [3047, "Plated Steelcaps", 1100],
      [3190, "Locket of the Iron Solari", 2200],
      [3143, "Randuin's Omen", 2700],
    ],
    spells: ["Flash", "Exhaust"],
    dead: 14,
  },
  {
    name: "Thresh Hook",
    champ: "Thresh",
    team: "ORDER",
    level: 12,
    k: 2,
    d: 5,
    a: 14,
    cs: 31,
    items: [
      [3111, "Mercury's Treads", 1100],
      [3504, "Ardent Censer", 2300],
      [3050, "Zeke's Convergence", 2400],
    ],
    spells: ["Flash", "Ignite"],
  },
  {
    name: "Zed Shadow",
    champ: "Zed",
    team: "CHAOS",
    level: 14,
    k: 11,
    d: 5,
    a: 6,
    cs: 110,
    items: [
      [3158, "Ionian Boots of Lucidity", 900],
      [6693, "Prowler's Claw", 3100],
      [3142, "Youmuu's Ghostblade", 2700],
      [3814, "Edge of Night", 2800],
    ],
    spells: ["Flash", "Ignite"],
  },
  {
    name: "Darius Axe",
    champ: "Darius",
    team: "CHAOS",
    level: 13,
    k: 7,
    d: 4,
    a: 7,
    cs: 88,
    items: [
      [3047, "Plated Steelcaps", 1100],
      [6630, "Goredrinker", 3300],
      [3053, "Sterak's Gage", 3200],
    ],
    spells: ["Flash", "Ghost"],
  },
  {
    name: "Lux Laser",
    champ: "Lux",
    team: "CHAOS",
    level: 13,
    k: 4,
    d: 9,
    a: 10,
    cs: 79,
    items: [
      [3020, "Sorcerer's Shoes", 1100],
      [6655, "Luden's Echo", 3000],
      [3135, "Void Staff", 2800],
    ],
    spells: ["Flash", "Barrier"],
  },
  {
    name: "Ashe Frost",
    champ: "Ashe",
    team: "CHAOS",
    level: 14,
    k: 8,
    d: 6,
    a: 9,
    cs: 119,
    items: [
      [3006, "Berserker's Greaves", 1100],
      [3031, "Infinity Edge", 3400],
      [3085, "Runaan's Hurricane", 2600],
      [3153, "Blade of the Ruined King", 3200],
    ],
    spells: ["Flash", "Heal"],
  },
  {
    name: "Yasuo Wind",
    champ: "Yasuo",
    team: "CHAOS",
    level: 13,
    k: 6,
    d: 10,
    a: 5,
    cs: 93,
    items: [
      [3006, "Berserker's Greaves", 1100],
      [3031, "Infinity Edge", 3400],
      [3036, "Lord Dominik's Regards", 3000],
    ],
    spells: ["Flash", "Ignite"],
    dead: 22,
  },
];

const ABILITIES: LiveAbility[] = [
  { key: "Passive", name: "Essence Theft", level: 0 },
  { key: "Q", name: "Orb of Deception", level: 5 },
  { key: "W", name: "Fox-Fire", level: 3 },
  { key: "E", name: "Charm", level: 4 },
  { key: "R", name: "Spirit Rush", level: 2 },
];

const EVENTS: Array<Partial<LiveEvent> & { name: string; time: number }> = [
  { name: "GameStart", time: 0 },
  {
    name: "ChampionKill",
    time: 96.4,
    killer: "Zed Shadow",
    victim: "Thresh Hook",
    assisters: ["Lux Laser"],
  },
  { name: "FirstBlood", time: 96.4, recipient: "Zed Shadow" },
  {
    name: "ChampionKill",
    time: 171.2,
    killer: "Ahri Main",
    victim: "Zed Shadow",
    assisters: ["Jinx Rocket", "Garen Enjoyer"],
  },
  {
    name: "ChampionKill",
    time: 244.9,
    killer: "Jinx Rocket",
    victim: "Lux Laser",
    assisters: ["Leona Sun"],
  },
  {
    name: "TurretKilled",
    time: 312.5,
    killer: "Garen Enjoyer",
    turret: "Turret_T2_C_05_A",
    assisters: ["Ahri Main"],
  },
  {
    name: "ChampionKill",
    time: 401.0,
    killer: "Ashe Frost",
    victim: "Leona Sun",
    assisters: ["Darius Axe", "Yasuo Wind"],
  },
  { name: "Multikill", time: 466.8, killer: "Ahri Main", killStreak: 3 },
  { name: "ChampionKill", time: 466.8, killer: "Ahri Main", victim: "Ashe Frost", assisters: [] },
  {
    name: "ChampionKill",
    time: 521.3,
    killer: "Darius Axe",
    victim: "Garen Enjoyer",
    assisters: ["Zed Shadow"],
  },
  {
    name: "InhibKilled",
    time: 640.2,
    killer: "Jinx Rocket",
    inhib: "Barracks_T2_L1",
    assisters: ["Ahri Main"],
  },
  {
    name: "ChampionKill",
    time: 702.5,
    killer: "Yasuo Wind",
    victim: "Jinx Rocket",
    assisters: ["Zed Shadow"],
  },
  {
    name: "ChampionKill",
    time: 790.1,
    killer: "Ahri Main",
    victim: "Yasuo Wind",
    assisters: ["Thresh Hook"],
  },
  { name: "Ace", time: 790.1, acer: "Ahri Main", acingTeam: "ORDER" },
  {
    name: "ChampionKill",
    time: 840.7,
    killer: "Lux Laser",
    victim: "Thresh Hook",
    assisters: ["Ashe Frost"],
  },
];

export const DEMO_LOG: LiveLog = {
  skills: ["Q", "W", "E", "Q", "Q", "R", "Q", "W"].map((key, i, all) => ({
    t: 20 + i * 95,
    key,
    level: all.slice(0, i + 1).filter((k) => k === key).length,
  })),
  items: [1052, 3020, 6653, 3116].map((id, i) => ({ t: 5 + i * 230, id, d: 1 })),
};

export function makeDemoSnapshot(startSec = 872): LiveFull {
  const allPlayers = SEEDS.map((seed) => ({
    riotId: `${seed.name}#EUW`,
    summonerName: seed.name,
    championName: seed.champ,
    team: seed.team,
    level: seed.level,
    isDead: Boolean(seed.dead),
    isBot: false,
    respawnTimer: seed.dead ?? 0,
    scores: { kills: seed.k, deaths: seed.d, assists: seed.a, creepScore: seed.cs },
    items: seed.items.map(([itemID, displayName, price], slot) => ({
      itemID,
      displayName,
      price,
      slot,
      count: 1,
      consumable: false,
      canUse: false,
    })),
    summonerSpells: {
      summonerSpellOne: { displayName: seed.spells[0] },
      summonerSpellTwo: { displayName: seed.spells[1] },
    },
  }));

  const stats: Record<string, number | string> = {
    abilityHaste: 38,
    abilityPower: 612,
    armor: 71,
    armorPenetrationFlat: 0,
    armorPenetrationPercent: 1,
    attackDamage: 108,
    attackRange: 550,
    attackSpeed: 0.8,
    bonusArmorPenetrationPercent: 1,
    bonusMagicPenetrationPercent: 1,
    critChance: 0,
    critDamage: 175,
    currentHealth: 1312,
    healShieldPower: 0,
    healthRegenRate: 9.4,
    lifeSteal: 0,
    magicLethality: 0,
    magicPenetrationFlat: 0,
    magicPenetrationPercent: 1,
    magicResist: 52,
    maxHealth: 2284,
    moveSpeed: 398,
    omnivamp: 0,
    physicalLethality: 0,
    physicalVamp: 0,
    resourceMax: 1286,
    resourceRegenRate: 21.6,
    resourceType: "MANA",
    resourceValue: 902,
    spellVamp: 0,
    tenacity: 0,
  };

  const raw = {
    gameData: {
      gameMode: "KIWI",
      mapName: "Map12",
      mapNumber: 12,
      mapTerrain: "Default",
      gameTime: startSec,
    },
    activePlayer: {
      riotId: "Ahri Main#EUW",
      summonerName: "Ahri Main",
      level: 14,
      currentGold: 1840,
      championStats: stats,
      abilities: Object.fromEntries(
        ABILITIES.map(({ key, name, level }) => [key, { displayName: name, abilityLevel: level }]),
      ),
      teamRelativeColors: true,
    },
    allPlayers,
    events: {
      Events: EVENTS.map((event, index) => ({
        EventID: index,
        EventName: event.name,
        EventTime: event.time,
        KillerName: event.killer,
        VictimName: event.victim,
        Assisters: event.assisters,
        TurretKilled: event.turret,
        InhibKilled: event.inhib,
        Acer: event.acer,
        AcingTeam: event.acingTeam,
        KillStreak: event.killStreak,
        Recipient: event.recipient,
      })).filter((event) => event.EventTime <= startSec),
    },
    demoNotes: {
      eventCoverage: "Deliberately partial event feed",
      augments: "Unconfirmed in Mayhem live data",
    },
  };

  return normalizeLiveSnapshot(
    raw,
    { phase: "InProgress", queueId: 2400, gameId: null, roster: [] },
    Date.now(),
  );
}

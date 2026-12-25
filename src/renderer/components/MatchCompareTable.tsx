import type { ParsedParticipant } from "../../shared/api";

export type Row = {
  label: string;
  value: (p: ParsedParticipant) => number | null;
  fmt?: "k";
};

const multikill = (p: ParsedParticipant) =>
  p.pentaKills > 0 ? 5 : p.quadraKills > 0 ? 4 : p.tripleKills > 0 ? 3 : p.doubleKills > 0 ? 2 : 1;

// The match history service reports the same numbers as the end-of-game screen, for every game
const eog = (key: string) => (p: ParsedParticipant) => p.eog?.[key] ?? p.challenges?.[key] ?? null;
const extra = (key: string) => (p: ParsedParticipant) => p.challenges?.[key] ?? null;
const mayhem = (key: string) => (p: ParsedParticipant) => p.mayhem?.[key] ?? null;
const rows = (list: Array<[string, Row["value"]]>): Row[] =>
  list.map(([label, value]) => ({ label, value }));

export const GROUPS: Array<{ title: string; rows: Row[] }> = [
  {
    title: "Combat",
    rows: [
      { label: "Largest killing spree", value: (p) => p.largestKillingSpree },
      { label: "Largest multikill", value: multikill },
      { label: "Crowd control score", value: (p) => p.timeCcOthers ?? null },
      ...rows([
        ["Time controlling others", (p) => p.totalCcDealt ?? null],
        ["Double kills", (p) => p.doubleKills],
        ["Triple kills", (p) => p.tripleKills],
        ["Quadra kills", (p) => p.quadraKills],
        ["Penta kills", (p) => p.pentaKills],
        ["Unreal kills", eog("unrealKills")],
        ["Killing sprees", (p) => p.killingSprees ?? null],
        ["First blood", (p) => (p.firstBloodKill ? 1 : 0)],
        ["First tower", (p) => (p.firstTowerKill ? 1 : 0)],
        ["First tower assist", (p) => (p.firstTowerAssist ? 1 : 0)],
        ["Champion level", (p) => p.champLevel ?? null],
        ["Champion experience", eog("champExperience")],
        ["Longest time alive (s)", (p) => p.longestAlive ?? null],
        ["Time spent dead (s)", eog("totalTimeSpentDead")],
      ]),
    ],
  },
  {
    title: "Damage dealt",
    rows: [
      {
        label: "Damage to champions",
        value: (p) => p.totalDamageDealtToChampions,
        fmt: "k",
      },
      {
        label: "Physical to champions",
        value: (p) => p.physicalDamageToChampions ?? null,
        fmt: "k",
      },
      {
        label: "Magic to champions",
        value: (p) => p.magicDamageToChampions ?? null,
        fmt: "k",
      },
      {
        label: "True to champions",
        value: (p) => p.trueDamageToChampions ?? null,
        fmt: "k",
      },
      {
        label: "Total damage",
        value: (p) => p.totalDamageDealtAll ?? null,
        fmt: "k",
      },
      {
        label: "Largest critical strike",
        value: (p) => p.largestCriticalStrike ?? null,
        fmt: "k",
      },
      {
        label: "Damage to objectives",
        value: (p) => p.damageToObjectives ?? null,
        fmt: "k",
      },
      {
        label: "Damage to turrets",
        value: (p) => p.damageToTurrets ?? null,
        fmt: "k",
      },
    ],
  },
  {
    title: "Damage taken and healed",
    rows: [
      { label: "Damage healed", value: (p) => p.totalHeal, fmt: "k" },
      {
        label: "Ally healing",
        value: (p) => p.totalHealOnTeammates ?? null,
        fmt: "k",
      },
      {
        label: "Ally shielding",
        value: (p) => p.totalDamageShieldedOnTeammates ?? null,
        fmt: "k",
      },
      { label: "Damage taken", value: (p) => p.totalDamageTaken, fmt: "k" },
      {
        label: "Physical taken",
        value: (p) => p.physicalDamageTaken ?? null,
        fmt: "k",
      },
      {
        label: "Magic taken",
        value: (p) => p.magicDamageTaken ?? null,
        fmt: "k",
      },
      {
        label: "True taken",
        value: (p) => p.trueDamageTaken ?? null,
        fmt: "k",
      },
      {
        label: "Self mitigated",
        value: (p) => p.damageSelfMitigated ?? null,
        fmt: "k",
      },
    ],
  },
  {
    title: "Vision",
    rows: [
      { label: "Vision score", value: (p) => p.visionScore ?? null },
      { label: "Wards placed", value: (p) => p.wardsPlaced ?? null },
      { label: "Wards destroyed", value: (p) => p.wardsKilled ?? null },
      {
        label: "Control wards purchased",
        value: (p) => p.visionWardsBought ?? null,
      },
    ],
  },
  {
    title: "Income",
    rows: [
      { label: "Gold earned", value: (p) => p.goldEarned, fmt: "k" },
      { label: "Gold spent", value: (p) => p.goldSpent ?? null, fmt: "k" },
      { label: "Minions killed", value: (p) => p.minionsKilled ?? p.cs },
      ...rows([
        ["Neutral in own jungle", (p) => p.neutralMinionsTeamJungle ?? null],
        ["Neutral in enemy jungle", (p) => p.neutralMinionsEnemyJungle ?? null],
        ["Items purchased", eog("itemsPurchased")],
        ["Consumables purchased", eog("consumablesPurchased")],
      ]),
      {
        label: "Neutral minions killed",
        value: (p) => p.neutralMinionsKilled ?? null,
      },
    ],
  },
  {
    title: "Objectives",
    rows: [
      { label: "Towers destroyed", value: (p) => p.turretKills ?? null },
      { label: "Turret plates taken", value: (p) => p.turretPlatesTaken ?? null },
      { label: "Inhibitors destroyed", value: (p) => p.inhibitorKills ?? null },
      ...rows([
        ["Damage to buildings", eog("damageDealtToBuildings")],
        ["Tower takedowns", eog("turretTakedowns")],
        ["Towers lost", eog("turretsLost")],
        ["Inhibitor takedowns", eog("inhibitorTakedowns")],
        ["Inhibitors lost", eog("inhibitorsLost")],
        ["Nexus kills", eog("nexusKills")],
        ["Nexus takedowns", eog("nexusTakedowns")],
        ["Nexus lost", eog("nexusLost")],
        ["Baron kills", eog("baronKills")],
        ["Dragon kills", eog("dragonKills")],
        ["Objectives stolen", (p) => p.objectivesStolen ?? null],
        ["Units healed", (p) => p.totalUnitsHealed ?? null],
      ]),
    ],
  },
  {
    title: "Howling Abyss",
    rows: rows([
      ["Snowballs hit", extra("Missions_SnowballsHit")],
      ["Poros fed", extra("Missions_PorosFed")],
      ["Hexgates used", extra("Missions_HexgatesUsed")],
      ["Healing from map objects", extra("Missions_HealingFromLevelObjects")],
    ]),
  },
  {
    title: "Mayhem",
    rows: rows([
      ["Augment damage", mayhem("AugmentDamage")],
      ["Augment rerolls", mayhem("AugmentRerolls")],
      ["Hats collected", (p) => p.mayhem?.CollectHats ?? p.mayhem?.HatCount ?? null],
      ["Champions hit with abilities", mayhem("HitChampWithAbilities")],
      ["Champions immobilized", mayhem("ImmobilizeChamps")],
      ["Summoner spells used", mayhem("UseSummoners")],
    ]),
  },
  {
    // Kept apart from Howling Abyss: these are filled on every map
    title: "Abilities",
    rows: rows([
      ["Ability uses", extra("abilityUses")],
      ["Skillshots hit", extra("skillshotsHit")],
      ["Skillshots dodged", extra("skillshotsDodged")],
      ["Effective healing and shielding", extra("effectiveHealAndShielding")],
    ]),
  },
  {
    title: "Casts",
    rows: rows([
      ["Q", (p) => p.spell1Casts ?? null],
      ["W", (p) => p.spell2Casts ?? null],
      ["E", (p) => p.spell3Casts ?? null],
      ["R", (p) => p.spell4Casts ?? null],
      ["Summoner spell 1", (p) => p.summoner1Casts ?? null],
      ["Summoner spell 2", (p) => p.summoner2Casts ?? null],
    ]),
  },
  {
    title: "Pings",
    rows: rows([
      ["Basic", (p) => p.basicPings ?? null],
      ["On my way", (p) => p.onMyWayPings ?? null],
      ["Assist me", (p) => p.assistMePings ?? null],
      ["Get back", (p) => p.getBackPings ?? null],
      ["Enemy missing", (p) => p.enemyMissingPings ?? null],
      ["Danger", (p) => p.dangerPings ?? null],
      ["Push", (p) => p.pushPings ?? null],
      ["All in", (p) => p.allInPings ?? null],
      ["Command", (p) => p.commandPings ?? null],
      ["Need vision", (p) => p.needVisionPings ?? null],
      ["Vision cleared", (p) => p.visionClearedPings ?? null],
    ]),
  },
  {
    title: "Player",
    rows: rows([
      ["Account level", (p) => p.eog?.level ?? p.accountLevel ?? null],
      ["Wins", eog("wins")],
      ["Losses", eog("losses")],
      ["Games left", eog("leaves")],
      ["Was AFK", (p) => p.eog?.wasAfk ?? p.replay?.wasAfk ?? null],
      ["Left the game", (p) => p.eog?.leaver ?? p.replay?.leaver ?? null],
      ["Seconds disconnected", (p) => p.replay?.secondsDisconnected ?? null],
      ["Muted everyone", (p) => p.replay?.mutedAll ?? null],
      ["Players muted", (p) => p.replay?.playersMuted ?? null],
      ["Muted by players", (p) => p.replay?.mutedBy ?? null],
      ["Severe behaviour flag", eog("severeTransgressor")],
      ["Game ended in surrender", eog("gameEndedInSurrender")],
      ["Caused early surrender", eog("causedEarlySurrender")],
    ]),
  },
];

// A row nobody recorded is left out. On the Howling Abyss so is one that is zero for everyone:
// barons, wards and the rest of Summoner's Rift do not exist there.
export function hasData(
  value: (p: ParsedParticipant) => number | null,
  players: ParsedParticipant[],
  abyss: boolean,
) {
  return players.some((p) => (abyss ? !!value(p) : value(p) != null));
}

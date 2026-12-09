import zlib from "zlib";
import { AUGMENT_SLOTS } from "../../shared/queues";

// The payload parsers: raw game JSON in, rows out. No database import, so the deep scan's worker
// can load this file without opening a second connection. payloads.ts re-exports all of it.
// ---- Raw match payloads ----
//
// A match is ~30 KB of JSON and gzips to about an eighth of that, which is the
// difference between the blobs being most of the database and being a rounding
// error. Nothing reads them to answer a query — only export, and the one-time
// normalization in migrateToV2.

export function packRaw(raw: any): Buffer {
  return zlib.gzipSync(JSON.stringify(raw));
}

export function unpackRaw(blob: Buffer | null): any {
  if (!blob) return null;
  try {
    return JSON.parse(zlib.gunzipSync(blob).toString("utf8"));
  } catch {
    return null;
  }
}

// ---- Participant extraction ----

// Riot hands us two shapes: the LCU's participants[i] + participantIdentities[i]
// pair, and SGP's flattened participant with its stats inline. Both are
// unpicked exactly once, here, on the way into match_participants — so no read
// path has to know the difference.
export interface RawParticipantRow {
  participant_id: number;
  puuid: string | null;
  game_name: string | null;
  tag_line: string | null;
  profile_icon: number | null;
  team_id: number;
  player_subteam_id: number | null;
  player_subteam_placement: number | null;
  champion_id: number;
  win: number;
  kills: number;
  deaths: number;
  assists: number;
  double_kills: number;
  triple_kills: number;
  quadra_kills: number;
  penta_kills: number;
  total_damage_dealt: number;
  total_damage_taken: number;
  true_damage: number;
  gold_earned: number;
  total_heal: number;
  largest_killing_spree: number;
  largest_critical_strike: number;
  cs: number;
  team_position: string | null;
  early_surrender: number;
  total_damage_dealt_all: number;
  true_damage_dealt: number;
  physical_damage_dealt: number;
  magic_damage_dealt: number;
  physical_damage_taken: number;
  magic_damage_taken: number;
  true_damage_taken: number;
  damage_self_mitigated: number;
  damage_to_objectives: number;
  damage_to_turrets: number;
  time_cc_others: number | null;
  total_cc_dealt: number | null;
  longest_alive: number;
  killing_sprees: number;
  first_blood_kill: number;
  first_blood_assist: number;
  gold_spent: number;
  champ_level: number;
  total_minions_killed: number;
  neutral_minions_killed: number;
  neutral_minions_enemy_jungle: number;
  neutral_minions_team_jungle: number;
  turret_kills: number;
  inhibitor_kills: number;
  turret_plates_taken: number;
  first_tower_kill: number;
  first_tower_assist: number;
  first_inhibitor_kill: number;
  first_inhibitor_assist: number;
  baron_kills: number;
  objectives_stolen: number;
  objectives_stolen_assists: number;
  total_units_healed: number;
  vision_score: number;
  wards_placed: number;
  wards_killed: number;
  vision_wards_bought: number;
  sight_wards_bought: number;
  enemy_missing_pings: number | null;
  danger_pings: number | null;
  on_my_way_pings: number | null;
  assist_me_pings: number | null;
  get_back_pings: number | null;
  vision_cleared_pings: number | null;
  need_vision_pings: number | null;
  push_pings: number | null;
  all_in_pings: number | null;
  basic_pings: number | null;
  command_pings: number | null;
  spell1_casts: number | null;
  spell2_casts: number | null;
  spell3_casts: number | null;
  spell4_casts: number | null;
  summoner1_casts: number | null;
  summoner2_casts: number | null;
  total_heal_on_teammates: number | null;
  total_damage_shielded_on_teammates: number | null;
  spell1: number | null;
  spell2: number | null;
  rune0: number | null;
  rune1: number | null;
  rune2: number | null;
  rune3: number | null;
  rune4: number | null;
  rune5: number | null;
  primary_style: number | null;
  secondary_style: number | null;
  items: (number | null)[];
  augments: { slot: number; augment_id: number }[];
}

// Bots and unresolved players carry an all-zeroes puuid. Dropping it here means
// every read path can treat "has a puuid" as "is a real, identifiable player".
export function realPuuid(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  return /^0+(-0+)*$/.test(value) ? null : value;
}

// "Name#TAG" where we have both halves, the bare name where we don't.
export function displayName(gameName: string | null, tagLine: string | null): string | null {
  if (!gameName) return null;
  return tagLine ? `${gameName}#${tagLine}` : gameName;
}

// Every game stored in this database so far came in through the legacy
// LCU match-history shape (participant.stats.perk0..perk5/perkPrimaryStyle/
// perkSubStyle, no participant.perks at all) rather than the Match-V5 shape
// (participant.perks.styles[].selections[].perk). Reading only the Match-V5
// path — as every previous fix in this area did — silently produced empty
// rune data for 100% of real matches, which is the actual cause of the
// persistent "R" placeholder / "Primary / Secondary" fallback text: it was
// never a broken icon URL, it was rune data that never reached the UI.
// `owner` is a raw participant object; `stats` is `owner.stats` when present
// (legacy shape) or `owner` itself (Match-V5 shape, which is already flat).
export interface ExtractedRunes {
  runeIds: number[];
  primaryStyle: number | null;
  secondaryStyle: number | null;
  statShardIds: number[];
}

export function extractRunes(owner: any): ExtractedRunes {
  const stats = owner?.stats ?? owner ?? {};
  const styles: any[] = owner?.perks?.styles ?? stats?.perks?.styles ?? [];
  if (styles.length > 0) {
    const statPerks = owner?.perks?.statPerks ?? stats?.perks?.statPerks ?? {};
    const runeIds = styles
      .flatMap((style: any) => [
        style.style,
        ...(style.selections ?? []).map((selection: any) => selection.perk),
      ])
      .filter((id: any) => Number(id))
      .map(Number);
    return {
      runeIds,
      primaryStyle: Number(styles[0]?.style) || null,
      secondaryStyle: Number(styles[1]?.style) || null,
      statShardIds: [statPerks.offense, statPerks.flex, statPerks.defense]
        .map(Number)
        .filter(Boolean),
    };
  }

  // Legacy shape: flat perkN fields, in slot order rather than tree-grouped —
  // perk0 is the keystone plus 3 more primary perks (perk1-3), perk4-5 are the
  // two secondary perks. Positions must stay fixed through the slice below
  // (a missing/zero perk is still a slot), so zeros are only filtered out
  // after slicing, not before.
  const primaryStyle = Number(stats.perkPrimaryStyle) || null;
  const secondaryStyle = Number(stats.perkSubStyle) || null;
  const legacyPerks = [
    stats.perk0,
    stats.perk1,
    stats.perk2,
    stats.perk3,
    stats.perk4,
    stats.perk5,
  ].map(Number);
  const runeIds = [
    primaryStyle,
    ...legacyPerks.slice(0, 4),
    secondaryStyle,
    ...legacyPerks.slice(4, 6),
  ].filter((id): id is number => id != null && Number.isFinite(id) && id > 0);
  const statShardIds = [stats.statPerk0, stats.statPerk1, stats.statPerk2]
    .map(Number)
    .filter((id) => Number.isFinite(id) && id > 0);
  return { runeIds, primaryStyle, secondaryStyle, statShardIds };
}

// Riot Match-V5 sends teamPosition directly, but the League Client's own match
// payload does not: it sends timeline.lane + timeline.role instead. Normalize
// both spellings to the Match-V5 vocabulary so the rest of the app only ever
// sees "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY" | null.
export function normalizeTeamPosition(raw: any, stats: any): string | null {
  const direct = raw?.teamPosition ?? stats?.teamPosition;
  if (typeof direct === "string" && direct) return direct;

  const lane = raw?.timeline?.lane ?? stats?.timeline?.lane;
  const role = raw?.timeline?.role ?? stats?.timeline?.role;
  if (typeof lane !== "string" || !lane) return null;

  // Bot lane is the only lane whose role disambiguates the position: support
  // is reported as UTILITY by Match-V5, carry as BOTTOM. The client spells the
  // support role "SUPPORT" (older builds "DUO_SUPPORT"), and a roaming support is
  // often given no lane at all, so that pair counts too.
  if (role === "SUPPORT" || role === "DUO_SUPPORT") {
    if (lane === "BOTTOM" || lane === "NONE") return "UTILITY";
  }
  if (typeof lane !== "string" || !lane || lane === "NONE") return null;
  return lane;
}

export function reportedDamageSelfMitigated(participant?: {
  damageSelfMitigated?: unknown;
  stats?: { damageSelfMitigated?: unknown };
}): number | null {
  const value = (participant?.stats ?? participant)?.damageSelfMitigated;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

// Participant columns a later fetch can fill in, which the stored game payload may lack
export const TELEMETRY_COLUMNS = [
  "enemy_missing_pings",
  "danger_pings",
  "on_my_way_pings",
  "assist_me_pings",
  "get_back_pings",
  "vision_cleared_pings",
  "need_vision_pings",
  "push_pings",
  "all_in_pings",
  "basic_pings",
  "command_pings",
  "spell1_casts",
  "spell2_casts",
  "spell3_casts",
  "spell4_casts",
  "summoner1_casts",
  "summoner2_casts",
  "total_heal_on_teammates",
  "total_damage_shielded_on_teammates",
] as const;

export function participantRowsFromRaw(raw: any): RawParticipantRow[] {
  const participants = raw?.participants;
  if (!Array.isArray(participants)) return [];
  const identities = raw.participantIdentities || [];

  return participants.map((p: any, i: number): RawParticipantRow => {
    const s = p.stats || p;
    const player = identities[i]?.player || {};
    const augments: { slot: number; augment_id: number }[] = [];
    for (let slot = 1; slot <= AUGMENT_SLOTS; slot++) {
      const augId = s[`playerAugment${slot}`];
      if (augId && augId > 0) augments.push({ slot, augment_id: augId });
    }
    const icon = player.profileIcon;
    const runes = extractRunes(p);
    const perks = runes.runeIds.filter(
      (id) => id !== runes.primaryStyle && id !== runes.secondaryStyle,
    );
    const subteamRaw = p.playerSubteamId ?? s.playerSubteamId ?? p.subteamId ?? s.subteamId;
    const subteamId = Number(subteamRaw);
    const playerSubteamId = Number.isFinite(subteamId) && subteamId > 0 ? subteamId : null;
    const placementRaw =
      p.playerSubteamPlacement ??
      s.playerSubteamPlacement ??
      p.subteamPlacement ??
      s.subteamPlacement ??
      p.placement ??
      s.placement;
    const placementNum = Number(placementRaw);
    const playerSubteamPlacement =
      Number.isFinite(placementNum) && placementNum > 0 ? placementNum : null;
    const turretPlatesTaken =
      s.turretPlatesTaken ?? p.turretPlatesTaken ?? p.challenges?.turretPlatesTaken ?? 0;
    const baronKills = s.baronKills ?? p.baronKills ?? p.challenges?.baronKills ?? 0;
    const objectivesStolen =
      s.objectivesStolen ?? p.objectivesStolen ?? p.challenges?.objectivesStolen ?? 0;
    const objectivesStolenAssists =
      s.objectivesStolenAssists ??
      p.objectivesStolenAssists ??
      p.challenges?.objectivesStolenAssists ??
      0;
    const firstInhibitorKill =
      s.firstInhibitorKill ?? p.firstInhibitorKill ?? p.challenges?.firstInhibitorKill ?? 0;
    const firstInhibitorAssist =
      s.firstInhibitorAssist ?? p.firstInhibitorAssist ?? p.challenges?.firstInhibitorAssist ?? 0;

    return {
      participant_id: p.participantId ?? i + 1,
      puuid: realPuuid(p.puuid) ?? realPuuid(player.puuid),
      game_name:
        player.gameName || player.summonerName || p.summonerName || p.riotIdGameName || null,
      tag_line: player.tagLine || p.riotIdTagline || null,
      profile_icon: typeof icon === "number" && icon > 0 ? icon : null,
      team_id: p.teamId ?? s.teamId ?? 100,
      player_subteam_id: playerSubteamId,
      player_subteam_placement: playerSubteamPlacement,
      champion_id: p.championId ?? s.championId ?? 0,
      win: s.win ? 1 : 0,
      kills: s.kills ?? 0,
      deaths: s.deaths ?? 0,
      assists: s.assists ?? 0,
      double_kills: s.doubleKills ?? 0,
      triple_kills: s.tripleKills ?? 0,
      quadra_kills: s.quadraKills ?? 0,
      penta_kills: s.pentaKills ?? 0,
      total_damage_dealt: s.totalDamageDealtToChampions ?? s.totalDamageDealt ?? 0,
      total_damage_taken: s.totalDamageTaken ?? 0,
      true_damage: s.trueDamageDealtToChampions ?? 0,
      gold_earned: s.goldEarned ?? 0,
      total_heal: s.totalHeal ?? 0,
      largest_killing_spree: s.largestKillingSpree ?? 0,
      largest_critical_strike: s.largestCriticalStrike ?? 0,
      early_surrender: s.gameEndedInEarlySurrender ? 1 : 0,
      // Riot's "totalDamageDealt" is all damage the participant dealt —
      // champions, minions, jungle, structures — unlike total_damage_dealt
      // above, which prefers the champions-only figure. Keep both: the
      // scoreboard/records want champion damage, this new "total" record
      // wants the raw everything-included number.
      total_damage_dealt_all: Number(s.totalDamageDealt ?? 0),
      true_damage_dealt: Number(s.trueDamageDealtToChampions ?? s.trueDamageDealt ?? 0),
      physical_damage_dealt: s.physicalDamageDealtToChampions ?? 0,
      magic_damage_dealt: s.magicDamageDealtToChampions ?? 0,
      physical_damage_taken: s.physicalDamageTaken ?? 0,
      magic_damage_taken: s.magicalDamageTaken ?? 0,
      true_damage_taken: s.trueDamageTaken ?? 0,
      damage_self_mitigated: s.damageSelfMitigated ?? 0,
      damage_to_objectives: s.damageDealtToObjectives ?? 0,
      damage_to_turrets: s.damageDealtToTurrets ?? 0,
      time_cc_others: s.timeCCingOthers ?? p.timeCCingOthers ?? null,
      total_cc_dealt:
        s.totalTimeCrowdControlDealt ??
        s.totalTimeCCDealt ??
        p.totalTimeCrowdControlDealt ??
        p.totalTimeCCDealt ??
        null,
      longest_alive: s.longestTimeSpentLiving ?? 0,
      killing_sprees: s.killingSprees ?? 0,
      first_blood_kill: s.firstBloodKill ? 1 : 0,
      first_blood_assist: s.firstBloodAssist ? 1 : 0,
      gold_spent: s.goldSpent ?? 0,
      champ_level: s.champLevel ?? 0,
      total_minions_killed: s.totalMinionsKilled ?? 0,
      neutral_minions_killed: s.neutralMinionsKilled ?? 0,
      neutral_minions_enemy_jungle: s.neutralMinionsKilledEnemyJungle ?? 0,
      neutral_minions_team_jungle: s.neutralMinionsKilledTeamJungle ?? 0,
      turret_kills: s.turretKills ?? 0,
      inhibitor_kills: s.inhibitorKills ?? 0,
      turret_plates_taken: turretPlatesTaken,
      first_tower_kill: s.firstTowerKill ? 1 : 0,
      first_tower_assist: s.firstTowerAssist ? 1 : 0,
      first_inhibitor_kill: firstInhibitorKill ? 1 : 0,
      first_inhibitor_assist: firstInhibitorAssist ? 1 : 0,
      baron_kills: baronKills,
      objectives_stolen: objectivesStolen,
      objectives_stolen_assists: objectivesStolenAssists,
      total_units_healed: s.totalUnitsHealed ?? 0,
      vision_score: s.visionScore ?? 0,
      wards_placed: s.wardsPlaced ?? 0,
      wards_killed: s.wardsKilled ?? 0,
      vision_wards_bought: s.visionWardsBoughtInGame ?? 0,
      sight_wards_bought: s.sightWardsBoughtInGame ?? 0,
      enemy_missing_pings: s.enemyMissingPings ?? p.enemyMissingPings ?? null,
      danger_pings: s.dangerPings ?? p.dangerPings ?? null,
      on_my_way_pings: s.onMyWayPings ?? p.onMyWayPings ?? null,
      assist_me_pings: s.assistMePings ?? p.assistMePings ?? null,
      get_back_pings: s.getBackPings ?? p.getBackPings ?? null,
      vision_cleared_pings: s.visionClearedPings ?? p.visionClearedPings ?? null,
      need_vision_pings: s.needVisionPings ?? p.needVisionPings ?? null,
      push_pings: s.pushPings ?? p.pushPings ?? null,
      all_in_pings: s.allInPings ?? p.allInPings ?? null,
      basic_pings: s.basicPings ?? p.basicPings ?? null,
      command_pings: s.commandPings ?? p.commandPings ?? null,
      spell1_casts: s.spell1Casts ?? p.spell1Casts ?? null,
      spell2_casts: s.spell2Casts ?? p.spell2Casts ?? null,
      spell3_casts: s.spell3Casts ?? p.spell3Casts ?? null,
      spell4_casts: s.spell4Casts ?? p.spell4Casts ?? null,
      summoner1_casts: s.summoner1Casts ?? p.summoner1Casts ?? null,
      summoner2_casts: s.summoner2Casts ?? p.summoner2Casts ?? null,
      total_heal_on_teammates:
        s.totalHealsOnTeammates ??
        s.totalHealOnTeammates ??
        p.totalHealsOnTeammates ??
        p.totalHealOnTeammates ??
        null,
      total_damage_shielded_on_teammates:
        s.totalDamageShieldedOnTeammates ?? p.totalDamageShieldedOnTeammates ?? null,
      spell1: p.spell1Id ?? p.summoner1Id ?? s.spell1Id ?? s.summoner1Id ?? null,
      spell2: p.spell2Id ?? p.summoner2Id ?? s.spell2Id ?? s.summoner2Id ?? null,
      cs:
        s.totalCreepScore != null
          ? Number(s.totalCreepScore)
          : Number(s.totalMinionsKilled ?? p.totalMinionsKilled ?? 0) +
            Number(s.neutralMinionsKilled ?? p.neutralMinionsKilled ?? 0),
      team_position: normalizeTeamPosition(p, s),
      rune0: perks[0] ?? null,
      rune1: perks[1] ?? null,
      rune2: perks[2] ?? null,
      rune3: perks[3] ?? null,
      rune4: perks[4] ?? null,
      rune5: perks[5] ?? null,
      primary_style: runes.primaryStyle,
      secondary_style: runes.secondaryStyle,
      items: [s.item0, s.item1, s.item2, s.item3, s.item4, s.item5, s.item6].map((it) =>
        typeof it === "number" ? it : null,
      ),
      augments,
    };
  });
}

export interface GameDenorm {
  is_remake: number;
  queue_id: number | null;
  game_version: string | null;
}

export interface RawTeamRow {
  team_id: number;
  win: number | null;
  baron_kills: number;
  dragon_kills: number;
  rift_herald_kills: number;
  horde_kills: number;
  atakhan_kills: number;
  tower_kills: number;
  inhibitor_kills: number;
  first_baron: number;
  first_dragon: number;
  first_herald: number;
  first_tower: number;
  first_blood: number;
}

export interface RawBanRow {
  team_id: number;
  pick_turn: number;
  champion_id: number;
}

export function teamRowsFromRaw(raw: any): { teams: RawTeamRow[]; bans: RawBanRow[] } {
  if (!Array.isArray(raw?.teams)) return { teams: [], bans: [] };

  const teams: RawTeamRow[] = [];
  const bans: RawBanRow[] = [];
  for (const team of raw.teams) {
    const teamId = Number(team?.teamId);
    if (!Number.isInteger(teamId)) continue;
    teams.push({
      team_id: teamId,
      win:
        typeof team?.win === "boolean"
          ? team.win
            ? 1
            : 0
          : team?.win === "Win"
            ? 1
            : team?.win === "Fail"
              ? 0
              : null,
      baron_kills: Number(team?.baronKills) || 0,
      dragon_kills: Number(team?.dragonKills) || 0,
      rift_herald_kills: Number(team?.riftHeraldKills) || 0,
      horde_kills: Number(team?.hordeKills) || 0,
      atakhan_kills: Number(team?.atakhanKills) || 0,
      tower_kills: Number(team?.towerKills) || 0,
      inhibitor_kills: Number(team?.inhibitorKills) || 0,
      first_baron: team?.firstBaron ? 1 : 0,
      first_dragon: team?.firstDragon || team?.firstDargon ? 1 : 0,
      first_herald: team?.firstHerald ? 1 : 0,
      first_tower: team?.firstTower ? 1 : 0,
      first_blood: team?.firstBlood ? 1 : 0,
    });

    if (!Array.isArray(team?.bans)) continue;
    for (const ban of team.bans) {
      const championId = Number(ban?.championId);
      const pickTurn = Number(ban?.pickTurn);
      if (championId === -1 || !Number.isInteger(championId) || !Number.isInteger(pickTurn)) {
        continue;
      }
      bans.push({ team_id: teamId, pick_turn: pickTurn, champion_id: championId });
    }
  }
  return { teams, bans };
}

export interface RawParticipantChallengeRow {
  game_id: number;
  participant_id: number;
  challenge_key: string;
  value: number;
}

// Numbers without a column of their own, kept next to the challenges
const SUMMARY_KEYS = [
  "totalTimeSpentDead",
  "itemsPurchased",
  "consumablesPurchased",
  "damageDealtToBuildings",
  "turretTakedowns",
  "inhibitorTakedowns",
  "nexusTakedowns",
  "champExperience",
];

export function challengeRowsFromRaw(raw: any, gameId: number): RawParticipantChallengeRow[] {
  const participants = raw?.participants;
  if (!Array.isArray(participants)) return [];

  const rows: RawParticipantChallengeRow[] = [];
  for (let index = 0; index < participants.length; index++) {
    const participant = participants[index];
    const challenges = participant?.challenges;
    if (!challenges || typeof challenges !== "object" || Array.isArray(challenges)) continue;

    // Only the general mission counters (snowballs, poros, hexgates...); event ones come and go
    const extras = [
      ...Object.entries(participant.missions ?? {}).filter(([k]) => k.startsWith("Missions_")),
      ...SUMMARY_KEYS.map((k) => [k, participant[k]] as const),
    ];
    for (const [challengeKey, value] of [...Object.entries(challenges), ...extras]) {
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      rows.push({
        game_id: gameId,
        participant_id: participant.participantId ?? index + 1,
        challenge_key: challengeKey,
        value,
      });
    }
  }
  return rows;
}

import { measuredAllyProtection, type ScoreInput } from "../../shared/opScore";
import type { MatchParticipantRecord, ParsedParticipant } from "../../shared/api";

// The main process sends participants already unpicked from the match payload,
// so all that's left is marking which rows are ours.
export function parseParticipants(
  participants: MatchParticipantRecord[] | undefined,
  selfPuuids: string[] | null,
): ParsedParticipant[] {
  if (!participants) return [];

  return participants.map((p) => ({
    ...p,
    cs: p.cs ?? 0,
    gameName: p.gameName,
    tagLine: p.tagLine,
    runeIds: p.runeIds ?? [],
    primaryStyle: p.primaryStyle ?? null,
    secondaryStyle: p.secondaryStyle ?? null,
    statShardIds: p.statShardIds ?? [],
    summonerName: p.gameName || `Player ${p.participantId}`,
    isSelf: selfPuuids != null && p.puuid != null && selfPuuids.includes(p.puuid),
  }));
}

// The score systems need the queue and game length on top of each player's stats; the scoreboard
// holds those on the game record rather than on the participants.
export function scoreInputsFor(
  participants: MatchParticipantRecord[],
  game: { queue_id: number; game_duration: number },
): ScoreInput[] {
  return participants.map((p) => ({
    participantId: p.participantId,
    teamId: p.teamId,
    championId: p.championId,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    doubleKills: p.doubleKills,
    tripleKills: p.tripleKills,
    quadraKills: p.quadraKills,
    pentaKills: p.pentaKills,
    totalDamageDealtToChampions: p.totalDamageDealtToChampions,
    totalDamageTaken: p.totalDamageTaken,
    items: p.items,
    augments: p.augments,
    magicDamageToChampions: p.magicDamageToChampions,
    physicalDamageToChampions: p.physicalDamageToChampions,
    trueDamageToChampions: p.trueDamageToChampions,
    damageSelfMitigated: p.damageSelfMitigated,
    goldEarned: p.goldEarned,
    totalHeal: p.totalHeal,
    win: p.win,
    queueId: game.queue_id,
    gameDuration: game.game_duration,
    teamPosition: p.teamPosition,
    cs: p.cs,
    visionScore: p.visionScore,
    timeCcingOthers: p.timeCcOthers,
    healOnTeammates: p.totalHealOnTeammates,
    shieldedOnTeammates: p.totalDamageShieldedOnTeammates,
    damageToObjectives: p.damageToObjectives,
    damageDealtToTurrets: p.damageToTurrets,
    firstBlood: p.firstBloodKill,
    objectivesStolen: p.objectivesStolen,
    turretTakedowns: p.challenges?.turretTakedowns,
    secondsDead: p.challenges?.totalTimeSpentDead,
    soloKills: p.challenges?.soloKills,
    outnumberedKills: p.challenges?.outnumberedKills,
    saveAllyFromDeath: p.challenges?.saveAllyFromDeath,
    largeShutdownsConceded: p.largeShutdownsConceded,
    wardsPlaced: p.wardsPlaced,
    wardsKilled: p.wardsKilled,
    controlWardsPlaced: p.challenges?.controlWardsPlaced,
    dragonTakedowns: p.challenges?.dragonTakedowns,
    baronTakedowns: p.challenges?.baronTakedowns,
    voidMonsterKill: p.challenges?.voidMonsterKill,
    turretPlatesTaken: p.turretPlatesTaken,
    allyProtection: measuredAllyProtection(
      p.challenges?.totalTimeSpentDead,
      p.totalHealOnTeammates,
      p.totalDamageShieldedOnTeammates,
    ),
    subteamId: p.playerSubteamId,
    placement: p.playerSubteamPlacement,
  }));
}

export function groupByTeam(participants: ParsedParticipant[]): Map<number, ParsedParticipant[]> {
  const teams = new Map<number, ParsedParticipant[]>();
  for (const p of participants) {
    if (!teams.has(p.teamId)) teams.set(p.teamId, []);
    teams.get(p.teamId)!.push(p);
  }
  return teams;
}

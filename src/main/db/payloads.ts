import Database from "better-sqlite3";
import { db } from "../db";
import { applyEogTelemetry } from "./eog";
import {
  challengeRowsFromRaw,
  type GameDenorm,
  type RawParticipantRow,
  teamRowsFromRaw,
} from "./payload-parse";

export * from "./payload-parse";

let writeParticipantsStmts: {
  participant: Database.Statement;
  augment: Database.Statement;
  challenge: Database.Statement;
  savedTelemetry: Database.Statement;
  clearParticipants: Database.Statement;
  clearAugments: Database.Statement;
  clearChallenges: Database.Statement;
  team: Database.Statement;
  ban: Database.Statement;
  clearTeams: Database.Statement;
  clearBans: Database.Statement;
} | null = null;

export function resetParticipantStatements(): void {
  writeParticipantsStmts = null;
}

export function participantStatements() {
  if (!writeParticipantsStmts) {
    writeParticipantsStmts = {
      participant: db.prepare(`
        INSERT OR REPLACE INTO match_participants (
          game_id, participant_id, puuid, game_name, tag_line, profile_icon,
          team_id, player_subteam_id, player_subteam_placement, champion_id, win, kills, deaths, assists,
          double_kills, triple_kills, quadra_kills, penta_kills,
          total_damage_dealt, total_damage_taken, true_damage, gold_earned, total_heal,
          largest_killing_spree, largest_critical_strike, cs, early_surrender,
          total_damage_dealt_all, true_damage_dealt,
          physical_damage_dealt, magic_damage_dealt, physical_damage_taken, magic_damage_taken,
          true_damage_taken, damage_self_mitigated, damage_to_objectives, damage_to_turrets,
          time_cc_others, total_cc_dealt, longest_alive, killing_sprees,
          first_blood_kill, first_blood_assist,
          gold_spent, champ_level, total_minions_killed, neutral_minions_killed,
          neutral_minions_enemy_jungle, neutral_minions_team_jungle, turret_kills,
          inhibitor_kills, turret_plates_taken, first_tower_kill, first_tower_assist,
          first_inhibitor_kill, first_inhibitor_assist, baron_kills, objectives_stolen,
          objectives_stolen_assists, total_units_healed, vision_score, wards_placed,
          wards_killed, vision_wards_bought, sight_wards_bought,
          enemy_missing_pings, danger_pings, on_my_way_pings, assist_me_pings,
          get_back_pings, vision_cleared_pings, need_vision_pings, push_pings,
          all_in_pings, basic_pings, command_pings,
          spell1_casts, spell2_casts, spell3_casts, spell4_casts,
          summoner1_casts, summoner2_casts,
          total_heal_on_teammates, total_damage_shielded_on_teammates,
          is_remake, queue_id, game_version,
          spell1, spell2, item0, item1, item2, item3, item4, item5, item6,
          team_position,
          rune0, rune1, rune2, rune3, rune4, rune5,
          primary_style, secondary_style
        ) VALUES (
          @game_id, @participant_id, @puuid, @game_name, @tag_line, @profile_icon,
          @team_id, @player_subteam_id, @player_subteam_placement, @champion_id, @win, @kills, @deaths, @assists,
          @double_kills, @triple_kills, @quadra_kills, @penta_kills,
          @total_damage_dealt, @total_damage_taken, @true_damage, @gold_earned, @total_heal,
          @largest_killing_spree, @largest_critical_strike, @cs, @early_surrender,
          @total_damage_dealt_all, @true_damage_dealt,
          @physical_damage_dealt, @magic_damage_dealt, @physical_damage_taken, @magic_damage_taken,
          @true_damage_taken, @damage_self_mitigated, @damage_to_objectives, @damage_to_turrets,
          @time_cc_others, @total_cc_dealt, @longest_alive, @killing_sprees,
          @first_blood_kill, @first_blood_assist,
          @gold_spent, @champ_level, @total_minions_killed, @neutral_minions_killed,
          @neutral_minions_enemy_jungle, @neutral_minions_team_jungle, @turret_kills,
          @inhibitor_kills, @turret_plates_taken, @first_tower_kill, @first_tower_assist,
          @first_inhibitor_kill, @first_inhibitor_assist, @baron_kills, @objectives_stolen,
          @objectives_stolen_assists, @total_units_healed, @vision_score, @wards_placed,
          @wards_killed, @vision_wards_bought, @sight_wards_bought,
          @enemy_missing_pings, @danger_pings, @on_my_way_pings, @assist_me_pings,
          @get_back_pings, @vision_cleared_pings, @need_vision_pings, @push_pings,
          @all_in_pings, @basic_pings, @command_pings,
          @spell1_casts, @spell2_casts, @spell3_casts, @spell4_casts,
          @summoner1_casts, @summoner2_casts,
          @total_heal_on_teammates, @total_damage_shielded_on_teammates,
          @is_remake, @queue_id, @game_version,
          @spell1, @spell2, @item0, @item1, @item2, @item3, @item4, @item5, @item6,
          @team_position,
          @rune0, @rune1, @rune2, @rune3, @rune4, @rune5,
          @primary_style, @secondary_style
        )
      `),
      augment: db.prepare(`
        INSERT OR REPLACE INTO match_participant_augments (
          game_id, participant_id, slot, augment_id,
          champion_id, win, is_remake, queue_id, game_version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      challenge: db.prepare(`
        INSERT OR REPLACE INTO match_participant_challenges (
          game_id, participant_id, challenge_key, value
        ) VALUES (?, ?, ?, ?)
      `),
      savedTelemetry: db.prepare(`
        SELECT puuid, time_cc_others, total_cc_dealt,
               total_heal_on_teammates, total_damage_shielded_on_teammates
        FROM match_participants
        WHERE game_id = ? AND puuid IS NOT NULL AND puuid <> ''
        GROUP BY puuid HAVING COUNT(*) = 1
      `),
      clearParticipants: db.prepare("DELETE FROM match_participants WHERE game_id = ?"),
      clearAugments: db.prepare("DELETE FROM match_participant_augments WHERE game_id = ?"),
      clearChallenges: db.prepare("DELETE FROM match_challenge_values WHERE game_id = ?"),
      team: db.prepare(`
        INSERT OR REPLACE INTO match_teams (
          game_id, team_id, win, baron_kills, dragon_kills, rift_herald_kills,
          horde_kills, atakhan_kills, tower_kills, inhibitor_kills,
          first_baron, first_dragon, first_herald, first_tower, first_blood
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `),
      ban: db.prepare(`
        INSERT OR REPLACE INTO match_bans (game_id, team_id, pick_turn, champion_id)
        VALUES (?, ?, ?, ?)
      `),
      clearTeams: db.prepare("DELETE FROM match_teams WHERE game_id = ?"),
      clearBans: db.prepare("DELETE FROM match_bans WHERE game_id = ?"),
    };
  }
  return writeParticipantsStmts;
}

export function writeTeamsAndBans(gameId: number, raw: any): void {
  // A payload without teams (old Riot sync) leaves the rows a download brought as they are
  if (!Array.isArray(raw?.teams)) return;
  const { teams, bans } = teamRowsFromRaw(raw);
  const stmts = participantStatements();
  stmts.clearTeams.run(gameId);
  stmts.clearBans.run(gameId);
  for (const team of teams) {
    stmts.team.run(
      gameId,
      team.team_id,
      team.win,
      team.baron_kills,
      team.dragon_kills,
      team.rift_herald_kills,
      team.horde_kills,
      team.atakhan_kills,
      team.tower_kills,
      team.inhibitor_kills,
      team.first_baron,
      team.first_dragon,
      team.first_herald,
      team.first_tower,
      team.first_blood,
    );
  }
  for (const ban of bans) {
    stmts.ban.run(gameId, ban.team_id, ban.pick_turn, ban.champion_id);
  }
}

// Replaces one game's participant rows wholesale. Callers are already inside a
// transaction; this deliberately isn't one, so a game and its participants
// commit together or not at all.
export function writeParticipants(
  gameId: number,
  meta: GameDenorm,
  rows: RawParticipantRow[],
  raw?: any,
): void {
  const stmts = participantStatements();
  type SavedTelemetry = Pick<
    RawParticipantRow,
    | "puuid"
    | "time_cc_others"
    | "total_cc_dealt"
    | "total_heal_on_teammates"
    | "total_damage_shielded_on_teammates"
  >;
  const saved = new Map(
    (stmts.savedTelemetry.all(gameId) as SavedTelemetry[]).map((row) => [row.puuid, row]),
  );
  for (const [index, row] of rows.entries()) {
    if (rows.findIndex((other) => other.puuid === row.puuid) !== index) saved.delete(row.puuid);
  }
  stmts.clearParticipants.run(gameId);
  stmts.clearAugments.run(gameId);
  // LCU game details carry no challenges: the ones a download brought stay
  const challenges = challengeRowsFromRaw(raw, gameId);
  if (challenges.length > 0) stmts.clearChallenges.run(gameId);

  for (const row of rows) {
    const prior = saved.get(row.puuid);
    stmts.participant.run({
      game_id: gameId,
      participant_id: row.participant_id,
      puuid: row.puuid,
      game_name: row.game_name,
      tag_line: row.tag_line,
      profile_icon: row.profile_icon,
      team_id: row.team_id,
      player_subteam_id: row.player_subteam_id,
      player_subteam_placement: row.player_subteam_placement,
      champion_id: row.champion_id,
      win: row.win,
      kills: row.kills,
      deaths: row.deaths,
      assists: row.assists,
      double_kills: row.double_kills,
      triple_kills: row.triple_kills,
      quadra_kills: row.quadra_kills,
      penta_kills: row.penta_kills,
      total_damage_dealt: row.total_damage_dealt,
      total_damage_taken: row.total_damage_taken,
      true_damage: row.true_damage,
      gold_earned: row.gold_earned,
      total_heal: row.total_heal,
      largest_killing_spree: row.largest_killing_spree,
      largest_critical_strike: row.largest_critical_strike,
      cs: row.cs,
      early_surrender: row.early_surrender,
      total_damage_dealt_all: row.total_damage_dealt_all,
      true_damage_dealt: row.true_damage_dealt,
      physical_damage_dealt: row.physical_damage_dealt,
      magic_damage_dealt: row.magic_damage_dealt,
      physical_damage_taken: row.physical_damage_taken,
      magic_damage_taken: row.magic_damage_taken,
      true_damage_taken: row.true_damage_taken,
      damage_self_mitigated: row.damage_self_mitigated,
      damage_to_objectives: row.damage_to_objectives,
      damage_to_turrets: row.damage_to_turrets,
      time_cc_others: row.time_cc_others ?? prior?.time_cc_others ?? 0,
      total_cc_dealt: row.total_cc_dealt ?? prior?.total_cc_dealt ?? 0,
      longest_alive: row.longest_alive,
      killing_sprees: row.killing_sprees,
      first_blood_kill: row.first_blood_kill,
      first_blood_assist: row.first_blood_assist,
      gold_spent: row.gold_spent,
      champ_level: row.champ_level,
      total_minions_killed: row.total_minions_killed,
      neutral_minions_killed: row.neutral_minions_killed,
      neutral_minions_enemy_jungle: row.neutral_minions_enemy_jungle,
      neutral_minions_team_jungle: row.neutral_minions_team_jungle,
      turret_kills: row.turret_kills,
      inhibitor_kills: row.inhibitor_kills,
      turret_plates_taken: row.turret_plates_taken,
      first_tower_kill: row.first_tower_kill,
      first_tower_assist: row.first_tower_assist,
      first_inhibitor_kill: row.first_inhibitor_kill,
      first_inhibitor_assist: row.first_inhibitor_assist,
      baron_kills: row.baron_kills,
      objectives_stolen: row.objectives_stolen,
      objectives_stolen_assists: row.objectives_stolen_assists,
      total_units_healed: row.total_units_healed,
      vision_score: row.vision_score,
      wards_placed: row.wards_placed,
      wards_killed: row.wards_killed,
      vision_wards_bought: row.vision_wards_bought,
      sight_wards_bought: row.sight_wards_bought,
      enemy_missing_pings: row.enemy_missing_pings,
      danger_pings: row.danger_pings,
      on_my_way_pings: row.on_my_way_pings,
      assist_me_pings: row.assist_me_pings,
      get_back_pings: row.get_back_pings,
      vision_cleared_pings: row.vision_cleared_pings,
      need_vision_pings: row.need_vision_pings,
      push_pings: row.push_pings,
      all_in_pings: row.all_in_pings,
      basic_pings: row.basic_pings,
      command_pings: row.command_pings,
      spell1_casts: row.spell1_casts,
      spell2_casts: row.spell2_casts,
      spell3_casts: row.spell3_casts,
      spell4_casts: row.spell4_casts,
      summoner1_casts: row.summoner1_casts,
      summoner2_casts: row.summoner2_casts,
      total_heal_on_teammates: row.total_heal_on_teammates ?? prior?.total_heal_on_teammates ?? 0,
      total_damage_shielded_on_teammates:
        row.total_damage_shielded_on_teammates ?? prior?.total_damage_shielded_on_teammates ?? 0,
      team_position: row.team_position,
      is_remake: meta.is_remake,
      queue_id: meta.queue_id,
      game_version: meta.game_version,
      spell1: row.spell1,
      spell2: row.spell2,
      item0: row.items[0],
      item1: row.items[1],
      item2: row.items[2],
      item3: row.items[3],
      item4: row.items[4],
      item5: row.items[5],
      item6: row.items[6],
      rune0: row.rune0,
      rune1: row.rune1,
      rune2: row.rune2,
      rune3: row.rune3,
      rune4: row.rune4,
      rune5: row.rune5,
      primary_style: row.primary_style,
      secondary_style: row.secondary_style,
    });

    for (const aug of row.augments) {
      stmts.augment.run(
        gameId,
        row.participant_id,
        aug.slot,
        aug.augment_id,
        row.champion_id,
        row.win,
        meta.is_remake,
        meta.queue_id,
        meta.game_version,
      );
    }
  }
  for (const challenge of challenges) {
    stmts.challenge.run(
      challenge.game_id,
      challenge.participant_id,
      challenge.challenge_key,
      challenge.value,
    );
  }
  writeTeamsAndBans(gameId, raw);
  applyEogTelemetry(gameId);
}

# Rift Rating

## Active formula (version 18)

Eligible queues are scored by `computeMatchScoreBreakdowns` in `src/shared/opScore.ts`. It grades the player's own game: winning or losing adds nothing.

**Profile.** The weights follow how the player played, checked in this order. "Share" is the player's multiple of their team's average, with idle teammates left out.

| Condition                                                              | Profile                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Frontline without high damage                                          | Tank                                                                      |
| Frontline and high damage, champion class Mage                         | Battlemage                                                                |
| Frontline and high damage, melee champion (plus Gnar, Urgot and Jayce) | Bruiser                                                                   |
| Ally healing and shielding share of 1.5 and 300 a minute               | Support                                                                   |
| High damage (share of 1.15)                                            | the champion's damage class, else Fighter (melee) or Marksman             |
| Nothing above                                                          | average of the champion's two classes (Data Dragon tags), or its only one |

Frontline is damage taken plus mitigated: a share of 1.15 with two tank items, or 1.5 without them. Guardian Angel, Maw of Malmortius and Death's Dance do not count as tank items. With fewer than three non-idle players in a team only the champion classes are used.

**Parts.** Each earns `weight × min(1, value / full credit) ^ 1.3`. The weights add up to 107.5.

| Part                            | Full credit at                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------- |
| KDA                             | 8                                                                                  |
| Kill participation              | 90% (Arena: of the subteam)                                                        |
| Damage to champions             | 1.6 × team average (Bruiser and Battlemage 2.08)                                   |
| Damage taken plus mitigated     | 1.7 × team average (Bruiser and Battlemage 2.21)                                   |
| Healing and shields on allies   | 3 × team average                                                                   |
| Crowd control a minute          | 1.5 × the champion's usual (half that on Rift)                                     |
| Gold earned                     | 1.6 × team average                                                                 |
| Objectives (Summoner's Rift)    | 1.6 × team average of damage and epic takedowns                                    |
| Vision, CS a minute (Rift only) | 2.3 × team average for vision, 1.5 × for CS; no CS for Support profile or position |

A part with no data, or with no benchmark because the whole team recorded nothing, drops out and the others share its weight. The crowd control weight shrinks for champions who usually apply less than 1.4 s a minute, down to nothing; the usual values are in `src/shared/champion-cc.ts`. Damage taken only weighs for the frontline profiles, Fighter and Tank.

**Bonuses.** 7 for a penta (quadra 5.25, triple 3.5, double 1.75) and up to 7 for leading the second-highest damage by 20–70%. The score is rounded and held between 10 and 100; an idle player is capped at 10. Queues excluded by `NO_STATS_QUEUE_IDS`, including queue 0 and custom Mayhem, and lobbies without a single kill get no score. The calculation also returns no scores if a participant's required combat or gold values are negative or non-finite. [Queue exclusions](../src/shared/queues.ts)

With a complete lobby each part shows its place among all players, also against players whose profile gives that part no weight or whose team recorded nothing. The breakdown also shows the share of stored scores of the same champion in the same mode that are lower (2400 and 2450 count as one mode; with fewer than 20 games there, the mode where the champion has the most games is used). It draws on every player in the visible accounts' own games, so games of hidden accounts and search imports are left out.

## Lobby completeness and ranking

- A two-sided lobby needs ten distinct participants, five on each team. An Arena lobby needs four duos, six trios or eight duos, with consistent and unique placements. Other lobbies still get scores, but no lobby rank and no MVP or ACE.
- Active players order by the unrounded total, then by participant ID. Idle players (from 360 seconds, under 40 champion damage and 110 gold a minute) come last, are capped at 10 and get no badge.
- MVP goes to the best player of the winning side and ACE to the best of the losing side. In Arena the top half of subteams counts as winners.

## Storage and recalculation

- `backfillScores` writes `score` and `score_breakdown_json` to `match_participants`, `player_stats` and `tracked_game_stats`. Remakes get null.
- At startup `checkScoreBackfill` compares the saved key (formula version, hash of the tuning numbers, input revision, champion data version) and rescores everything when it differs. Otherwise `repairDerivedScores` fills missing scores and replaces breakdowns that `readRating` rejects, but only after an app update, once a week, or when missing account rows were just added. Startup also attempts missing scores for eligible non-remake games; unscorable games can remain without a score.
- Ingest and a telemetry refresh rescore the match. A backup import recalculates at the end. **Tools → Repair Center → Recalculate scores** does it by hand.
- Timeline and Live Game data do not affect the score.

[Formula](../src/shared/opScore.ts) · [inputs and storage](../src/main/db/scoring.ts) · [score window](../src/renderer/components/ScoreBreakdownTooltip.tsx) · [checks](../scripts/check-scores.mjs)

## Display in the application

Match History, the Scoreboard and the **Rift Rating** tile in Match Details open the same window. It lists the match's players, the lobby place, the comparison with stored scores of the same champion and mode, and each part's value, place and points. When `readRating` rejects a stored breakdown, the views still show the stored number and the window says the breakdown is unavailable. The parts card compares each part with the newest 1,000 other games of that champion in the mode (damage, damage taken, healing and gold per minute); a part needs 20 games and a weight of at least 0.5.

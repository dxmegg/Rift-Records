# Rift Rating

## Active formula (version 17)

Every queue is scored by `computeMatchScoreBreakdowns` in `src/shared/opScore.ts`. It grades the player's own game: winning or losing adds nothing.

**Profile.** The weights follow how the player played, checked in this order. "Share" is the player's multiple of their team's average, with idle teammates left out.

| Condition                                                              | Profile                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Frontline without high damage                                          | Tank                                                                      |
| Frontline and high damage, champion class Mage                         | Battlemage                                                                |
| Frontline and high damage, melee champion (plus Gnar, Urgot and Jayce) | Bruiser                                                                   |
| Ally healing and shielding share of 1.5 and 300 a minute               | Support                                                                   |
| High damage (share of 1.15)                                            | the champion's damage class, else Fighter (melee) or Marksman             |
| Nothing above                                                          | average of the champion's two classes (Data Dragon tags), or its only one |

Frontline is damage taken plus mitigated: a share of 1.15 with two tank items, or 1.5 without them. Guardian Angel, Maw of Malmortius and Death's Dance do not count as tank items. In teams of two only the champion classes are used.

**Parts.** Each earns `weight × min(1, value / full credit) ^ 1.3`. The weights add up to 96.

| Part                            | Full credit at                                    |
| ------------------------------- | ------------------------------------------------- |
| KDA                             | 8                                                 |
| Kill participation              | 90% (Arena: of the subteam)                       |
| Damage to champions             | 1.6 × team average (Bruiser and Battlemage 2.08)  |
| Damage taken plus mitigated     | 1.7 × team average (Bruiser and Battlemage 2.21)  |
| Healing and shields on allies   | 3 × team average                                  |
| Crowd control a minute          | 1.5 × the champion's usual (half that on Rift)    |
| Gold earned                     | 1.6 × team average                                |
| Objectives (Summoner's Rift)    | 1.6 × team average of damage and epic takedowns   |
| Vision, CS a minute (Rift only) | lobby best; no CS for Support profile or position |

A part with no data, or with nothing recorded by the whole team, drops out and the others share its weight. The crowd control weight shrinks for champions who usually apply less than 1.4 s a minute, down to nothing; the usual values are in `src/shared/champion-cc.ts`. Damage taken only weighs for the frontline profiles, Fighter and Tank.

**Bonuses.** 6.24 for a penta (quadra 4.68, triple 3.12, double 1.56) and up to 6.24 for leading the second-highest damage by 20–70%. The score is rounded and held between 10 and 100; an idle player is capped at 10. Custom games and lobbies without a single kill get no score.

With a complete lobby each part shows its place among all players, also against players whose profile gives that part no weight. The breakdown also shows the share of stored scores of the same champion in the same queue that are lower.

The rest of this document describes the version 12 pillar rating (`computePillarBreakdowns`), which the app no longer uses.

Rift Rating is the per-match player score displayed on a 0–100 scale. This reference describes formula version 12 at commit `6e8482142c9358aadb17aa22e678cee203d49aee`. Rating starts with the saved participants in one match. It produces an integer score for display, an unrounded total for ordering and, when the lobby is complete, a lobby rank and eligible badges. The [program map](program-map.md) lists the entry points across the application.

## From match data to scoring inputs

1. After a game, `captureEogGame` fetches the match details from the League client and calls `insertGameFull` with source `lcu`. LCU history imports and the Riot sync path also reach `insertGameFull`. Riot Match-V5 first passes through `normalizeMatchPayload`, which brings `info.participants` and match metadata into the ingest shape. [Post-game capture](../src/main/lcu/capture.ts) · [LCU history](../src/main/lcu/backfill.ts) · [download routing](../src/main/data-download.ts) · [Riot normalization](../src/main/riot-api.ts)
2. `participantRowsFromRaw` reads `participant.stats` when present and otherwise reads the participant itself. Full ingest writes match metadata, participant rows, build data and the account rows, then calls `backfillScores([gameId])` in the same transaction. An already saved match can take the `insertTrackedStatsOnly` path, which calculates the newly tracked account's result from the saved lobby. [Payload parser](../src/main/db/payload-parse.ts) · [ingest](../src/main/db/ingest.ts) · [participant writes](../src/main/db/payloads.ts)
3. `backfillScores` groups participants by game. `SCORE_ROW_COLUMNS` and `SCORE_EXTRA_COLUMNS` read the saved facts and derived evidence, and `scoreInputsFromRows` assembles `ScoreInput[]`. `computeMatchScores` receives the lobby and the Data Dragon champion class map from `getChampionClasses`. [Scoring queries and mapper](../src/main/db/scoring.ts) · [champion data](../src/main/dragon.ts) · [score entry point](../src/shared/opScore.ts)

| Input group            | Saved source and interpretation                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Match and roster       | `games.queue_id` and `games.game_duration` select the mode and duration in seconds. `match_participants` supplies participant ID, team, champion and win, plus Rift position or Arena subteam ID and placement.                                                                                                                                                                                                                                             |
| Combat and economy     | The participant row supplies kills, deaths, assists, multikill counters, first blood, champion damage, damage taken, self-mitigation, total healing and gold earned. `total_damage_dealt` is `totalDamageDealtToChampions`, and 0 when the payload omits it (the column is `NOT NULL`).                                                                                                                                                                     |
| Build and utility      | Item slots, runes and most utility counters come from the participant row. Augments come from `match_participant_augments` in slot order. Ally protection combines healing and shielding of teammates. Control uses `time_cc_others`. Rift also uses CS, vision, turret damage and damage to objectives.                                                                                                                                                    |
| Optional counters      | `match_participant_challenges` exposes saved challenge values such as `totalTimeSpentDead`, `turretTakedowns`, `soloKills`, `outnumberedKills` and `saveAllyFromDeath`. It is a view over the challenge name and value tables. `challengeRowsFromRaw` reads finite numeric counters and copies selected top-level summary fields when the participant has a `challenges` object. A participant rewrite with no counters preserves the saved challenge rows. |
| Time series and events | `match_timeline_frames` and `live_game_data` supply tempo evidence where enabled. `match_timeline_events` supplies shutdown counts and Rift/Swiftplay momentum evidence. Sources can arrive after the initial rating.                                                                                                                                                                                                                                       |

[Participant parser](../src/main/db/payload-parse.ts) · [challenge storage](../src/main/db/schema.ts) · [input mapping](../src/main/db/scoring.ts) · [tempo evidence](../src/main/db/rating-tempo.ts)

The first calculation can use the match details alone. After capture, the app requests fuller data in the background. The account history service (SGP) applies the summary counters after parsing a detail response with timeline frames, then stores that timeline. If the SGP request fails and no timeline is already saved, the automatic fallback tries the League client's timeline for Mayhem and the Riot timeline for eligible other queues. The match can retain a rating based on its existing inputs if enrichment fails. [Capture and enrichment trigger](../src/main/lcu/capture.ts) · [summary, detail and fallback paths](../src/main/lcu/historyService.ts)

## Formula selection

| Queues                                       | Production variant                       |                          Pillar curve exponent | Reference scale |                        Base points |
| -------------------------------------------- | ---------------------------------------- | ---------------------------------------------: | --------------: | ---------------------------------: |
| ARAM Mayhem `2400` and Mayhem Classic `2450` | Mayhem pillars                           |                                             10 |            0.82 |                                 90 |
| Summoner's Rift `400`, `420` and `440`       | Rift pillars                             |                                             10 |            0.73 |                                 90 |
| ARAM `450`                                   | ARAM pillars                             |                                              3 |            0.89 |                                 95 |
| Swiftplay `480`                              | Rift-style pillars with Swiftplay tuning |                                              3 |            0.73 |                                 92 |
| Arena `1700`, `1740` and `1750`              | Arena pillars                            | 1.15 for duos or unknown shape, 0.85 for trios |               1 | 100 including placement when known |
| Other queues                                 | `transitional` component breakdown       |                               Per score system |   Per component |                   Per score system |

`computeMatchScoreBreakdowns` selects the variant using the first participant's queue. In the non-Arena pillar modes, it creates an intermediate component breakdown to carry the AFK and short-game flags and the optional Rift lane-lead ratio. It then replaces the public result with pillars and clears the component accounting. An explicit tuning argument, including `false`, is a test/calibration path that returns the transitional result directly. [Queue IDs](../src/shared/queues.ts) · [dispatch and component systems](../src/shared/opScore.ts) · [pillar tuning](../src/shared/rift-rating.ts)

The transitional path uses class-weighted ARAM components for `65` and `100`, and Rift contribution components for `430`, `490` and `700`. Contribution components use `weight × clamp(value / reference, 0, 1)^1.05` with runner-up references where configured. The component budget normalizes to 90 points, with unused weights transferred to eligible measurements. The Rift calculation trusts positions when each represented team has exactly one of each of the five roles. It then uses Utility, Jungle or lane weights, with the lane blend also used when positions are unreliable. The transitional effective class can change with build and performance evidence. Raw totals are multiplied by ten. Display converts the prior 1–10 tenth-point score to an integer, so these queues have a minimum displayed score of 10.

Other queues, including custom Mayhem `3270`, take the generic formula directly on the 0–100 scale. It scales class weights to 90 points, grades conventional KDA against 8 and kill participation against 0.90, and uses lobby maxima (at least 1) for champion damage, damage taken, healing and gold. Components use a 1.3 power curve. Generic bonuses are 4 for a win, 0.75/1.5/2.25/3 for the highest recorded double/triple/quadra/penta, and up to 3 for the lobby damage leader if the runner-up has positive damage. The carry bonus grows linearly from zero at 1.2 times the runner-up's damage to 3 points at 1.7 times. Generic kill participation is treated as zero when the team has no kills. Generic scores use components and bonuses as the full raw total. [Component weights and formulas](../src/shared/opScore.ts)

### Transitional ARAM and Rift bonuses and Impact

The contribution formula adds up to 10 points in bonuses on the displayed scale. A win reserves 4. The remaining budget is awarded in order to solo kills (0.5 each, capped at 1.5), outnumbered kills (0.8 each, capped at 1.6), ally saves (0.6 each, capped at 1.8), first blood (0.5), a Rift objective steal (1) and the highest recorded multikill tier (1.125 for a double through 4.5 for a penta). Earlier awards can reduce the points left for later ones.

Impact is capped at ±4.5 points on this scale. For a five-player team with positive damage and gold totals, Gold ROI applies after at least 600 seconds to Marksman, Mage, Assassin and Fighter profiles. Divide the player's share of team champion damage by the greater of 0.12 and their share of team gold. ROI of at least 1.35 adds 2.5 points, and ROI of at most 0.70 subtracts 2. Time dead above 0.18 of match duration incurs a linear penalty reaching −3.5 at 0.32. Each qualifying late shutdown conceded subtracts 1 point, using the same event threshold as the pillar modes. [Contribution bonus order, scale and Impact](../src/shared/opScore.ts)

## Mayhem, Rift, ARAM and Swiftplay pillars

For each active metric, divide the value by its target, clamp that ratio to `[0, 1]`, divide by the mode's reference scale, cap at 1 and raise it to the mode's curve exponent. Each pillar rounds 100 times the weighted mean of its active metrics. The overall pillar average uses those rounded scores and the pillar weights below. A pillar with no active metric has `score: null` and `weight: 0`. The raw rating is `(base / 100) × weighted pillar average + bonuses + Impact`. The displayed score rounds after clamping to `[0, 100]`, or `[0, 10]` when flagged AFK. [Metric and pillar calculation](../src/shared/rift-rating.ts)

Pillar Impact keeps the ±4 cap. Gold ROI applies from 600 seconds to a full team with at least 0.12 of team gold, except Tank and Support: it adds up to 2.5 and subtracts up to 2, or up to 0.5 in a win.

The match role is resolved before the pillars are weighted. See [Match roles](#match-roles).

| Pillar                   | Weight in the overall average                                                                                | Metrics and weights within the pillar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Combat**               | Mayhem and Rift 3, ARAM 4, Swiftplay 3.5. A Tank uses 0.67 of that weight.                                   | Champion damage per minute versus the lobby runner-up (2), kill participation versus 0.90, or 0.75 in Swiftplay (1), and scoring KDA versus 8 (1). Kill participation is `(kills + assists) / team kills`. Scoring KDA is `(kills + 0.7 × assists) / (1 + 5 × deaths per minute)`. Rift/Swiftplay can add lane lead (0.65) based on final gold/min or CS/min against the opposing laner. It uses the higher of the gold lead divided by 15% and the CS/min lead divided by 1.8, clamped to 0–1, when the intermediate calculation has a valid matchup. Utility and Jungle have no lane-lead component. |
| **Survival & Frontline** | Tank 2, or 1.75 in ARAM. Bruiser 1.5. Damage and Support 1.                                                  | Tank and Bruiser: damage taken per minute (2) and self-mitigation (1) against the lobby runner-up. Damage and Support: `1 − (seconds dead / duration) / dead-share cap` (1). The cap is 1 in Mayhem/Rift, 0.45 in ARAM and 0.33 in Swiftplay.                                                                                                                                                                                                                                                                                                                                                          |
| **Support & Control**    | Support 2.5. Tank and Bruiser 1. Damage is not measured.                                                     | Ally protection for a Support with any recorded protection (2) and crowd control (1) use lobby runner-up references, multiplied by 1.15 in ARAM. Rift/Swiftplay also uses vision per minute against 1.8 for Utility (2) or 1 otherwise (1).                                                                                                                                                                                                                                                                                                                                                            |
| **Objectives & Economy** | Mayhem 0.5, Rift and Swiftplay 1.5, ARAM 1.2. Rift/Swiftplay split-farm scoring can raise the weight to 2.5. | Mayhem uses gold/min versus 820 (7) and turret takedowns versus the runner-up (3). ARAM uses gold/min versus `720 × 1.4` (2), turret takedowns (1) and the player's share of the five-player team's combined turret damage versus 0.45 when all five report damage and the total is positive (1). Rift/Swiftplay use gold/min versus 540 or `780 × 1.4`, turret takedowns, CS/min versus 8 for non-Utility, and damage to objectives versus the runner-up (1 each).                                                                                                                                    |
| **Consistency & Tempo**  | 1 in Mayhem, Rift and ARAM, 1.25 in Swiftplay                                                                | Rounds the checkpoint score when available. The end-of-game estimate averages the available clamped ratios for death rate, time dead and kill participation. With no usable ratios it returns 50.                                                                                                                                                                                                                                                                                                                                                                                                      |

Most lobby references in this table use the second-highest finite value, the highest when only one survives, or an inactive metric when the reference is nonpositive. Pillar rates use at least one minute as the denominator. The split-farm scoring weight applies outside Utility and Jungle when CS/min is at least 7, kill participation is below 0.55 and there are at least 3 turret takedowns, at least 4,000 turret damage, or at least one quarter of reported team turret damage with every ally reporting and the player dealing positive turret damage. [Mode benchmarks and pillar weights](../src/shared/rift-rating.ts) · [lane lead](../src/shared/opScore.ts)

### Match roles

Mayhem, Rift, Swiftplay and ARAM give each player one of four roles from the match itself. A player's share is their value multiplied by five and divided by the team total, so 1.0 is an equal fifth. The first matching rule wins:

1. **Support** for a saved Utility position in Rift/Swiftplay.
2. **Support** for at least 300 ally healing and shielding per minute, a protection share of at least 1.5 and a damage share below 1.15.
3. **Bruiser** when both the damage share and the front-line share (damage taken plus self-mitigation) reach 1.15.
4. **Tank** when only the front-line share reaches 1.15.
5. **Damage** when only the damage share reaches 1.15.
6. **Support** for a crowd-control share of at least 1.5.
7. Otherwise the champion's Data Dragon class: Tank → Tank, Fighter → Bruiser, Support → Support, everything else → Damage.

An incomplete team skips rules 2–6. The tooltip shows the role alone, or the position and role on Rift/Swiftplay when a position is saved, for example **Top | Tank**. Items, augments and champion subclasses do not change these four roles. [Role rules and thresholds](../src/shared/rift-rating.ts)

Arena still builds its profile from champion subclass, items and augments. [Champion traits](../src/shared/champion-traits.ts)

## Lobby completeness and ranking

- **Two-sided lobbies** require ten distinct participant IDs, five on team 100 and five on team 200. An incomplete lobby can produce numeric ratings using its available participants. Production withholds lobby rank and MVP/ACE.
- **Arena lobbies** require four duos, eight duos or six trios. Participant IDs must be unique. Each valid subteam must have the expected number of members with consistent placement, and the subteams must cover each place exactly once. A lobby that fails validation receives individual scores without placement credit, lobby rank or MVP/ACE.
- **Ordering** places active players first. Within each group, players sort by descending raw score and then by ascending participant ID, so a displayed tie can conceal different raw scores. AFK participants can still have a lobby rank. The transitional view also has per-component ranks for complete lobbies when every player has that component in the same unit. Equal values share a component rank. The highest eligible player on each side receives MVP for a win or ACE for a loss. In Arena the top half of subteams count as winners. The highest eligible player across that half gets MVP and the highest eligible player across the lower half gets ACE. The badge recipient's overall rank depends on the raw totals across both groups.
- **AFK and short games.** The two-sided pillar modes inherit the AFK check at 360 seconds or longer when champion damage/min is below 40 and gold/min is below 120 in ARAM-family modes or 110 in Rift-family modes. The display is capped at 10. The short-game flag uses durations below 600 seconds in ARAM-family modes and below 900 seconds in Rift-family modes. Arena looks for a complete lobby, at least 300 seconds, a recorded zero for time dead, zero takedowns, deaths, champion damage, damage taken, healing, protection and control, and a subteam member who dealt champion damage. Arena marks incomplete lobbies as low-sample. Generic queues only run the Rift-family AFK check on a complete two-sided lobby. AFK players are ineligible for badges.

[Completion, ranking and non-Arena flags](../src/shared/opScore.ts) · [Arena AFK and display cap](../src/shared/rift-rating.ts)

There are no match tags. Pillar breakdowns keep an empty `tags` array in the stored format.

## Remakes, storage and recalculation

Ingest flags any game shorter than 300 seconds as a remake. From 300 through 599 seconds, a participant's early-surrender flag is also required. `backfillScores` uses the stored remake flag and an empty result map for remakes, so the rating fields it updates become null. The detail header and scoreboard suppress scores for remakes. [Remake detection and rating writer](../src/main/db/scoring.ts) · [ingest](../src/main/db/ingest.ts) · [match detail](../src/renderer/pages/MatchDetailPage.tsx) · [scoreboard](../src/renderer/components/MatchScoreboard.tsx)

| Saved row            | Fields updated by `backfillScores`                                                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `match_participants` | `score` and `score_breakdown_json` for each participant. The JSON includes raw score, rank and badge when available.                                                                                      |
| `player_stats`       | `score`, `score_raw`, `score_badge` and the full `score_breakdown_json` for the match's owner. When needed, the owner lookup falls back from the saved account identifier to matching champion and K/D/A. |
| `tracked_game_stats` | The same four fields for every tracked account already stored for the match, using a participant with the matching account identifier.                                                                    |

The same transaction also applies the placement-derived win flag for complete Arena lobbies. Migration `migrateToV37` adds the JSON columns and scales legacy numeric values when it adds a column. The backfill later calculates values under the current formula. [Database writer](../src/main/db/scoring.ts) · [schema and v37 migration](../src/main/db/schema.ts)

- **New evidence.** `refreshParticipantTelemetry` rescores after participant telemetry updates or changes to score-relevant counters. `insertTimeline` rescores when the queue uses `ratingMode` or either the prior or new timeline contains a qualifying shutdown. This lets a replacement timeline also remove an obsolete penalty. `saveLiveGameData` rescores modes recognized by `ratingMode` when the recording is saved. Arena uses a separate formula branch and is outside that helper's Live-save trigger. [Telemetry refresh](../src/main/db/ingest.ts) · [timeline writes](../src/main/db/timeline.ts) · [Live writes](../src/main/db/live-stats.ts)
- **End-of-game supplement.** The stored client end-of-game block can fill null ally healing and shielding values through `applyEogTelemetry`. When the block is already stored, the participant writer applies it before the initial scoring pass. If it arrives after the match is saved, `savePostGameData` updates the counters without requesting a rescore, so a saved rating can lag behind those counters until the next calculation. The block supplies supplemental stats for matched players and the saved participant roster still determines lobby completeness. [End-of-game field map](../src/shared/eog.ts) · [telemetry merge](../src/main/db/eog.ts) · [participant writes](../src/main/db/payloads.ts) · [post-game save](../src/main/db/live-stats.ts)
- **Startup.** Once champion data is available, `checkScoreBackfill` compares the saved `score_formula_version` with `12.<tuning hash>.5@<champion data version>`. Here 5 is the input-mapping revision. A different key triggers `recalculateAllScores`. With the same key, `repairDerivedScores` scans non-remakes with participant rows for null scores, null raw scores on account rows, or JSON that fails `readRating`. It rescans the rewritten games to count repaired rows. This checks stored fields and breakdown structure. A rating that still passes those checks can retain stale values after an input-only change. A separate missing-participant-score pass can fill remaining null scores. [Startup sequence](../src/main/index.ts) · [version key and repair](../src/main/db/scoring.ts) · [configuration hash](../src/shared/opScore.ts)
- **Backup import.** Streamed backup imports rebuild and merge the saved data, then reconcile account ownership and recalculate scores after restoring the available telemetry, Live and timeline rows. The final recalculation also runs for already-written batches when an import fails after a valid header. On successful completion the importer runs the derived-score repair pass. The legacy JSON path runs that repair after its own import and ownership steps. [Import and recalculation order](../src/main/db/transfer.ts)
- **Manual recalculation.** **Recalculate scores** in **Database Manager → Repair Center** goes through `runRepairTool` and `repair:tool`, which asks about a backup before starting the job. `recalculateAllScores` processes up to 64 games per batch, yields and reports progress, checks that the database connection has stayed open and current, then saves the formula key when the pass finishes. Each batch writes in its own transaction. If a batch fails, it rolls back and the key is left unstamped by that pass. Earlier successful batches can have committed. A repair plan can also call `backfillScores` with selected game IDs. [Repair Center](../src/renderer/pages/database-manager/RepairCenter.tsx) · [repair tool definition](../src/shared/repairs.ts) · [API contract](../src/shared/api.ts) · [preload bridge](../src/preload/index.ts) · [IPC handler](../src/main/ipc-handlers.ts) · [repair job](../src/main/repair-job.ts) · [recalculation](../src/main/db/scoring.ts)

## Display in the application

**Match History** cards use the saved account rating. Opening a card sends the selected account in route state to `/match/:gameId`. `MatchDetailPage` calls `window.api.getMatchDetail(gameId, account)`. Preload invokes `db:match-detail`, whose handler calls the SQLite `getMatchDetail` query. That query uses a requested alternate tracked row when available and otherwise uses `player_stats`. [Match card](../src/renderer/components/MatchCard.tsx) · [route](../src/renderer/App.tsx) · [API contract](../src/shared/api.ts) · [preload](../src/preload/index.ts) · [handler](../src/main/ipc-handlers.ts) · [query](../src/main/db/matches.ts)

The **Rift Rating** tile in the match header uses the account breakdown. **Scoreboard** uses the saved participant breakdowns. `readRating` validates the formula version, variant, numeric score, flags and optional rank, plus the fields required by the variant. A pillar tooltip shows the role, score and rank, then the split into points from play, bonuses and Impact, and for each pillar the points earned out of the points its weight could give (bar length is that weight) with one line saying what it measures, or its note when estimated or unavailable. In Arena it omits the bonus split and labels the Objectives & Economy slot **Placement**. A pillar with no score and no note is left out. A transitional tooltip shows weighted components, available benchmarks and any weight transfers or Impact entries. If parsing fails or there is no breakdown, the views can use the stored numeric score with **Rating breakdown unavailable.** The scoreboard's legacy badge lookup from account rows applies when the participant's breakdown column is null. [Match detail](../src/renderer/pages/MatchDetailPage.tsx) · [scoreboard](../src/renderer/components/MatchScoreboard.tsx) · [participant read](../src/main/db/matches.ts) · [tooltip](../src/renderer/components/ScoreBreakdownTooltip.tsx) · [breakdown validator](../src/shared/opScore.ts)

**Transitional participant readback.** `ratingJson` stores every breakdown as computed.

## Worked example — fictional Mayhem lobby

The fixture starts at `ScoreInput[]`, the boundary between the SQLite mapper and `computeMatchScores`. Ten distinct participants play for 1,200 seconds on queue `2400`. Team 100 wins and its first participant is the tracked player. Everyone has the Marksman class in the supplied map. The code below lists all ten champion IDs and the full inputs. The fixture has no recorded timeline or Live samples and no solo kills, outnumbered kills or ally saves.

| Field                      | Participant 1 | Each of the other nine participants |
| -------------------------- | ------------: | ----------------------------------: |
| Kills / deaths / assists   |    8 / 5 / 13 |                           6 / 7 / 7 |
| Champion damage            |        26,000 |                              20,000 |
| Gold earned                |        12,000 |                              11,000 |
| Seconds dead               |           300 |                                 300 |
| Turret takedowns           |             1 |                                   2 |
| Double kills / first blood |       1 / yes |                              0 / no |

Let `M(x) = min(1, clamp(x, 0, 1) / 0.82)^10` for a metric's value/target ratio. Participant 1 has the Damage role.

| Pillar               | Intermediate values                                                                                                                                                                                                                                   | Pillar score before rounding → stored pillar score | Overall weight |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------: | -------------: |
| Combat               | Damage/min `26,000 / 20 = 1,300` versus `20,000 / 20 = 1,000`. Team kills `8 + 4 × 6 = 32`. Kill participation `21 / 32 = 0.65625`. Scoring KDA `(8 + 0.7 × 13) / (1 + 5 × 5/20) = 7.6`. Apply `M` against 1,000, 0.90 and 8 with weights 2, 1 and 1. |                                     82.728043 → 83 |              3 |
| Survival & Frontline | Uptime `1 − 300/1200 = 0.75`. Apply `M(0.75)`.                                                                                                                                                                                                        |                                     40.970768 → 41 |              1 |
| Support & Control    | No eligible metrics for this profile.                                                                                                                                                                                                                 |                                               null |              0 |
| Objectives & Economy | Gold/min `12,000 / 20 = 600` versus 820, and 1 turret takedown versus the runner-up's 2. Apply `M` with weights 7 and 3.                                                                                                                              |                                     22.617558 → 23 |            0.5 |
| Consistency & Tempo  | End-of-game estimate averages `1 − 5/20 = 0.75`, `1 − 300/1200 = 0.75` and `21/32 = 0.65625`.                                                                                                                                                         |                                        71.875 → 72 |              1 |

The weighted average is `(3 × 83 + 41 + 0.5 × 23 + 72) / 5.5 = 373.5 / 5.5 = 67.909090…`. Bonuses total `4 + 1.125 + 0.5 + 0.8 = 6.425`, including the Mayhem damage carry bonus of `4 × (26,000/20,000 − 1.2) / 0.5 = 0.8`. Team damage is `26,000 + 4 × 20,000 = 106,000` and team gold is `12,000 + 4 × 11,000 = 56,000`. ROI is `(26,000/106,000) / (12,000/56,000) ≈ 1.144654088`, yielding `2.5 × (ROI − 1) / 0.35 = 1.033243486…` Impact. There is no momentum or shutdown penalty in the fixture.

The manual raw rating is `0.90 × 67.909090… + 6.425 + 1.033243486… = 68.5764253042555`. The production function returns the same raw value and **69** after rounding. The four teammates each have a raw score of about `48.000629`, while all five opponents each have about `44.427273`. Participant 1 is **Rank 1/10 · MVP** with no match tags. The **Match History** card and the **Rift Rating** tile in **Match Details → Overview** both show **69** and **MVP**. Open the score breakdown on either screen to see **Rank 1/10**. The player's row in the **Scoreboard** on that same Overview tab shows the same score and badge, and its breakdown also shows the same rank. All three breakdowns show **Bonuses +6.4 · Impact 1.0**, the estimated consistency note and an inactive Support & Control row. [Formula and rounding](../src/shared/rift-rating.ts) · [ranking](../src/shared/opScore.ts) · [tooltip](../src/renderer/components/ScoreBreakdownTooltip.tsx)

### Reproduce the comparison

Run the following PowerShell block from the repository root at the documented revision with Node.js 24. It calls the production function, checks JSON readback and compares an independent calculation with the result. It runs in memory.

```powershell
@'
import assert from "node:assert/strict";
import { computeMatchScores, readRating } from "./src/shared/opScore.ts";

const champions = [51, 15, 18, 22, 29, 67, 96, 119, 145, 166];
const classes = Object.fromEntries(champions.map((id) => [id, "Marksman"]));
const players = champions.map((championId, i) => ({
  participantId: i + 1,
  teamId: i < 5 ? 100 : 200,
  win: i < 5,
  championId,
  queueId: 2400,
  gameDuration: 1200,
  kills: i === 0 ? 8 : 6,
  deaths: i === 0 ? 5 : 7,
  assists: i === 0 ? 13 : 7,
  totalDamageDealtToChampions: i === 0 ? 26000 : 20000,
  totalDamageTaken: 18000,
  damageSelfMitigated: 0,
  goldEarned: i === 0 ? 12000 : 11000,
  goldSpent: 9000,
  totalHeal: 0,
  doubleKills: i === 0 ? 1 : 0,
  tripleKills: 0,
  quadraKills: 0,
  pentaKills: 0,
  firstBlood: i === 0,
  secondsDead: 300,
  turretTakedowns: i === 0 ? 1 : 2,
  items: [],
  runes: [],
  augments: [],
}));

const scores = computeMatchScores(players, classes);
const { score, raw, badge, breakdown } = scores.get(1);
const result = readRating(JSON.stringify(breakdown));

assert.equal(result?.version, 12);
assert.equal(result.variant, "pillars");
assert.equal(result.roleLabel, "Damage");
assert.deepEqual([score, badge, result.lobbyRank], [69, "MVP", { place: 1, size: 10 }]);
assert.ok(Math.abs(raw - 68.5764253042555) < 1e-9);
assert.deepEqual(
  result.pillars.map(({ id, score, weight }) => [id, score, weight]),
  [
    ["combat", 83, 3],
    ["survival", 41, 1],
    ["support", null, 0],
    ["objectives", 23, 0.5],
    ["consistency", 72, 1],
  ],
);
assert.equal(result.flags.consistencyFallback, true);
assert.equal(result.flags.afk, false);
assert.deepEqual(result.tags, []);
const clamp = (x) => Math.min(1, Math.max(0, x));
const metric = (ratio) => Math.min(1, clamp(ratio) / 0.82) ** 10;
const combat = 100 * (2 * metric(1300 / 1000) + metric((21 / 32) / 0.9) + metric(((8 + 0.7 * 13) / 2.25) / 8)) / 4;
const survival = 100 * metric(0.75);
const objectives = 100 * (7 * metric(600 / 820) + 3 * metric(1 / 2)) / 10;
const consistency = 100 * (0.75 + 0.75 + 21 / 32) / 3;
const average = (3 * Math.round(combat) + Math.round(survival) + 0.5 * Math.round(objectives) + Math.round(consistency)) / 5.5;
const bonuses = 4 + 1.125 + 0.5 + 4 * clamp((26000 / 20000 - 1.2) / 0.5);
const roi = (26000 / 106000) / (12000 / 56000);
const impact = 2.5 * clamp((roi - 1) / 0.35);
const expectedRaw = 0.90 * average + bonuses + impact;
assert.ok(Math.abs(raw - expectedRaw) < 1e-9);
assert.ok(Math.abs(result.bonusesTotal - bonuses) < 1e-9);
assert.ok(Math.abs(result.impactTotal - impact) < 1e-9);
assert.deepEqual([combat, survival, objectives, consistency].map(Math.round),
  result.pillars.filter((p) => p.score != null).map((p) => p.score));
console.log({ score, raw, badge, rank: result.lobbyRank });
'@ | node --no-warnings --input-type=module
```

Expected output fields are `score: 69`, `raw: 68.5764253042555`, `badge: 'MVP'` and `rank: { place: 1, size: 10 }`.

## Existing checks and verification limits

| Existing check                                                                         | Relevant assertions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`scripts/check-scores.mjs`](../scripts/check-scores.mjs), via `npm run check:scores`  | The two-sided pillar queue matrix checks five pillars, integer scores in 0–100, and bonus/Impact limits. Queue `3270` remains transitional. Additional cases check raw-score tie ordering, badge and rank suppression in incomplete production lobbies, valid and malformed JSON, estimated consistency endpoints of 0 and 100, measured tempo, match roles and absent measurements or recorded zeros. ARAM tests ignore augments and exercise turret-damage credit. Swiftplay tests cover its pillar settings. A role table and the split-farm scoring weight are also checked.                                                                                                                                                                                                                                             |
| [Arena and component cases in `scripts/check-scores.mjs`](../scripts/check-scores.mjs) | Arena cases check all supported shapes, top-half victory, a 20-point first-to-last placement difference for identical performance, MVP/ACE, invalid lobby behavior, AFK limits, missing measurements, duo/trio tuning and build evidence. Transitional assertions cover component weight totals and transfers, class/role selection, runner-up references, role and measurement fallbacks, and bonus/Impact details. The calibration CLI smoke test asserts holdout output with one synthetic ARAM lobby and an ineligible candidate.                                                                                                                                                                                                                                                                                        |
| [`scripts/check-repair-plan.mjs`](../scripts/check-repair-plan.mjs)                    | Includes the score issue in quick checks and asserts that a mixed plan puts recalculation after local rebuild and download. Other assertions cover plan scope and scan output. The check exercises planning logic.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [`scripts/check-live-game.mjs`](../scripts/check-live-game.mjs)                        | Checks Live sample normalization, session handling with partial data, and a mocked main-process recorder. The recorder case asserts that a successful save reporting a rescore invokes the saved-games refresh callback.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| [`scripts/check-transfer.mjs`](../scripts/check-transfer.mjs)                          | The [synthetic SQLite cases](../scripts/transfer-test/run.ts) cover migration from older schemas without score-breakdown columns, lobby-wide rescoring when a late summary arrives (including both tracked accounts), repair of malformed breakdowns, and remake cleanup across all three rating tables. An end-of-game supplement leaves a nine-player roster incomplete with no rank or badge. The Mayhem timeline fixture counts the 450-gold shutdown at 15:00, excludes the earlier shutdown and ignores ordinary kill bounty, then compares computed ratings with saved lobby scores. A stored Live fixture distinguishes an absent all-zero slot from one reporting a champion level. An injected write failure during a formula backfill rolls back the affected batch and leaves the previous formula key in place. |

The score, repair-plan and Live Game checks passed against the documented commit. The worked lobby matched the production calculation and passed JSON readback in memory. Additional in-memory assertions verified the position labels, the missing Utility vision fallback and the Arena AFK raw cap. A nine-player variant also returned no rank, badge or tags. Direct checks of the remake helper covered the 299/300- and 599/600-second boundaries. A separate Electron test saved the same fictional lobby through `insertGameFull` in an isolated SQLite database. After closing and reopening the database, the owner, tracked-account and participant rows still had the expected raw score, displayed score, rank and badge. The built renderer read them through the production preload and IPC handlers. Match History, the Match Details tile and the Scoreboard agreed. The transfer suite was inspected in source. The test did not cover normal startup repair timing, real Mayhem payload coverage or representative match calibration. [Test commands](../package.json)

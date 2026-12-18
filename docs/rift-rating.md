# Rift Rating

## Active formula (version 18)

Every queue is scored by `computeMatchScoreBreakdowns` in `src/shared/opScore.ts`. It grades the player's own game: winning or losing adds nothing.

**Style.** `playStyle` (`src/shared/play-style.ts`) gives the player a class and one or two build subclasses.

- Class: the champion's wiki class from `src/shared/champion-roles.ts` (Data Dragon tags for a champion the table lacks). A Specialist takes the class of its build.
- Build subclass: read from the finished items (`src/shared/item-roles.ts`). It needs two recognized items; one kind with most of them gives one subclass, otherwise the two largest kinds give two. With fewer items the match statistics decide: allies healed or shielded at a team share of 1.5 and 300 a minute without high damage gives Healer, a frontline (damage taken plus mitigated at a share of 1.15 with two tank items, or 1.5) gives Tank, else Standard. In teams of two only the champion classes are used.
- AD or AP is shown, never scored.

**Weight row.** The subclass picks one of eight rows (a Support with a mage build is graded as Healer; Standard follows the class). The weights below are scaled so the active parts add up to 96.

| Row        | Takedowns | KP  | Damage | Taken | Heal | CC  | Gold |
| ---------- | --------- | --- | ------ | ----- | ---- | --- | ---- |
| Marksman   | 1.7       | 1.7 | 3.6    | 0.6   | 0.8  | 0.5 | 0.7  |
| Mage       | 1.6       | 1.6 | 3.6    | 0.6   | 0.8  | 0.8 | 0.6  |
| Assassin   | 1.8       | 1.6 | 3.6    | 0.6   | 0.8  | 0.4 | 0.8  |
| Fighter    | 1.5       | 1.5 | 2.8    | 1.4   | 1.0  | 0.6 | 0.8  |
| Bruiser    | 1.2       | 1.2 | 2.6    | 2.0   | 1.4  | 0.6 | 0.6  |
| Battlemage | 1.4       | 1.4 | 3.0    | 1.4   | 1.0  | 0.8 | 0.6  |
| Tank       | 1.2       | 1.6 | 1.0    | 2.6   | 1.4  | 1.6 | 0.2  |
| Healer     | 1.4       | 2.0 | 1.0    | 1.0   | 2.6  | 1.2 | 0.4  |

Summoner's Rift adds objectives, vision and CS (CS is left out for Supports). A player with two subclasses gets the average of both plans.

**Parts.** Each earns `weight × min(1, value / threshold) ^ 1.3`. Value is a multiple of the team average, except kill participation (share of team kills) and crowd control (seconds a minute). A part with no data drops out and the others share its weight.

- Class threshold: damage 1.6 ×, gold 1.6 ×, takedowns (kills plus half the assists) 1.6 ×, damage taken plus mitigated 1.7 ×, healing and shields 3 ×, kill participation 90%, crowd control 2.1 s a minute (half on Rift). Bruiser and Battlemage need 1.3 × more damage and damage taken.
- Champion threshold: `src/shared/score-thresholds-data.ts` holds the 95th percentile (90th for healing in the Healer row) of what each champion reaches with each build subclass, for ARAM and Mayhem together and for Rift. It needs 20 games. The threshold moves from the class value to the champion's own between 20 and 50 games.
- Row multiple (`ROW_THRESHOLD`): every threshold of a row is multiplied by it, which evens out the share of 90+ scores between rows: Marksman 1.1, Assassin 1.08, Fighter 1.05, Tank 0.95, Healer 0.9, the rest 1.
- A champion that usually takes or heals little gives the weight of that part to the row's main part (damage; taken for Tank; healing for Healer), which never shrinks. Crowd control below 1 s a minute is left out the same way.
- A Tank on Rift counts the better of damage taken and damage to objectives.

**Deductions.** Deaths above the larger of the team's and the lobby's average cost 2.5 points each, at most 15 (Tank 10), reduced to nothing as the damage and takedown shares (Tank: damage taken per death) rise from the team level to 1.5 ×. Arena has none. Parts below 35% of their threshold (takedowns, KP, damage, taken, heal, crowd control) cost up to a quarter of their weight, at most 10 points together.

**Bonuses.** Multikills, at most 15 points: Mayhem 0.4 / 1.2 / 2.5 / 4 for double to penta, ARAM 0.7 / 1.5 / 3 / 5, Rift 1.2 / 2 / 4 / 7 (the counters are nested, each counts its own extra). Snowballs hit in ARAM and Mayhem, 0.5 each up to 3. Up to 6.24 for leading the second-highest damage by 20–70%.

**Scale.** The raw total has no bounds and orders the lobby. The shown score is whole points from 0 to 100, the fraction rounding up from .75. An idle player is capped at 10. Custom games and lobbies without a single kill get no score.

With a complete lobby each part shows its place among all players, also against players whose row gives that part no weight or whose team recorded nothing. The breakdown also shows the share of stored scores of the same champion in the same queue that are lower. It draws on every player in the visible accounts' own games, so games of hidden accounts and search imports are left out.

**Threshold table.** `scripts/build-score-thresholds.mjs` builds it from a database and writes `score-thresholds-data.ts`; run it again after the item or champion lists change (a test fails when the stored list hash is stale). **Database Manager → Repair Center → Rebuild score thresholds** builds the same table from the games in the database (an entry the built-in table rests on more games for is kept), keeps it in the `score_thresholds` setting (a full export carries it) and rescores every game. The scores use that table while its list hash matches the current lists; otherwise the built-in one stands.

## Lobby completeness and ranking

- A two-sided lobby needs ten distinct participants, five on each team. An Arena lobby needs four duos, six trios or eight duos, with consistent and unique placements. Other lobbies still get scores, but no lobby rank and no MVP or ACE.
- Active players order by the unrounded total, then by participant ID. Idle players (from 360 seconds, under 40 champion damage and 110 gold a minute) come last, are capped at 10 and get no badge.
- MVP goes to the best player of the winning side and ACE to the best of the losing side. In Arena the top half of subteams counts as winners.

## Storage and recalculation

- `backfillScores` writes `score` and `score_breakdown_json` to `match_participants`, `player_stats` and `tracked_game_stats`. Remakes get null.
- At startup `checkScoreBackfill` compares the saved key (formula version, hash of the tuning numbers and the threshold table, input revision, champion data version) and rescores everything when it differs. Otherwise `repairDerivedScores` fills missing scores and replaces breakdowns that `readRating` rejects.
- Ingest and a telemetry refresh rescore the match. A backup import recalculates at the end. **Database Manager → Repair Center → Recalculate scores** does it by hand.
- Timeline and Live Game data do not affect the score.

[Formula](../src/shared/opScore.ts) · [style](../src/shared/play-style.ts) · [thresholds](../src/shared/score-thresholds.ts) · [inputs and storage](../src/main/db/scoring.ts) · [score window](../src/renderer/components/ScoreBreakdownTooltip.tsx) · [checks](../scripts/check-scores.mjs)

## Display in the application

Match History, the Scoreboard and the **Rift Rating** tile in Match Details open the same window. It lists the match's players, the lobby place, the comparison with stored scores of the same champion and queue, and each part's value, place and points as a bar, the largest first. Red rows follow for deaths and low stats, then the bonuses. Hovering a part shows its full-credit value and where it comes from (the champion's own threshold with its game count, or the class threshold). Under the table, **What each category is worth** shows the weights and class full-credit values of any class or subclass (`weightCard` and `CARD_STYLES` in `opScore.ts`, read from the formula's own tables). When `readRating` rejects a stored breakdown, the views still show the stored number and the window says the breakdown is unavailable.

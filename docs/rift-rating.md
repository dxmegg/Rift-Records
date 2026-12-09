# Rift Rating

Rift Rating is the per-match player score displayed on a 0–100 scale. This reference describes formula version 11 at commit `6e8482142c9358aadb17aa22e678cee203d49aee`. Rating starts with the saved participants in one match. It produces an integer score for display, an unrounded total for ordering and, when the lobby is complete, a lobby rank and eligible badges. The [program map](program-map.md) lists the entry points across the application.

## From match data to scoring inputs

1. After a game, `captureEogGame` fetches the match details from the League client and calls `insertGameFull` with source `lcu`. LCU history imports and the Riot sync path also reach `insertGameFull`. Riot Match-V5 first passes through `normalizeMatchPayload`, which brings `info.participants` and match metadata into the ingest shape. [Post-game capture](../src/main/lcu/capture.ts) · [LCU history](../src/main/lcu/backfill.ts) · [download routing](../src/main/data-download.ts) · [Riot normalization](../src/main/riot-api.ts)
2. `participantRowsFromRaw` reads `participant.stats` when present and otherwise reads the participant itself. Full ingest writes match metadata, participant rows, build data and the account rows, then calls `backfillScores([gameId])` in the same transaction. An already saved match can take the `insertTrackedStatsOnly` path, which calculates the newly tracked account's result from the saved lobby. [Payload parser](../src/main/db/payload-parse.ts) · [ingest](../src/main/db/ingest.ts) · [participant writes](../src/main/db/payloads.ts)
3. `backfillScores` groups participants by game. `SCORE_ROW_COLUMNS` and `SCORE_EXTRA_COLUMNS` read the saved facts and derived evidence, and `scoreInputsFromRows` assembles `ScoreInput[]`. `computeMatchScores` receives the lobby and the Data Dragon champion class map from `getChampionClasses`. [Scoring queries and mapper](../src/main/db/scoring.ts) · [champion data](../src/main/dragon.ts) · [score entry point](../src/shared/opScore.ts)

| Input group | Saved source and interpretation |
| --- | --- |
| Match and roster | `games.queue_id` and `games.game_duration` select the mode and duration in seconds. `match_participants` supplies participant ID, team, champion and win, plus Rift position or Arena subteam ID and placement. |
| Combat and economy | The participant row supplies kills, deaths, assists, multikill counters, first blood, champion damage, damage taken, self-mitigation, total healing, gold earned and gold spent. `total_damage_dealt` prefers `totalDamageDealtToChampions` and falls back to `totalDamageDealt` when needed. |
| Build and utility | Item slots, runes and most utility counters come from the participant row. Augments come from `match_participant_augments` in slot order. Ally protection combines healing and shielding of teammates. Control uses `time_cc_others`. Rift also uses CS, vision, turret damage and damage to objectives. |
| Optional counters | `match_participant_challenges` exposes saved challenge values such as `totalTimeSpentDead`, `turretTakedowns`, `soloKills`, `outnumberedKills` and `saveAllyFromDeath`. It is a view over the challenge name and value tables. `challengeRowsFromRaw` reads finite numeric counters and copies selected top-level summary fields when the participant has a `challenges` object. A participant rewrite with no counters preserves the saved challenge rows. |
| Time series and events | `match_timeline_frames` and `live_game_data` supply tempo evidence where enabled. `match_timeline_events` supplies shutdown counts and Rift/Swiftplay tag or momentum evidence. Sources can arrive after the initial rating. |

[Participant parser](../src/main/db/payload-parse.ts) · [challenge storage](../src/main/db/schema.ts) · [input mapping](../src/main/db/scoring.ts) · [tempo and tag evidence](../src/main/db/rating-tempo.ts)

The first calculation can use the match details alone. After capture, the app requests fuller data in the background. The account history service (SGP) applies the summary counters after parsing a detail response with timeline frames, then stores that timeline. If the SGP request fails and no timeline is already saved, the automatic fallback tries the League client's timeline for Mayhem and the Riot timeline for eligible other queues. The match can retain a rating based on its existing inputs if enrichment fails. [Capture and enrichment trigger](../src/main/lcu/capture.ts) · [summary, detail and fallback paths](../src/main/lcu/historyService.ts)

## Formula selection

| Queues | Production variant | Pillar curve exponent | Reference scale | Base points |
| --- | --- | ---: | ---: | ---: |
| ARAM Mayhem `2400` and Mayhem Classic `2450` | Mayhem pillars | 8 | 0.78 | 90 |
| Summoner's Rift `400`, `420` and `440` | Rift pillars | 2 | 0.90 | 90 |
| ARAM `450` | ARAM pillars | 1.6 | 1 | 95 |
| Swiftplay `480` | Rift-style pillars with Swiftplay tuning | 1.15 | 1 | 92 |
| Arena `1700`, `1740` and `1750` | Arena pillars | 1.15 for duos or unknown shape, 0.85 for trios | 1 | 100 including placement when known |
| Other queues | `transitional` component breakdown | Per score system | Per component | Per score system |

`computeMatchScoreBreakdowns` selects the variant using the first participant's queue. In the non-Arena pillar modes, it creates an intermediate component breakdown to carry the AFK and short-game flags and the optional Rift lane-lead ratio. It then replaces the public result with pillars and clears the component accounting. An explicit tuning argument, including `false`, is a test/calibration path that returns the transitional result directly. [Queue IDs](../src/shared/queues.ts) · [dispatch and component systems](../src/shared/opScore.ts) · [pillar tuning](../src/shared/rift-rating.ts)

The transitional path uses class-weighted ARAM components for `65` and `100`, and Rift contribution components for `430`, `490` and `700`. Contribution components use `weight × clamp(value / reference, 0, 1)^1.05` with runner-up references where configured. The component budget normalizes to 90 points, with unused weights transferred to eligible measurements. The Rift calculation trusts positions when each represented team has exactly one of each of the five roles. It then uses Utility, Jungle or lane weights, with the lane blend also used when positions are unreliable. The transitional effective class can change with build and performance evidence. Raw totals are multiplied by ten. Display converts the prior 1–10 tenth-point score to an integer, so these queues have a minimum displayed score of 10.

Other queues, including custom Mayhem `3270`, take the generic formula directly on the 0–100 scale. It scales class weights to 90 points, grades conventional KDA against 8 and kill participation against 0.90, and uses lobby maxima (at least 1) for champion damage, damage taken, healing and gold. Components use a 1.3 power curve. Generic bonuses are 4 for a win, 0.75/1.5/2.25/3 for the highest recorded double/triple/quadra/penta, and up to 3 for the lobby damage leader if the runner-up has positive damage. The carry bonus grows linearly from zero at 1.2 times the runner-up's damage to 3 points at 1.7 times. Generic kill participation is treated as zero when the team has no kills. Generic scores use components and bonuses as the full raw total. [Component weights and formulas](../src/shared/opScore.ts)

### Transitional ARAM and Rift bonuses and Impact

The contribution formula adds up to 10 points in bonuses on the displayed scale. A win reserves 4. The remaining budget is awarded in order to solo kills (0.5 each, capped at 1.5), outnumbered kills (0.8 each, capped at 1.6), ally saves (0.6 each, capped at 1.8), first blood (0.5), a Rift objective steal (1) and the highest recorded multikill tier (1.125 for a double through 4.5 for a penta). Earlier awards can reduce the points left for later ones.

Impact is capped at ±4.5 points on this scale. For a five-player team with positive damage and gold totals, Gold ROI applies after at least 600 seconds to Marksman, Mage, Assassin and Fighter profiles. Divide the player's share of team champion damage by the greater of 0.12 and their share of team gold. ROI of at least 1.35 adds 2.5 points, and ROI of at most 0.70 subtracts 2. Time dead above 0.18 of match duration incurs a linear penalty reaching −3.5 at 0.32. Each qualifying late shutdown conceded subtracts 1 point, using the same event threshold as the pillar modes. [Contribution bonus order, scale and Impact](../src/shared/opScore.ts)

## Mayhem, Rift, ARAM and Swiftplay pillars

For each active metric, divide the value by its target, clamp that ratio to `[0, 1]`, divide by the mode's reference scale, cap at 1 and raise it to the mode's curve exponent. Each pillar rounds 100 times the weighted mean of its active metrics. The overall pillar average uses those rounded scores and the pillar weights below. A pillar with no active metric has `score: null` and `weight: 0`. The raw rating is `(base / 100) × weighted pillar average + bonuses + Impact`. The displayed score rounds after clamping to `[0, 100]`, or `[0, 10]` when flagged AFK. [Metric and pillar calculation](../src/shared/rift-rating.ts)

The build profile is resolved before the pillars are weighted. See [How mode, champion, build and position interact](#how-mode-champion-build-and-position-interact) for the selection order and worked profile examples.

| Pillar | Weight in the overall average | Metrics and weights within the pillar |
| --- | --- | --- |
| **Combat** | Mayhem and Rift 3, ARAM 4, Swiftplay 3.5 | Champion damage per minute versus the lobby runner-up (2), kill participation versus 0.90, or 0.75 in Swiftplay (1), and scoring KDA versus 8 (1). Kill participation is `(kills + assists) / team kills`. Scoring KDA is `(kills + 0.7 × assists) / max(1, 1 + 10 × deaths per minute)`. Rift/Swiftplay can add lane lead (0.65) based on final gold/min or CS/min against the opposing laner. It uses the higher of the gold lead divided by 15% and the CS/min lead divided by 1.8, clamped to 0–1, when the intermediate calculation has a valid matchup. Utility and Jungle have no lane-lead component. |
| **Survival & Frontline** | Frontline 2, or 1.75 in ARAM. Other profiles 1. | Frontline damage taken per minute is multiplied by `clamp(kill participation / 0.65, 0, 1)` and compared with the lobby runner-up for unadjusted damage taken per minute (2). Also grades self-mitigation (1) and, for eligible sustain profiles, self-healing plus mitigation (1), both against lobby references. Other profiles use `1 − (seconds dead / duration) / dead-share cap` (1). The cap is 1 in Mayhem/Rift, 0.45 in ARAM and 0.33 in Swiftplay. |
| **Support & Control** | Enchanter or Rift/Swiftplay Utility 2.5. Other eligible profiles 1. | Ally protection for an Enchanter or Catcher (2) and eligible crowd control (1) use lobby runner-up references, multiplied by 1.15 in ARAM. Light-control and DPS subclasses skip the control metric. DPS skips this whole pillar unless assigned Utility on Rift/Swiftplay. Rift/Swiftplay also uses vision per minute against 1.8 for Utility (2) or 1 for other eligible profiles (1). |
| **Objectives & Economy** | Mayhem 0.5, Rift and Swiftplay 1.5, ARAM 1.2. Rift/Swiftplay split-farm scoring can raise the weight to 2.5. | Mayhem uses gold/min versus 820 (7) and turret takedowns versus the runner-up (3). ARAM uses gold/min versus `720 × 1.4` (2), turret takedowns (1) and the player's share of the five-player team's combined turret damage versus 0.45 when all five report damage and the total is positive (1). Rift/Swiftplay use gold/min versus 540 or `780 × 1.4`, turret takedowns, CS/min versus 8 for non-Utility, and damage to objectives versus the runner-up (1 each). |
| **Consistency & Tempo** | 1 in Mayhem, Rift and ARAM, 1.25 in Swiftplay | Rounds the checkpoint score when available. The end-of-game estimate averages the available clamped ratios for death rate, time dead and kill participation. With no usable ratios it returns 50. |

Most lobby references in this table use the second-highest finite value, the highest when only one survives, or an inactive metric when the reference is nonpositive. Pillar rates use at least one minute as the denominator. The split-farm scoring weight applies outside Utility and Jungle when CS/min is at least 7, kill participation is below 0.55 and there are at least 3 turret takedowns, at least 4,000 turret damage, or at least one quarter of reported team turret damage with every ally reporting and the player dealing positive turret damage. The `Splitpusher` tag has its own evidence thresholds. [Mode benchmarks and pillar weights](../src/shared/rift-rating.ts) · [lane lead](../src/shared/opScore.ts) · [tag rules](../src/shared/rating-tags.ts)

### How mode, champion, build and position interact

1. **Mode selects the scoring rules.** The queue chooses the formula, references and base pillar weights. Build signals affect pillar profiles in Arena and the two-sided pillar modes. The generic formula uses Data Dragon class weights directly. The transitional contribution formula uses a separate effective-class calculation that looks at the build and match statistics, including protection, damage type and frontline activity. [Dispatch and transitional class rules](../src/shared/opScore.ts)
2. **Champion sets the starting profile.** Rift Records reads the first Data Dragon class tag when populating its class cache. For pillar modes, `championTraits` first checks the specialist map, then the static champion subclass map, then the class fallback. The six fallbacks are Tank → Vanguard, Fighter → Diver, Support → Enchanter, Mage → Burst Mage, Assassin → AD Assassin and Marksman → DPS Marksman. With neither a resolved subclass nor a supplied class, the label falls back to **Flexible**. [Class cache](../src/main/dragon.ts) · [champion traits and fallbacks](../src/shared/champion-traits.ts) · [profile selection](../src/shared/rift-rating.ts)
3. **Items and augments can change the subclass.** Outside Arena, the override requires at least 600 seconds and at least 2,500 gold spent when spend is known. A recognized item adds 2 to its group's signal. Item IDs in 220000–229999 and 320000–329999 are normalized to their last four digits for the lookup. Recognized augments contribute in Mayhem, Rift and Arena. ARAM and Swiftplay skip the augment contribution. Arena sidesteps the duration and spend gates, deduplicates augment IDs and requires at least two matching augment IDs for a group with no matching item. Support, Tank, AP and AD compete. A group needs at least 4 points and must exceed every other group. Support becomes Enchanter and Tank becomes Vanguard. AP can change frontline, hybrid-damage and Enchanter profiles to Burst Mage or, for hybrid champions, AP Assassin. AD can change those same starting profiles and Pyke to AD Assassin for hybrids or Pyke, Diver for other champions whose supplied class is Fighter, or DPS Marksman otherwise. [Item groups, signal and override branches](../src/shared/rift-rating.ts)
4. **Position changes eligible metrics and the label.** The parser prefers a reported `teamPosition`. It can derive `UTILITY` from the client timeline's `SUPPORT` or `DUO_SUPPORT` role with a lane of `BOTTOM` or `NONE`. In Rift/Swiftplay, the saved Utility position activates the vision metric and removes CS from Objectives & Economy. A Bottom Burst Mage, Artillery / Poke or Battlemage displays **APC** while the original subclass still determines metric eligibility. These per-player pillar rules use the stored position even if another player has the same position. Lane lead has a separate role check. [Position parsing](../src/main/db/payload-parse.ts) · [pillar rules](../src/shared/rift-rating.ts) · [role validation for lane lead](../src/shared/opScore.ts)
5. **Traits refine the weights and measurements.** Specialist focus stays with the champion after a build override and multiplies the relevant active pillar's weight by 1.10–1.40. A tanky Catcher trait or a first rune ID of `8439` or `8465` opts a Catcher into frontline scoring. The frontline sustain metric is eligible with an innate sustain trait, or with a combat-sustain trait and a supported item or keystone. Its input is `max(0, totalHeal − healOnTeammates) + damageSelfMitigated`, when both ally healing and mitigation are present. Light-control traits exclude the control metric. [Trait and focus map](../src/shared/champion-traits.ts) · [eligibility and measurements](../src/shared/rift-rating.ts)

The following champion pairs show the starting subclasses from the static map. A match can score a different effective subclass after the build checks.

| Starting subclass | Champion examples |
| --- | --- |
| Enchanter | Soraka (`16`), Sona (`37`) |
| Catcher | Blitzcrank (`53`), Thresh (`412`) |
| Burst Mage | Annie (`1`), Lux (`99`) |
| Artillery / Poke | Xerath (`101`), Ziggs (`115`) |
| Battlemage | Vladimir (`8`), Cassiopeia (`69`) |
| AP Assassin | Akali (`84`), Fizz (`105`) |
| AD Assassin | Talon (`91`), Zed (`238`) |
| Skirmisher | Jax (`24`), Fiora (`114`) |
| Juggernaut | Garen (`86`), Darius (`122`) |
| Diver | Jarvan IV (`59`), Vi (`254`) |
| DPS Marksman | Caitlyn (`51`), Jinx (`222`) |
| Caster / Poke Marksman | Ezreal (`81`), Jhin (`202`) |
| Vanguard | Leona (`89`), Nautilus (`111`) |
| Warden | Braum (`201`), Tahm Kench (`223`) |

[Static champion IDs](../src/shared/champion-traits.ts)

| Fictional case | What the formula does |
| --- | --- |
| Mayhem Nautilus with items `223089` and `3100` | `223089` becomes `3089`. Together, the two AP items give 4 points. At 600 seconds with gold spent unavailable the override can run and yields Burst Mage, so Survival uses uptime at weight 1. At 599 seconds, with a reported spend of 2,499, or with two tank items tying AP at 4, he stays Vanguard. In this example his active Survival weight is 2. |
| Caitlyn with tank item `3083` and augments `41`, `313` | In Mayhem the tank signal is `2 + 1.5 + 1.5 = 5`, giving Vanguard. The same saved inputs in ARAM or Swiftplay give only 2 tank signal and preserve DPS Marksman, with Support & Control inactive outside Utility. |
| Caitlyn with support items `3504` and `3222` in Mayhem | The support signal of 4 gives Enchanter. Measured ally protection can now earn points in Support & Control, whose active weight is 2.5. |
| Akali with AP items `3089`, `3100` or AD items `3031`, `3072` in Mayhem | AP yields AP Assassin and AD yields AD Assassin because Akali is a hybrid-damage champion. In both cases the non-Utility DPS rule excludes Support & Control. |
| Mayhem Xin Zhao with AD items `3031` and `3072` and class Fighter | The AD group reaches 4, but the Fighter branch resolves to Diver. He retains frontline survival. |
| Rift Lux assigned Bottom, or Pyke assigned Utility with AD items `3142` and `3814` | Lux displays **Bottom \| Mage · APC**. Pyke displays **Support \| Support · AD Assassin** with the supplied class Support. In the Pyke example vision is the only eligible Support & Control metric and carries the pillar at weight 2.5. If his vision is missing while peers report it, that same pillar has score 0 and weight 2.5. |
| Mayhem Zilean with tank items `3083` and `3075` | The subclass changes from Enchanter to Vanguard. The specialist focus stays with Zilean. When crowd control activates Support & Control, it multiplies the new base weight of 1 by 1.4. |

[Build and pillar examples](../src/shared/rift-rating.ts) · [assertions for position and profile behavior](../scripts/check-scores.mjs)

### Tempo evidence and missing measurements

- `gameTempo` uses the nearest timeline sample within 35 seconds of each five-minute checkpoint. Swiftplay stops at the 15-minute checkpoint. A player needs two usable checkpoints, or one in a match shorter than 12 minutes with a known positive duration. At each checkpoint, gold, XP and CS are compared with the unique opposing player in the same position if available, or with the opposing players' mean. Each available ratio contributes `clamp(0.5 + own / reference − 1, 0, 1)`. The score is 100 times the mean of checkpoint means.
- For players with insufficient timeline evidence, `gameTempo` considers up to ten saved Live recordings, newest first. It matches participants to recorded slots using the saved game name and tagline, ignoring case. Inventory value and champion level stand in for gold and XP, and CS is read from the sample. It skips damaged recordings, ambiguous recordings with duplicate identities and all-zero absent slots. It keeps the Live candidate with the most usable checkpoints for each player while preferring qualifying timeline data.
- The end-of-game estimate uses `1 − deaths per minute / death-rate cap`, `1 − dead share / dead-share cap`, and kill participation. The death-rate cap is 1 in Mayhem/Rift, 1.15 in ARAM and 0.65 in Swiftplay. ARAM uses `0.5 + kill participation − 0.66` for the third ratio and Swiftplay uses `0.5 + kill participation − 0.40`. The breakdown marks this estimate and the tooltip explains its source.
- Missing optional measurements and observed zero are distinct where the input retains that distinction. With a positive reference, an eligible measured zero contributes zero credit at its normal weight. A missing metric leaves the denominator. Missing time dead can remove the non-frontline survival metric and removes that term from the consistency estimate. With no team kills, kill participation is unavailable. Ally protection is available if the summed counters are positive, or if both counters and time dead were reported. On Rift/Swiftplay, missing Utility vision is treated as zero when someone in the lobby reports a valid vision score.
- Some historical columns already contain zero defaults, including self-mitigation and damage to structures. Arena rechecks the saved payload before treating ambiguous zero mitigation as measured. The SQL shutdown count is zero when no matching event is stored. That count alone does not establish timeline coverage.

[Tempo extraction](../src/main/db/rating-tempo.ts) · [end-of-game estimate and metric availability](../src/shared/rift-rating.ts) · [payload defaults](../src/main/db/payload-parse.ts) · [ally protection helper](../src/shared/opScore.ts) · [Arena mitigation recovery](../src/main/db/scoring.ts)

### Bonuses and Impact

For Mayhem, Rift, ARAM and Swiftplay, the sum of these bonuses is capped at 10 rating points.

| Bonus | Points |
| --- | ---: |
| Win | 4 |
| Highest recorded multikill tier | Double 1.125, triple 2.25, quadra 3.375, penta 4.5 |
| Solo kills | 0.5 each, capped at 1.5 |
| Outnumbered kills | 0.8 each, capped at 1.6 |
| Ally saves | 0.6 each, capped at 1.8 |
| First blood | 0.5 |
| At least one objective steal in Rift or Swiftplay | 1 |
| Mayhem damage carry | Up to 4, with five team members and positive damage from at least one teammate. Points are `4 × clamp((own damage / highest other allied damage − 1.2) / 0.5, 0, 1)`. |

**Impact** adds three terms, then clamps the sum to `[−4, +4]`.

- **Gold ROI** divides the player's share of team champion damage by their share of team gold. It applies with a five-player team, at least ten minutes played and at least 0.12 of team gold. Vanguard, Warden, Catcher and Enchanter profiles are excluded. The term rises linearly from 0 at ROI 1 to +2.5 at 1.35, and drops linearly to −2 at 0.70, with those endpoint values as limits.
- **Momentum** adds +1.5 in Rift or Swiftplay when the player has tempo evidence and their team secured a Baron or Elder Dragon at or after the later of 15:00 and five minutes before the match ended.
- **Shutdowns conceded** subtract 1 point per stored champion death event at or after 15:00 with at least 450 gold in shutdown bounty. The query matches the participant as the victim.

[Bonus and Impact calculation](../src/shared/rift-rating.ts) · [momentum evidence](../src/main/db/rating-tempo.ts) · [shutdown thresholds](../src/shared/opScore.ts) · [shutdown query](../src/main/db/scoring.ts)

### Arena pillars and placement

Arena uses the same five pillar IDs with dedicated benchmarks. Combat uses champion damage per minute versus 4,200 for standard profiles, 3,200 for frontline or 2,400 for support (metric weight 0.6), and conventional KDA against 5 (0.4). Survival for frontline profiles uses damage taken and mitigation per minute equally, with targets 9,000 and 11,000 and a participation multiplier capped at 1 at 0.55 of subteam kills. With no participation ratio the multiplier is 1. Other profiles are graded on uptime with a dead-share cap of 0.50. Support uses ally protection/min versus 1,500 (2) and control seconds/min versus 12 (1). A support profile qualifies by default, while other profiles need at least 300 protection/min or 4 control seconds/min. Consistency estimates subteam participation versus 0.90 when the subteam and its kills are known. Arena uses its build profile even for short games and filters weak augment-only signals. [Arena metrics and build rules](../src/shared/rift-rating.ts)

The **Objectives & Economy** slot represents placement. First place contributes 20 points and last place contributes 0, with even steps between them. The placement pillar's displayed score is the position on that scale expressed as 0–100. The individual pillars normalize their active weights (Combat 25, Survival 15, Support 15, Consistency 15) into the remaining 80-point budget. When placement is unavailable the active individual weights scale to 100 and subteam consistency is unavailable. Arena sums unrounded pillar values and rounds pillar values for display. It caps the raw total at 10 for AFK players before storing it for ranking. Placement supplies its own points, and the Arena result has zero for both Bonuses and Impact. Duo references are provisional in the source. [Arena pillar calculation](../src/shared/rift-rating.ts)

## Lobby completeness, ranking and tags

- **Two-sided lobbies** require ten distinct participant IDs, five on team 100 and five on team 200. An incomplete lobby can produce numeric ratings using its available participants. Production withholds lobby rank, MVP/ACE and match tags.
- **Arena lobbies** require four duos, eight duos or six trios. Participant IDs must be unique. Each valid subteam must have the expected number of members with consistent placement, and the subteams must cover each place exactly once. A lobby that fails validation receives individual scores without placement credit, lobby rank, MVP/ACE or tags.
- **Ordering** places active players first. Within each group, players sort by descending raw score and then by ascending participant ID, so a displayed tie can conceal different raw scores. AFK participants can still have a lobby rank. The transitional view also has per-component ranks for complete lobbies when every player has that component in the same unit. Equal values share a component rank. The highest eligible player on each side receives MVP for a win or ACE for a loss. In Arena the top half of subteams count as winners. The highest eligible player across that half gets MVP and the highest eligible player across the lower half gets ACE. The badge recipient's overall rank depends on the raw totals across both groups.
- **AFK and short games.** The two-sided pillar modes inherit the AFK check at 360 seconds or longer when champion damage/min is below 40 and gold/min is below 120 in ARAM-family modes or 110 in Rift-family modes. The display is capped at 10. The short-game flag uses durations below 600 seconds in ARAM-family modes and below 900 seconds in Rift-family modes. Arena looks for a complete lobby, at least 300 seconds, a recorded zero for time dead, zero takedowns, deaths, champion damage, damage taken, healing, protection and control, and a subteam member who dealt champion damage. Arena marks incomplete lobbies as low-sample. Generic queues only run the Rift-family AFK check on a complete two-sided lobby. AFK players are ineligible for badges and tags.

[Completion, ranking and non-Arena flags](../src/shared/opScore.ts) · [Arena AFK and display cap](../src/shared/rift-rating.ts)

Match tags describe the performance and are sorted by descending catalog priority. They do not add rating points. All tags require a complete lobby and a positive duration, and exclude AFK players. Score-comparison tags use the clamped raw total with the victory bonus removed and the remaining bonus cap reapplied. The `Carry` tag and the Mayhem damage carry bonus have separate criteria. [Tag rules and priority](../src/shared/rating-tags.ts) · [victory-neutral rating](../src/shared/rift-rating.ts)

| Tags | Where and when they apply |
| --- | --- |
| **Painless**, **Heavy Duty**, **Target Dummy** | All pillar modes. Take at least 1.25 times the median positive damage taken, with at most one lobby value strictly higher. A majority of participants must have positive readings. The first qualifying survival tier wins. The maximums for deaths/min and dead share are respectively 0.15 and 0.12 for Painless, 0.25 and 0.20 for Heavy Duty, and 0.40 and 0.30 for Target Dummy. Mayhem uses 0.30 and 0.20, then 0.35 and 0.25 for the first two tiers. |
| **Glass Cannon**, **Discipline** | All pillar modes. Glass Cannon requires no tank tier, at most one player with strictly higher damage, damage at least 1.4 times the positive-damage median (1.65 in ARAM), and positive damage taken and mitigation readings with mitigation at most 0.35 of their sum. The median requires a majority with positive readings. Discipline requires at least 15 minutes, at most 0.15 deaths/min, at most 0.12 of the game dead and at least half the team's or Arena subteam's kills participated in. |
| **Well Fed**, **Carry**, **Team diff** | Two-sided pillar modes. Well Fed requires at least 0.25 of team gold (0.275 in ARAM), verified positive gold for every ally, and at least a 10% lead over the next teammate. Carry requires a win, a victory-neutral score of at least 80 and a lead of at least 10 over the next teammate. Team diff requires a loss, a neutral score of at least 75 with at most one higher lobby score, and an opposing-team median at least 12 points higher than the player's teammates' median (the player is excluded from that median). |
| **Role diff**, **Lane Owner**, **Splitpusher** | Rift/Swiftplay. Role diff requires a unique role matchup, at least 70 neutral points and a lead of at least 15 over the counterpart. Lane Owner requires timeline tempo evidence with at least a 10% gold lead over the matched opponent at the 5:00 and 10:00 checkpoints. Splitpusher requires at least 7 CS/min and below 0.55 kill participation, outside Utility and Jungle. A known role qualifies at 4,000 turret damage, or at 2,500 if the player accounts for at least 0.30 of reported team turret damage with four or more positive reports. An unknown role needs 8,000 and the same share evidence. |
| **Roamer**, **Second Jungler**, **Dragon Slayer**, **Mine** | Rift/Swiftplay. Roam tags count kills and assists outside an assigned lane before 14:00, with Mid, Top and Bottom evaluated and Utility treated as Bottom. Roamer starts at two, Second Jungler at four in Rift and five in Swiftplay. Dragon Slayer requires participation in at least three dragon, Baron or Herald kills and at least two thirds of the eligible epic events in the match. Mine uses a positive recorded objective-steal counter. |
| **ggez**, **Thrown**, **Chill, we scale** | Rift/Swiftplay. Team-gold evidence uses complete timeline samples near whole minutes from 10:00. Winning after two consecutive minutes behind by at least 2,000 gold and 8% gives ggez. Losing after an equivalent lead gives Thrown. A win with at most a 3% lead at 10:00 and a lead of at least 8% for two consecutive minutes from 25:00 in Rift or 15:00 in Swiftplay can give Chill, we scale. On a win, ggez takes priority over the scaling tag. |

The percentages for team-gold trends use the difference divided by the two teams' mean gold. The frame must be within 20 seconds of its minute. [Tag catalog and thresholds](../src/shared/rating-tags.ts) · [event and timeline mapping](../src/main/db/rating-tempo.ts)

## Remakes, storage and recalculation

Ingest flags any game shorter than 300 seconds as a remake. From 300 through 599 seconds, a participant's early-surrender flag is also required. `backfillScores` uses the stored remake flag and an empty result map for remakes, so the rating fields it updates become null. The detail header and scoreboard suppress scores for remakes. [Remake detection and rating writer](../src/main/db/scoring.ts) · [ingest](../src/main/db/ingest.ts) · [match detail](../src/renderer/pages/MatchDetailPage.tsx) · [scoreboard](../src/renderer/components/MatchScoreboard.tsx)

| Saved row | Fields updated by `backfillScores` |
| --- | --- |
| `match_participants` | `score` and `score_breakdown_json` for each participant. The JSON includes raw score, rank and badge when available. `ratingJson` sets the participant copy's tags to an empty array. |
| `player_stats` | `score`, `score_raw`, `score_badge` and the full `score_breakdown_json` for the match's owner. When needed, the owner lookup falls back from the saved account identifier to matching champion and K/D/A. |
| `tracked_game_stats` | The same four fields for every tracked account already stored for the match, using a participant with the matching account identifier. |

The same transaction also applies the placement-derived win flag for complete Arena lobbies. Migration `migrateToV37` adds the JSON columns and scales legacy numeric values when it adds a column. The backfill later calculates values under the current formula. [Database writer](../src/main/db/scoring.ts) · [schema and v37 migration](../src/main/db/schema.ts)

- **New evidence.** `refreshParticipantTelemetry` rescores after participant telemetry updates or changes to score-relevant counters. `insertTimeline` rescores when the queue uses `ratingMode` or either the prior or new timeline contains a qualifying shutdown. This lets a replacement timeline also remove an obsolete penalty. `saveLiveGameData` rescores modes recognized by `ratingMode` when the recording is saved. Arena uses a separate formula branch and is outside that helper's Live-save trigger. [Telemetry refresh](../src/main/db/ingest.ts) · [timeline writes](../src/main/db/timeline.ts) · [Live writes](../src/main/db/live-stats.ts)
- **End-of-game supplement.** The stored client end-of-game block can fill null ally healing and shielding values through `applyEogTelemetry`. When the block is already stored, the participant writer applies it before the initial scoring pass. If it arrives after the match is saved, `savePostGameData` updates the counters without requesting a rescore, so a saved rating can lag behind those counters until the next calculation. The block supplies supplemental stats for matched players and the saved participant roster still determines lobby completeness. [End-of-game field map](../src/shared/eog.ts) · [telemetry merge](../src/main/db/eog.ts) · [participant writes](../src/main/db/payloads.ts) · [post-game save](../src/main/db/live-stats.ts)
- **Startup.** Once champion data is available, `checkScoreBackfill` compares the saved `score_formula_version` with `11.<tuning hash>.5@<champion data version>`. Here 5 is the input-mapping revision. A different key triggers `recalculateAllScores`. With the same key, `repairDerivedScores` scans non-remakes with participant rows for null scores, null raw scores on account rows, or JSON that fails `readRating`. It rescans the rewritten games to count repaired rows. This checks stored fields and breakdown structure. A rating that still passes those checks can retain stale values after an input-only change. A separate missing-participant-score pass can fill remaining null scores. [Startup sequence](../src/main/index.ts) · [version key and repair](../src/main/db/scoring.ts) · [configuration hash](../src/shared/opScore.ts)
- **Backup import.** Streamed backup imports rebuild and merge the saved data, then reconcile account ownership and recalculate scores after restoring the available telemetry, Live and timeline rows. The final recalculation also runs for already-written batches when an import fails after a valid header. On successful completion the importer runs the derived-score repair pass. The legacy JSON path runs that repair after its own import and ownership steps. [Import and recalculation order](../src/main/db/transfer.ts)
- **Manual recalculation.** **Recalculate scores** in **Database Manager → Repair Center** goes through `runRepairTool` and `repair:tool`, which asks about a backup before starting the job. `recalculateAllScores` processes up to 64 games per batch, yields and reports progress, checks that the database connection has stayed open and current, then saves the formula key when the pass finishes. Each batch writes in its own transaction. If a batch fails, it rolls back and the key is left unstamped by that pass. Earlier successful batches can have committed. A repair plan can also call `backfillScores` with selected game IDs. [Repair Center](../src/renderer/pages/database-manager/RepairCenter.tsx) · [repair tool definition](../src/shared/repairs.ts) · [API contract](../src/shared/api.ts) · [preload bridge](../src/preload/index.ts) · [IPC handler](../src/main/ipc-handlers.ts) · [repair job](../src/main/repair-job.ts) · [recalculation](../src/main/db/scoring.ts)

## Display in the application

**Match History** cards use the saved account rating. Opening a card sends the selected account in route state to `/match/:gameId`. `MatchDetailPage` calls `window.api.getMatchDetail(gameId, account)`. Preload invokes `db:match-detail`, whose handler calls the SQLite `getMatchDetail` query. That query uses a requested alternate tracked row when available and otherwise uses `player_stats`. [Match card](../src/renderer/components/MatchCard.tsx) · [route](../src/renderer/App.tsx) · [API contract](../src/shared/api.ts) · [preload](../src/preload/index.ts) · [handler](../src/main/ipc-handlers.ts) · [query](../src/main/db/matches.ts)

The **Rift Rating** tile in the match header uses the account breakdown. **Scoreboard** uses the saved participant breakdowns. `readRating` validates the formula version, variant, numeric score, flags and optional rank, plus the fields required by the variant. A pillar tooltip shows the resolved role and subclass label, rank, pillar scores and notes when available, plus Bonuses and Impact outside Arena. In Arena it labels the Objectives & Economy slot **Placement**. An inactive pillar without a note shows a dash and **Excluded from this rating**. A transitional tooltip shows weighted components, available benchmarks and any weight transfers or Impact entries. Tags appear on the history card and match header when the account breakdown carries them. If parsing fails or there is no breakdown, the views can use the stored numeric score with **Rating breakdown unavailable.** The scoreboard's legacy badge lookup from account rows applies when the participant's breakdown column is null. [Match detail](../src/renderer/pages/MatchDetailPage.tsx) · [scoreboard](../src/renderer/components/MatchScoreboard.tsx) · [participant read](../src/main/db/matches.ts) · [tooltip](../src/renderer/components/ScoreBreakdownTooltip.tsx) · [breakdown validator](../src/shared/opScore.ts)

**Transitional participant readback at this revision.** `ratingJson(result, false)` adds `tags: []` to the participant copy, including for transitional ratings. `readRating` rejects a transitional breakdown that has a `tags` field. The production serializer and reader reproduced this rejection in memory. The scoreboard therefore falls back to the numeric score for such a participant row, and startup repair uses the same validator and can select the same game on a later pass. Account serialization leaves the computed transitional breakdown untouched. [Serialization and repair](../src/main/db/scoring.ts) · [validator](../src/shared/opScore.ts) · [scoreboard fallback](../src/renderer/components/MatchScoreboard.tsx)

## Worked example — fictional Mayhem lobby

The fixture starts at `ScoreInput[]`, the boundary between the SQLite mapper and `computeMatchScores`. Ten distinct participants play for 1,200 seconds on queue `2400`. Team 100 wins and its first participant is the tracked player. Everyone has the Marksman class in the supplied map. The code below lists all ten champion IDs and the full inputs. The fixture has no recorded timeline or Live samples and no solo kills, outnumbered kills or ally saves.

| Field | Participant 1 | Each of the other nine participants |
| --- | ---: | ---: |
| Kills / deaths / assists | 8 / 5 / 13 | 6 / 7 / 7 |
| Champion damage | 26,000 | 20,000 |
| Gold earned | 12,000 | 11,000 |
| Seconds dead | 300 | 300 |
| Turret takedowns | 1 | 2 |
| Double kills / first blood | 1 / yes | 0 / no |

Let `M(x) = min(1, clamp(x, 0, 1) / 0.78)^8` for a metric's value/target ratio. Participant 1 has the DPS Marksman subclass and no build override or specialist focus.

| Pillar | Intermediate values | Pillar score before rounding → stored pillar score | Overall weight |
| --- | --- | ---: | ---: |
| Combat | Damage/min `26,000 / 20 = 1,300` versus `20,000 / 20 = 1,000`. Team kills `8 + 4 × 6 = 32`. Kill participation `21 / 32 = 0.65625`. Scoring KDA `(8 + 0.7 × 13) / (1 + 10 × 5/20) ≈ 4.885714`. Apply `M` against 1,000, 0.90 and 8 with weights 2, 1 and 1. | 68.112266 → 68 | 3 |
| Survival & Frontline | Uptime `1 − 300/1200 = 0.75`. Apply `M(0.75)`. | 73.069021 → 73 | 1 |
| Support & Control | No eligible metrics for this profile. | null | 0 |
| Objectives & Economy | Gold/min `12,000 / 20 = 600` versus 820, and 1 turret takedown versus the runner-up's 2. Apply `M` with weights 7 and 3. | 42.835115 → 43 | 0.5 |
| Consistency & Tempo | End-of-game estimate averages `1 − 5/20 = 0.75`, `1 − 300/1200 = 0.75` and `21/32 = 0.65625`. | 71.875 → 72 | 1 |

The weighted average is `(3 × 68 + 73 + 0.5 × 43 + 72) / 5.5 = 370.5 / 5.5 = 67.363636…`. Bonuses total `4 + 1.125 + 0.5 + 0.8 = 6.425`, including the Mayhem damage carry bonus of `4 × (26,000/20,000 − 1.2) / 0.5 = 0.8`. Team damage is `26,000 + 4 × 20,000 = 106,000` and team gold is `12,000 + 4 × 11,000 = 56,000`. ROI is `(26,000/106,000) / (12,000/56,000) ≈ 1.144654088`, yielding `2.5 × (ROI − 1) / 0.35 = 1.033243486…` Impact. There is no momentum or shutdown penalty in the fixture.

The manual raw rating is `0.90 × 67.363636… + 6.425 + 1.033243486… = 68.0855162133464`. The production function returns the same raw value and **68** after rounding. The four teammates each have a raw score of about `54.218811`, while all five opponents each have about `51.136364`. Participant 1 is **Rank 1/10 · MVP** with no match tags. The **Match History** card and the **Rift Rating** tile in **Match Details → Overview** both show **68** and **MVP**. Open the score breakdown on either screen to see **Rank 1/10**. The player's row in the **Scoreboard** on that same Overview tab shows the same score and badge, and its breakdown also shows the same rank. All three breakdowns show **Bonuses +6.4 · Impact 1.0**, the estimated consistency note and an inactive Support & Control row. [Formula and rounding](../src/shared/rift-rating.ts) · [ranking](../src/shared/opScore.ts) · [tooltip](../src/renderer/components/ScoreBreakdownTooltip.tsx)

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

assert.equal(result?.version, 11);
assert.equal(result.variant, "pillars");
assert.equal(result.roleLabel, "Marksman · DPS Marksman");
assert.deepEqual([score, badge, result.lobbyRank], [68, "MVP", { place: 1, size: 10 }]);
assert.ok(Math.abs(raw - 68.0855162133464) < 1e-9);
assert.deepEqual(
  result.pillars.map(({ id, score, weight }) => [id, score, weight]),
  [
    ["combat", 68, 3],
    ["survival", 73, 1],
    ["support", null, 0],
    ["objectives", 43, 0.5],
    ["consistency", 72, 1],
  ],
);
assert.equal(result.flags.consistencyFallback, true);
assert.equal(result.flags.afk, false);
assert.deepEqual(result.tags, []);
const clamp = (x) => Math.min(1, Math.max(0, x));
const metric = (ratio) => Math.min(1, clamp(ratio) / 0.78) ** 8;
const combat = 100 * (2 * metric(1300 / 1000) + metric((21 / 32) / 0.9) + metric(((8 + 0.7 * 13) / 3.5) / 8)) / 4;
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

Expected output fields are `score: 68`, `raw: 68.0855162133464`, `badge: 'MVP'` and `rank: { place: 1, size: 10 }`.

## Existing checks and verification limits

| Existing check | Relevant assertions |
| --- | --- |
| [`scripts/check-scores.mjs`](../scripts/check-scores.mjs), via `npm run check:scores` | The two-sided pillar queue matrix checks five pillars, integer scores in 0–100, and bonus/Impact limits. Queue `3270` remains transitional. Additional cases check raw-score tie ordering, badge and rank suppression in incomplete production lobbies, valid and malformed JSON, estimated consistency endpoints of 0 and 100, measured tempo, champion/build weighting and absent measurements or recorded zeros. ARAM tests ignore augments and exercise turret-damage credit and mode-specific tag thresholds. Swiftplay tests cover its pillar settings and its roam cutoff compared with Rift. Tag cases exercise split-farm weight versus tag eligibility, tank tiers, Glass Cannon, Well Fed, gold-swing thresholds, victory-neutral comparisons and tag omission from incomplete lobbies. |
| [Arena and component cases in `scripts/check-scores.mjs`](../scripts/check-scores.mjs) | Arena cases check all supported shapes, top-half victory, a 20-point first-to-last placement difference for identical performance, MVP/ACE, invalid lobby behavior, AFK limits, missing measurements, duo/trio tuning and build evidence. Transitional assertions cover component weight totals and transfers, class/role selection, runner-up references, role and measurement fallbacks, and bonus/Impact details. The calibration CLI smoke test asserts holdout output with one synthetic ARAM lobby and an ineligible candidate. |
| [`scripts/check-repair-plan.mjs`](../scripts/check-repair-plan.mjs) | Includes the score issue in quick checks and asserts that a mixed plan puts recalculation after local rebuild and download. Other assertions cover plan scope and scan output. The check exercises planning logic. |
| [`scripts/check-live-game.mjs`](../scripts/check-live-game.mjs) | Checks Live sample normalization, session handling with partial data, and a mocked main-process recorder. The recorder case asserts that a successful save reporting a rescore invokes the saved-games refresh callback. |
| [`scripts/check-transfer.mjs`](../scripts/check-transfer.mjs) | The [synthetic SQLite cases](../scripts/transfer-test/run.ts) cover migration from older schemas without score-breakdown columns, lobby-wide rescoring when a late summary arrives (including both tracked accounts), repair of malformed breakdowns, and remake cleanup across all three rating tables. An end-of-game supplement leaves a nine-player roster incomplete with no rank or badge. The Mayhem timeline fixture counts the 450-gold shutdown at 15:00, excludes the earlier shutdown and ignores ordinary kill bounty, then compares computed ratings with saved lobby scores. A stored Live fixture distinguishes an absent all-zero slot from one reporting a champion level. An injected write failure during a formula backfill rolls back the affected batch and leaves the previous formula key in place. |

The score, repair-plan and Live Game checks passed against the documented commit. The worked lobby matched the production calculation and passed JSON readback in memory. Additional in-memory assertions verified the champion ID pairs and the six class fallbacks, the listed item and augment overrides, the position labels, the missing Utility vision fallback and the Arena AFK raw cap. A nine-player variant also returned no rank, badge or tags. Direct checks of the remake helper covered the 299/300- and 599/600-second boundaries. A separate Electron test saved the same fictional lobby through `insertGameFull` in an isolated SQLite database. After closing and reopening the database, the owner, tracked-account and participant rows still had the expected raw score, displayed score, rank and badge. The built renderer read them through the production preload and IPC handlers. Match History, the Match Details tile and the Scoreboard agreed. The transfer suite was inspected in source. The test did not cover normal startup repair timing, real Mayhem payload coverage or representative match calibration. [Test commands](../package.json)

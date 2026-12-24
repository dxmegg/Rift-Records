# Performance and code quality audit: summary

Working note for the next session. Code is the source of truth; line numbers are left out on purpose.

## First audit (2026-12-24)

**Range:** `2c35972f..f3df2ff6` on `redesign`, not pushed at the time of writing. Four commits: `34f9ce76` fixes, `fbc680bd` performance, `1dd2c5b4` dead code, `f3df2ff6` background database check. The commit before them, `2c35972f` (backups, imports, caching), belongs to earlier work.

**Covered:** `src/main`, `src/preload`, `src/shared`, `src/renderer`, `scripts`, dependencies and assets. Not every line was read: parts of the page JSX, `transfer.ts` and older parts of `schema.ts` were only searched.

### Fixes

- **Backups:** a failed restore no longer leaves the database closed until restart.
- **Trends:** the Rift Rating chart was always flat; day streaks broke when the clocks changed.
- **Accounts:** views were empty after the selected account was deleted, and account lists did not refresh.
- **Profile and friends:** a failed download erased saved mastery; a friend page could show the previous match's details.
- **Icons and network:** icons return after a short loss of connection; downloads refresh their token.
- **Live Game:** a dropped connection to the game should no longer hang recording. This cause is a hypothesis and was not reproduced.
- **Labels:** trinkets left the top items; patch numbers match the filter on Items, Augments and the match page.

### Performance

- `fetchNewGames` (`lcu/backfill.ts`) no longer computes a dashboard nobody read.
- The item list and death summary run in the read worker (`db/reads.ts`, `db/deaths.ts`).
- Saved mode and account are known before the first render (`main.tsx`, `useActiveAccount`).
- Queries without a reader were removed; champion keystones are cached.
- Loaded icon addresses are remembered (`lib/dragonAsset.ts`); the download table and log no longer rebuild every second.
- `renewQuickCheck` (`backup.ts`) repeats the database check in a worker, first 90 seconds after start, then hourly when the last check is over 4 hours old. A clean result lets the next start within 24 hours skip the blocking check. The blocking check stays as the fallback.

### Removed dead code

Evidence given by the audit: searches in `src`, `scripts` and `docs`, plus TypeScript reference analysis.

- 135 statistics fields the interface did not read, with their queries.
- The `lcu:live-game` channel, whose only caller never enabled it.
- `backfillHistoryForAccount`, `resolveRiotPuuid`, `ignoreHiddenQueues`, `queueStartedAt`: no uses.
- The command line mode of `backfill-teams-local.ts` and `backfill-timeline-local.ts`: nothing runs it.
- The `MatchCompareTable` component (its file stays: `MatchGraphs.tsx` uses `GROUPS` and `hasData`), unused options of `LineChart`, `StatCard`, `RankCard`, `Tile`, and `--theme-accent-bright`.

### Results reported by the first audit

- Typecheck, lint and build passed; tests 26 of 26. `format:check` reported one file that was already unformatted (`.agents/skills/rift-records-docs/references/technical-docs.md`). After the last commit only the transfer and storage tests were repeated, with typecheck, lint and build.
- All 46 routes opened in a hidden window without errors, but without data.
- Medians on a synthetic database of 4000 matches; differences near 10% may be noise:

| Query                          | Before | After  |
| ------------------------------ | ------ | ------ |
| Mayhem dashboard, full history | 162 ms | 67 ms  |
| Champion detail, all accounts  | 36 ms  | 5 ms   |
| Trends, full history           | 198 ms | 175 ms |
| Runes, first visit             | 897 ms | 814 ms |

- Not measured: start time, closing time, frame rate, memory.

### Left open by the first audit

Status after the second pass is in the last section.

- "Repair" may split one account into two (`repairPuuids`).
- Merging accounts can keep the disappearing account selected (`mergeOne` in `schema.ts`).
- Writes between changing the database folder and the restart are lost (`changeDbFolder`).
- 288 unread fields in `getChampionDetailStats`: large cut, small gain.
- The Match History group header shows "Patch 16.23" instead of 26.23; an existing test expects this.
- The `.tier` style in `Tile` is unused but documented in `DESIGN.md`.
- Do not turn on full minification: it could mix data between views.
- Never seen in the running program: views with real data, Live Game during a match, a clean background database check.

### Changed files

- M `docs/program-map.md`
- M `docs/technical-documentation.md`
- M `scripts/check-storage.mjs`
- M `scripts/check-transfer.mjs`
- M `scripts/transfer-test/run.ts`
- M `src/main/backup.ts`
- M `src/main/data-download.ts`
- M `src/main/db/backfill-teams-local.ts`
- M `src/main/db/backfill-timeline-local.ts`
- M `src/main/db/deaths.ts`
- M `src/main/db/matches.ts`
- M `src/main/db/reads.ts`
- M `src/main/db/stats/champions.ts`
- M `src/main/db/stats/items.ts`
- M `src/main/db/stats/overview.ts`
- M `src/main/db/stats/trends.ts`
- M `src/main/db/summoner.ts`
- M `src/main/db/timeline.ts`
- M `src/main/dragon-assets.ts`
- M `src/main/ipc-handlers.ts`
- M `src/main/lcu/backfill.ts`
- M `src/main/lcu/bulkDownload.ts`
- M `src/main/lcu/live.ts`
- M `src/main/riot-api.ts`
- M `src/main/storage-files.ts`
- M `src/preload/index.ts`
- M `src/renderer/components/AugmentIcon.tsx`
- M `src/renderer/components/DeathSummaryView.tsx`
- M `src/renderer/components/ItemIcon.tsx`
- M `src/renderer/components/LineChart.tsx`
- M `src/renderer/components/MatchCompareTable.tsx`
- M `src/renderer/components/MatchHero.tsx`
- M `src/renderer/components/ProfileSplash.tsx`
- M `src/renderer/components/ProfileView.tsx`
- M `src/renderer/components/RankCard.tsx`
- M `src/renderer/components/StatCard.tsx`
- M `src/renderer/components/Tile.tsx`
- M `src/renderer/components/jobs/JobLogView.tsx`
- M `src/renderer/components/live/shared.tsx`
- M `src/renderer/components/settings/accounts.tsx`
- M `src/renderer/components/trends/Overview.tsx`
- M `src/renderer/global.css`
- M `src/renderer/hooks/useActiveAccount.ts`
- M `src/renderer/hooks/useLcuStatus.ts`
- M `src/renderer/hooks/useLiveGame.ts`
- M `src/renderer/lib/accountsEvent.ts`
- A `src/renderer/lib/dragonAsset.ts`
- M `src/renderer/main.tsx`
- M `src/renderer/pages/Augments.tsx`
- M `src/renderer/pages/FriendDetail.tsx`
- M `src/renderer/pages/ItemDetail.tsx`
- M `src/renderer/pages/Items.tsx`
- M `src/renderer/pages/Live.tsx`
- M `src/renderer/pages/Records.tsx`
- M `src/renderer/pages/database-manager/Downloader.tsx`
- M `src/renderer/pages/database-manager/Scanner.tsx`
- M `src/shared/api.ts`

## Second pass: verification (2026-12-24)

Three read-only agents checked the first audit: completeness, correctness, and tests with a ponytail review (a review for bugs, risk and needless code). Changes from this pass are the commits after `f3df2ff6`.

### Verdict on the first audit

Every claimed change is in the code. Two were incomplete (icons after an outage, patch labels), and the background database check brought in a new fault. No removed field or query was found to have a remaining reader; very generic names rest on typecheck.

### Fixes in this pass

| Place                                                        | Problem                                                                                                                           | Change                                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `scan-deep-worker.ts`                                        | A finished check thread never ended, because its message listener kept it alive. Every background check and scan left one behind. | The listener is released when the work is done.                                 |
| `backup.ts` `passesQuickCheck`, `waitForBackups`             | A restore during the background check failed on a locked file. The original database was reopened, so no data was lost.           | Restore and folder change wait until the check thread has ended.                |
| `backup.ts` `runBackup`                                      | A weekly copy of a damaged database could push out the last good weekly copy.                                                     | Weekly copies get the full check, as monthly ones did.                          |
| `backup.ts` `sinceQuickCheck`                                | A date saved while the clock ran ahead put the check off until then.                                                              | The distance in time counts, in both directions.                                |
| `schema.ts` `alignOwnerPuuids`, `transfer.ts` `repairPuuids` | "Repair" split one account into two when a stored game named the owner by another id.                                             | Owner rows are aligned first. `rebuild-games.ts` uses the same function.        |
| `payloads.ts` `writeParticipants`                            | Rebuilding such a game dropped the owner's counters fetched later, such as pings.                                                 | Counters carry over by player number and champion when the id changed.          |
| `schema.ts` `mergeOne`                                       | After a merge, the selected account, hidden accounts, live records and rank or mastery still belonged to the removed id.          | All of them move to the kept account. It stays hidden only if both were hidden. |
| `main.tsx`                                                   | The window kept the old selected account after a merge, import or restore.                                                        | It reads the setting again when games change.                                   |
| `matchSessions.ts`, `ItemInsights.tsx`, `ClientState.tsx`    | Patch 16.23 was shown where the filter says 26.23.                                                                                | They use `formatPatch`. The old test expected the wrong label.                  |
| `useJobs.ts`                                                 | The job log was drawn again on every progress update.                                                                             | The list stays the same when there are no new lines.                            |
| `AugmentIcon.tsx`                                            | An icon missed during an outage stayed missing until the window reloaded.                                                         | A miss is asked again; a duplicate map is gone.                                 |
| `trends.ts`                                                  | Trends read the same games twice for the current streak.                                                                          | The second query is gone.                                                       |
| `LineChart.tsx`, `program-map.md`                            | Leftovers of removed code.                                                                                                        | Removed.                                                                        |

### Tests added to existing files

- `transfer-test/run.ts`: Repair with another owner id, three account merges, mastery after an empty answer, day and current streaks across clock changes, trinket mark, icon retry.
- `check-live-game.mjs`: an answer cut off halfway. `check-match-history.mjs`: corrected patch label.
- `transfer-test/run.ts`: a weekly or monthly copy of a damaged database is refused and the good copies stay.
- Seen failing without their fix: the weekly copy, Repair, lost counters and merge (this pass); day streak, mastery, trinkets, icon retry and cut answer (agent 3, on scratch copies).

### Results

Run on the final code of this pass:

- `npm run typecheck`, `npm run lint`, `npm run build`: passed.
- `npm test`: 27 of 27 passed, none skipped. One run failed first: the header art test in `check-appearance.mjs` waited a fixed 80 ms for three writes, too short on a busy computer. It now waits until they are written.
- `npm run format:check`: passed, after the spacing of one table was fixed in `.agents/skills/rift-records-docs/references/technical-docs.md`. That file was unformatted before this work and would have failed CI.
- The built check thread on a synthetic database: the file was locked during the check (`EPERM`) and free after the thread ended.
- One-off run with the real check thread on a synthetic database of 4000 matches: Repair and a merge left players, owners, counters and scores as they should be; a restore during the background check worked; the background check stamped a clean result and found a damaged database; the weekly copy of the damaged database was refused and the good one stayed.
- The program in a hidden window: the main pages opened without an error page, and patch labels read 26.x in the Match History groups and on an item page. No speed gain was measured.

Checked later on the running program:

- The built check thread read the real database (879 MB, read-only) in 2.3 s, found no problems and ended.
- Read-only counts on the real database: no participant row that the id alignment in Repair would change, and no Riot ID saved twice, so a merge has nothing to do there now.
- The account shown follows a changed `active_account` after the merge tool ran, without a reload. Done in a separate copy of the program with its own database.
- The client patch label reads 26.24. During a match with no hidden names, all ten players had their own key and the console showed no errors.

### Ponytail review of the whole diff

Verdict: ship. Must fix: none left. Skipped as cosmetic: `useLiveGame` returns an object with one value.

### Code review of this pass

Verdict: fine to commit, no critical findings. Fixed after it:

- `alignOwnerPuuids`: with the same Riot ID saved for two servers, "Repair" could give a game to the wrong account. The game's owner now decides. A new test failed before the fix.
- `startBackupSchedule`: after a background check that was not clean, no scheduled copies are taken until a check is clean again. Each would fail, every hour.
- `waitForBackups`: waits for the check first, then for the backup, which narrows the gap between them.
- `technical-documentation.md`: describes the full check of scheduled copies and the wait before a restore.

Found while checking the running program during a match: players whose name the game hides arrived with the Riot ID `#` and shared one key. The Live Game table warned about duplicate rows, and the recorded purchases of all such players were mixed. `normalizeLiveSnapshot` now drops the bare `#`, and one `livePlayerKey` replaces three copies. Recordings saved before this stay mixed.

Left as it is: a merge keeps the remaining account's rank and mastery even when the removed account's are newer. Refreshing the account corrects it.

### Open [TO VERIFY]

- **Folder change:** `changeDbFolder` waits for a click after the copy while recording still writes to the old file. Settings, live recordings and post-game data from that time stay in the old database. Needs a decision on stopping recording.
- **Restore during a scan:** a running Database Manager scan also holds the file, so a restore should fail with an error and reopen the original. Older than both audits, not reproduced.
- **Repair after a name change:** alignment goes by Riot ID, so games stored under an older name can still split off.
- **Quitting during the background check** may take until the check ends. Not measured.
- **Downloading for all accounts** uses one match history server per run. The effect on accounts from different regions is not known.
- **Downloader patch field** expects 16.23 while the rest of the program shows 26.23. Needs a decision.
- **Damage already done:** counters dropped by an earlier Repair, or account data lost in an earlier merge, are not brought back by these fixes.
- **Unchanged:** unread fields in `getChampionDetailStats`, the `.tier` style, and full minification stay as they are.
- **Needs a copy of the real database:** Repair and merge on real data.
- **Not measured:** real timings of start, closing, frames and memory.
- **Needs a match with hidden names:** the Live Game fix is covered by a test only.

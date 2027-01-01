# Changelog

## 1.3.18 (2026-12-30)

- Fixed a startup crash after installing Rift Records.

## 1.3.17 (2026-12-30)

- Maintenance update.

## 1.3.16 (2026-12-30)

- Ladder uploads use larger batches, retry temporary server errors, and group late timeline updates.
- Ladder skips server checks when there are no eligible uploads.
- Rune history shows the formatted patch number.
- Various fixes to match details, personal goals and shared match cards.

## 1.3.15 (2026-12-30)

- Faster startup and smoother match history.
- Match cards keep their state during pagination.
- Item purchase times and manual download status are more reliable.
- Records use eligible matches only.
- Ladder uploads use compressed batches and retry rejected matches individually.

## 1.3.14 (2026-12-28)

- Add notes and tags to matches, filter Match History by tag, and save named views of frequently used history filters.
- See the latest session on Home across saved accounts, with shared games counted once, and set personal goals for games played or won.
- Compare two patches or two saved accounts in Trends with shared filters and see how many games have a Rift Rating.
- Compare two pairs of completed items for one champion on the same patch. Games matching both builds are shown separately.
- Mayhem augment pairs count a game once when a visible saved account picked both augments.
- Jump to key events from Match Details and save a PNG match card with Riot IDs hidden.

## 1.3.13 (2026-12-28)

- Rift Records now saves Rift Ladder upload receipts and preserves them in exported backups.
- Runes now shows shard picks by slot, adds time filters and counts each saved account separately in shared matches.

## 1.3.12 (2026-12-28)

- Runes now shows your match history and performance by rune and setup, with filters for account, queue and patch.
- Shared games can send recorded item purchase times, skill order and raw match stats to Rift Ladder. A rejected stats payload no longer stops the rest of the batch.
- Tier lists and navigation respond faster, and more background work waits until League sessions finish.

## 1.3.11 (2026-12-27)

- Shared normal ARAM games now send recorded rune pages and stat shards to Rift Ladder for the Runes tier list and champion builds.
- Rift Records can fill in missing rune data for previously shared ARAM games when it becomes available.
- Live reports include a lobby ID so Rift Ladder counts players in the same game as one active match.

## 1.3.10 (2026-12-27)

- Last Game now shares its header and cards with Match Details. It adds a compact team preview, and both views use a smaller inline Rift Rating badge.
- Ranking now opens with the top three, sortable columns and a compact account panel. Players qualify after five games and earn placement bonuses for their first ten.
- Online Records adds account totals, win rate, play sessions, and the shortest and longest complete matches. Ties share places. Stats with missing telemetry are marked “Partial source.”
- Rift Ladder has more compact Champions and Augments views, a match list grouped by lobby, and player profiles with separate tabs for matches, champions and records.
- Live sharing respects hidden accounts, and ranking stats survive account ID changes.

## 1.3.9 (2026-12-27)

- Online Records now shows all five places on each card. Filter by category, see who holds the most records and compare new records with the previous results.
- Longest game now ranks five distinct matches and shows both teams. Biggest shutdown has been removed from Online Records.
- Hover over Rank thresholds in the sidebar to see the Rift Valor requirements for each rank.

## 1.3.8 (2026-12-26)

- Online Records now shows the same categories as Rift Ladder, with the top five players in each category and links to their matches.
- If you share games, Rift Records can fill in missing record stats for games you already uploaded. This does not change ranking points.
- Magic Lethality, Physical Vamp and Spell Vamp stay hidden in record lists until a positive value is recorded.

## 1.3.7 (2026-12-26)

- Live games on the ranking website now shows your game. Before, the app never sent it.
- Shared games now carry more stats, so the website's Records page can list damage types, pings, skillshots, shutdowns and more. Your highest champion stats in a game are sent for you only.

## 1.3.6 (2026-12-26)

- The online ranking now uses your Rift Rating: a win adds it to your RV, a loss takes what it missed to 100. A win always gives RV and a loss always costs RV.
- Your first 10 ranking games are placements and give up to 30 RV more each. In your first 20 games your League rank, the higher of Solo/Duo and Flex, changes each game by up to 20 RV.
- The Ranking page explains the new scoring and shows what your match points come from.
- The ranking website has a Live games page. If you share your games, it shows your name, champion and game time while you play ARAM Mayhem or ARAM. The app tells you before the first time, and you can stop it in Settings → General.

## 1.3.5 (2026-12-26)

- New Season Recap page: a month or a year of your games against the period before, with your longest win streak, best day, most played champions and personal bests.
- Champion pages show how everyone builds the champion: item order, skill order, items by enemy team and strong partners. A map shows where you die and kill, also in Trends.
- Comebacks and thrown leads (4,000 gold or more) are marked in Match History, have their own filters and a Personal Best record.
- Four weekly missions on Home and Achievements, with goals set from your own earlier weeks.
- Last Game shows which achievements the game moved and who killed you most. A game, a session or a recap can be copied as an image; other players' names stay hidden unless you turn them on.
- Friend pages compare your games with and without that friend, and regular groups have their own page.
- Live Game shows your shared history with people in the lobby, your latest games on the picked champion and, when the client provides them, the champions Mayhem offers you.
- Best Champions shows what the latest patch changed.
- Augments no longer show win rates, because Riot does not allow it. They show pick rates and what changes in your games instead, and Best Augments is now Most Picked.

## 1.3.4 (2026-12-25)

- Tier List is now its own group in the side menu, with Best Champions, Best Augments, Best Items and Best Runes. Mayhem Classic games no longer count in it.
- New Runes page with rune trees, open to everyone in modes that have runes.
- Champion pages show strong and weak matchups from all players in your saved games, and a role filter.
- The match page shows much more: surrenders, clips, trade offers, replay stats, each player's path, a chart for a stat you pick, damage and gold before each death, level times, used items and rune numbers.
- Live Game charts your stats over time and shows summoner spell changes.
- 30 new achievements and 24 new Personal Best records, with a new Abilities & teamwork group. Trends shows the most banned champions.
- Summoner's Rift lanes now come from the full match summary. Games you already have are corrected once, when the app first starts after the update.
- Calmer, more consistent look on every page, and a Retry button when a page fails to load its data.

## 1.3.3 (2026-12-24)

- The mode switch under the logo now has ARAM, Summoner's Rift, Ranked and Arena next to ARAM Mayhem and All matches. The whole app follows the mode you pick.
- Runes, augments, roles and CS show only in modes that have them.
- Exports leave games out only in ARAM Mayhem mode; every other mode saves all games.
- Deleted games no longer come back with an import, and rebuilt games get their rating again.
- Restoring a backup and moving the data folder are safer, and the League client is found more reliably.

## 1.3.2 (2026-12-24)

- Help, Others' picks, Masteries, Live Game without League open and three Tools pages now show more and use the space better. Masteries has a new tile view.
- With two saved accounts, games you played together now count for both, also after a rebuild and when one account is hidden.
- "Last Riot sync" now changes only after match history is downloaded, and blank answers from the League client no longer overwrite your account details.
- Filtered pages no longer show results from the previous filters, Masteries follows the selected queue, and missing figures show as dashes.
- Backups, imports, merges and repairs are safer and lighter on the app, and an export now says which games it left out.
- Games from your other regions can still be fetched.
- A game that a hidden account played in is no longer sent to the online ranking.
- Error reports remove more names and folder paths.
- Updated the underlying Electron and database components.

## 1.3.1 (2026-12-24)

- 30 new achievements, including new Objectives, Skill and Records groups.
- The fastest pentakill record now counts only five different champions killed.
- Shutdown markers on the match gold chart now show the right side.
- Wins vs losses on champion pages shows how many games each side is based on.

## 1.3.0 (2026-12-24)

- New online ranking for ARAM Mayhem and ARAM, ranked by Rift Valor, with online records. Sharing your games is off until you turn it on.
- New Tier list page built from your saved games, with champion search.
- New look in near-black violet, with more motion.
- Profile, champion and Challenges pages are redesigned: your most played champions and career leaders, wins against losses, and a detail panel for each challenge.
- The match page shows team objectives and bans, marks key moments on the gold chart, and shows the after-game data to everyone again.
- Many pages load faster.
- The app now reaches the League client even while its window is closed during a game.
- Fixed the fastest pentakill record, and patch numbers in the Downloader now read 26.x.

## 1.2.1 (2026-12-24)

- Light, dark or system theme, plus accent colour, list density, interface size and header art settings.
- Page headers show Runeterra landscapes, and the art picker has Places and Champions tabs with the full list.
- New Help page with answers about Rift Rating, your data and backups.
- Tools has a score simulator.
- Live Game shows your usual results on the champion, champion mastery, and skill and build order.
- More end-of-game stats are saved and shown on the match page.
- Backups are safer: a damaged database no longer replaces good weekly copies, and a failed restore no longer leaves the app without its database.
- Imports keep your favorites, and older exports no longer overwrite newer account data.
- Repair no longer splits one account into two, and merging accounts keeps your selected account and its data.
- Many pages load faster, and the daily database check runs in the background.
- Fixed the flat Rift Rating chart and day streaks in Trends, patch numbers that differed between pages, icons missing after a lost connection, and mixed-up players with hidden names in Live Game.

## 1.2.0 (2026-12-21)

- New look across the whole app: Geist font, a collapsible side rail with animations, larger icons and HD header splash art.
- The match page is rebuilt: one view at a time (summary, players, graphs, timeline and deaths, build, live game, vs my games), with two columns on wide windows.
- Short sentences sum up the verdict of a match and your deaths.
- Match cards expand into three columns: story and build, both teams with damage bars, and a compact score grid.
- Graphs have quick picks and a summary, and Timeline has Trends charts.
- New Masteries and Tools pages, and new hover cards.
- The "After the game" view now shows only in developer mode.

## 1.1.7 (2026-12-18)

- Hover a score to see each rating part (damage, KDA, gold and so on) against your other games on the same champion, per minute, heaviest part first.
- Vision and CS are now graded against your own team, so the rating is fairer in lopsided games.
- Exports are written to a temporary file first, so a failed export never leaves a half-written backup.
- The updater refuses a release that has no checksum, checks downloads after redirects and tells you where to download when it cannot update.
- Icon downloads follow redirects only between trusted hosts.
- Diagnostic reports are shorter and easier to read, and keep player names out.
- Fixed champion names missing on first load, table sorting, the Home period for item and friend stats, and win rate tile spacing.
- Page content keeps the same width when a page is too short to scroll, and Live Game ability names no longer split in the middle of a word.

## 1.1.6 (2026-12-17)

- Live Game shows percentages above 100% correctly.
- The notice about diagnostic reports now appears inside the app, and nothing is sent automatically until you answer it.
- Diagnostic reports no longer contain game IDs, folder paths, Riot IDs with spaces, icon download failures or Node deprecation warnings.

## 1.1.5 (2026-12-15)

- Last Game can compare you with all players on the same champion, with an "Only you" switch that covers all your visible accounts. It also shows a rating percentile tile and the score on hover.
- Importing a backup is much faster: unchanged data is skipped, timelines are written in batches, and only changed games are scored again. No repairs run after an import that changes nothing.
- Exports that keep the raw timeline are smaller, because they leave out the timeline frames and events.
- Colours now follow the theme across the app, including stat tiles, loss text, the rune bar and the ACE accent.
- Diagnostic reports: the app sends the author its versions, error logs, database size, the champion, mode, result and length of your last 10 games, and a random installation ID. No Riot IDs or player names. They are sent at start, after an error and with a button in Settings → Diagnostics, and are on by default; turn them off in Settings → Diagnostics.

## 1.1.4 (2026-12-15)

- Fixed the installed app showing "The database reader stopped" with empty Home, Your Profile, Match History and statistics pages in 1.1.3. Your saved matches were not affected.
- Tiles without a tier now use the violet accent.

## 1.1.3 (2026-12-14)

- New Last Game tab: the finished match in tabs, compared with your average; Live Game can switch to it when a match ends and opens by itself when one starts.
- See what killed you, in a single match and across your games.
- Faster: the database is read in the background, so the window no longer stalls, and pages you open again appear at once.
- Home shows your last session by mode or by day, with larger, easier to read text. Every mode now uses the violet accent.
- Your Profile is simpler and faster, and its panels follow the selected period and mode.
- Champions, Items and Augments: lists keep your place when you go back, filters can be cleared in one click, and load errors offer a retry.
- Champion pages follow the selected patch and period in the weekly chart, queues and keystones; items and augments in their lists open their own pages.
- Match History returns you to the match you opened and says when something could not be loaded; match details leave out Summoner's Rift statistics on the Howling Abyss.
- Sync carries on past a broken game and never stores a partial one; storage cannot be moved while the database is being written to.
- Repairing data can replace old zeroes with real values.

## 1.1.2 (2026-12-12)

- Rift Rating now scores how you played, without a win bonus and without performance tags; crowd control is weighed against what the champion usually does. Stored matches are scored again after the update.
- The score window is redesigned: the match's players, your place in the lobby, a comparison with the same champion and a scale for each part.
- Live Game is one screen instead of tabs: your full stats stay in their own column beside both teams, the lead chart and the live summary. Event feed and scouting open on demand.
- Live Game marks a new best for your champion and says when the game data cannot be read.
- After a match, and in match details, your stats show the values you ended the game with, with the peak where it was higher.
- Item value counts the full shop price of each item, not only its last combine step. Games recorded before this update keep their old values.
- A Live Game recording carries on after an app restart or a lost client connection, and reads the new turret names and the champion select bench.
- Home and Profile are easier to read, with card light, growing bars, a rating ring and record frames.
- Importing data, moving storage and swapping databases keep matches and timelines safer.
- Clearer labels and loading states; "Misc. Data" is now "Others' Picks".

## 1.1.1 (2026-12-09)

- Rift Rating scores matches on a 0–100 scale with a five-part breakdown and performance tags. Scoring is tuned separately for Mayhem, ARAM, Swiftplay, Summoner’s Rift, and Arena.
- Arena ratings account for placement and combat contribution. Victory, defeat, MVP, and ACE follow the same rules in match history and on the scoreboard.
- Scores on Home follow the selected match filters.
- Live Game has a redesigned overview, champion panel, team comparison, Game Flow, scouting, and data views. Game Flow shows gaps when a sample is missing.
- The database upgrade backs up existing matches before migration. Recalculating stored ratings shows progress in the Repair Center.
- Database Manager adds help for its panels, makes empty states clearer, and refreshes results more reliably after repairs.

## 1.1.0 (2026-12-05)

- New look: AMOLED black window, matte panels with square corners, IBM Plex Sans for text and IBM Plex Mono for numbers, one accent colour per mode
- New Appearance tab in Settings: AMOLED background, matte or glossy panels, animations
- Stats are coloured by how good they are (poor, good, great, elite) against your own games in each mode; gold with a shine only for top results and records
- Win rates are graded with the number of games in mind, so a short lucky run no longer shows as elite; the hover says how many games it rests on
- Trends, Items and Augments use the same colour scale as the rest of the app; averages that mix modes are no longer coloured
- Sidebar in groups (Play, Analytics, Social & progress) that can be collapsed, and a back button in the title bar
- Notification center and an indicator when the app is busy; games of a searched player who is one of your accounts are saved as your own
- Dates in English everywhere ("today", "3 days ago", "4 Dec"), and one number format with K only from 100 000
- Calmer screens: fewer competing colours in Trends, Match History, Records and Home; Records hides cards that make no sense in a mode
- Data Downloader in four numbered sections, with the chosen source described under its buttons
- Storage shows the main tables first, with the rest under "Show all tables"; account lists get a search field from 12 accounts
- Remakes show as "Remake" instead of a win or a loss
- The kill map shows the map the game was played on
- Fixed cut-off labels in Home, Your Profile, Match History and Records

## 1.0.4-b (2026-12-04)

- Removed the Sync & repair tab from Settings: downloads and repairs live in the Database Manager
- Backups in Settings keep export, import, folders and automatic backups; backing up, restoring, checking and comparing moved to the Database Manager
- Scanner fix hints now point to the Repair Center

## 1.0.4 (2026-12-04)

- New Database Manager tab in Settings: find stored games with missing data, repair them, download what is missing, check and compare backups, and see how big each table is
- Downloader: pick games by id, date, patch or queue, see the plan before starting, let Smart fill choose the best source for each game, run several steps in a row, continue after Stop, and copy a report without player names
- Scanner lists games with missing data and suggests a repair for each finding; Game Inspector shows everything stored for one game and can rebuild, download again or delete it
- Accounts panel: level, rank, champion mastery, challenges and honor for every saved account
- Static data panel: champion, item, augment, rune, spell and queue data, with the ids the app does not know yet
- Full match data is now downloaded for every queue, not only ARAM Mayhem
- New games show up in every view on their own, with a "New game added" notice
- The Check button in the title bar replaces Sync and page reload; right-click now offers copy and paste
- Backup and storage questions open inside the app instead of Windows dialogs, and the taskbar button flashes instead of the window jumping to the front
- Trends: new Augments tab, CC time, multikills, map sides and summoner spells; richer Over time chart, Recent form with 30 games, and Sessions with Recent, Best, Most games and Longest views
- Work in progress is now called Dev tab
- Fixed turret damage counted twice in the Trends economy panel
- Fixed the score breakdown tooltip being cut off at the bottom of the window
- "… ago" now counts from the end of a game, not its start
- Champions from the Jade mode now show their names, and runes use the newest game data
- Dropdown lists are no longer cut off by the panel they open in

## 1.0.3 (2026-12-02)

- Trends tab rebuilt: seven date ranges (7 days to all time), a fixed header with your key figures and how they changed against the previous period, and six tabs: Overview, Performance, Habits, When you play, History and Matchups
- Every Trends tab now follows the selected date range, including Matchups, gold-lead results and the hardest and easiest opponents
- New Recent form view: your last 20 games with champion, result, KDA and score, newest first
- Clearer charts and colours: win rate, score and KDA are graded on shared scales, with hover details almost everywhere
- Export and import no longer carry settings that belong to one computer, such as start with Windows
- Fixed the match list showing stale rows after switching back to date sorting
- Fixed shared games with a saved account being dropped during import

## 1.0.2-b (2026-11-28)

- Added an easter egg
- Fixed the right-click menu opening far from the cursor

## 1.0.2 (2026-11-28)

- Much faster export
- Faster import, especially when most games are already in your database
- New animated progress bar for export and import, with a percentage
- Fixed an export that could hang forever when the file could not be written

## 1.0.1 (2026-11-28)

- Fixed an "EPIPE: broken pipe" error window that could appear while the app was running
- Plain `.db` backups are no longer removed automatically
- A restore that fails now puts your current database back
- Restoring an older backup no longer overwrites the safety copy made just before it
- Unexpected errors are now written to the log files
- Diagnostics: "Last check" shows when a failed update check happened, and the Riot API is no longer reported as OK when the answer did not come from Riot
- Clearer message when no account is selected

## 1.0.0 (2026-11-27)

- First release under the new numbering, bringing together everything from the early builds
- Automatic match tracking from the League client, also from the system tray: ARAM Mayhem first, every other queue stored too
- Live Game tab: scoreboard, game flow charts, events, peak stats and scouting
- Match history grouped by day and session, with a page per match: items, augments, per-player stats, graphs and timeline
- Home, Your Profile, Champions, Items, Augments, Friends & Foes, Trends, Records, Achievements, Storage and Misc. Data
- Full match data for Mayhem and ARAM: skill and item order, per-player CS, gold and damage
- Separate scoring for ARAM, Summoner's Rift and Arena, with a breakdown on hover
- Several accounts: show, hide or merge them
- Your data stays on your computer: compressed automatic backups, export, import and folders of your choice
- Installer with updates from GitHub Releases, which can install on start but never during a game
- New Diagnostics page in Settings: versions, connections, database and folders, with a report to copy or export
- New log files in the program data folder, with tokens and player ids removed
- New What's new button in the top bar, and the update window lists every release you missed
- Faster item statistics, which no longer freeze the window for about a second
- Fixed the desktop shortcut losing its icon after an update

[Early builds changelog](CHANGELOG-EARLY.md)

<div align="center">

# Rift Records

**Your League of Legends match history, kept on your own computer.**

Dashboards for champions, items, augments, trends, records, Rift Rating scores, a Last Game comparison and live game data. ARAM Mayhem comes first, every other queue is tracked too.

[![Latest release](https://img.shields.io/github/v/release/dxmegg/Rift-Records?style=for-the-badge&labelColor=2E1065&color=7C3AED)](https://github.com/dxmegg/Rift-Records/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/dxmegg/Rift-Records/total?style=for-the-badge&labelColor=2E1065&color=9333EA)](https://github.com/dxmegg/Rift-Records/releases)
![Windows 10/11](https://img.shields.io/badge/Windows-10%2F11-6366F1?style=for-the-badge&labelColor=2E1065)
[![License](https://img.shields.io/github/license/dxmegg/Rift-Records?style=for-the-badge&labelColor=2E1065&color=C026D3)](LICENSE)

**[Download the latest release](https://github.com/dxmegg/Rift-Records/releases/latest)** · [Changelog](CHANGELOG.md)

</div>

---

## Recent Changes

**1.3.14**

- **(NEW)** Match notes, tags and named history views.
- **(NEW)** Personal goals and a Home session breakdown across saved accounts.
- **(NEW)** Patch, account and champion build comparisons.
- **(NEW)** Match timeline shortcuts and PNG export with Riot IDs hidden.
- **(FIXED)** Mayhem pairs count each game once when both augments came from the same saved account.

**1.3.13**

- **(NEW)** Rift Ladder upload receipts are saved locally and kept in backups.
- **(IMPROVED)** Runes adds time filters, shard breakdowns by slot and separate results for saved accounts in shared matches.

**1.3.12**

- **(NEW)** Personal rune history and performance by rune and setup.
- **(NEW)** Shared games can send item purchase times, skill order and raw match stats to Rift Ladder.
- **(IMPROVED)** Faster navigation and tier lists, with less background work during League sessions.

**1.3.11**

- **(NEW)** Shared ARAM rune setups power the Rift Ladder rune tier list and champion builds.
- **(IMPROVED)** Live Games counts unique lobbies.

**1.3.10**

- **(IMPROVED)** Last Game and Match Details share a match header and a compact rating badge. Last Game includes a team preview.
- **(IMPROVED)** A more compact online ranking, with a five-game entry threshold.
- **(NEW)** Account records and shortest and longest matches for complete lobbies.
- **(IMPROVED)** Easier browsing on Rift Ladder, from champions and augments to matches and player profiles.
- **(FIXED)** Hidden-account handling for live sharing and ranking history across account IDs.

## Features

|                                          |                                                                                                                                                             |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Automatic tracking**                   | detects the League client and stores games as you play, also from the system tray                                                                           |
| **Live Game**                            | your stats, both teams, lead charts, events and peak stats while a match is running                                                                         |
| **Last Game**                            | the finished match compared with your average or with all players on the same champion, an "Only you" switch, a rating percentile tile, and what killed you |
| **Match history**                        | grouped by day and session, with a detailed page per match (items, runes, augments, per-player stats)                                                       |
| **Champions, Items, Augments, Runes**    | win rates (pick rates for augments), KDA, damage, gold and detailed breakdowns                                                                              |
| **Match timeline**                       | gold and XP lead and a kill map for ARAM Mayhem games                                                                                                       |
| **Others' Picks**                        | what the other players in your games picked and built                                                                                                       |
| **Rift Rating**                          | 0–100 match scores weighted by play style, with a category breakdown, places in the lobby, rating percentile and MVP/ACE badges                             |
| **Your Profile, Friends & Foes, Trends** | habits, time-of-day patterns and who you play with                                                                                                          |
| **Season Recap**                         | a month or a year of your games: totals against the period before, longest win streak, best day, most played champions, best game and personal bests set    |
| **Personal Best**                        | your best single games                                                                                                                                      |
| **Tier List**                            | best champions, items and runes in tiers and the most picked augments, from every player in your saved games                                                |
| **Achievements**                         | tiers from Scrap to Ascendant                                                                                                                               |
| **Challenges**                           | the League client's challenges, kept for when the client is closed                                                                                          |
| **Appearance**                           | dark, light or system theme, accent colour, list density, interface size, splash art and header art                                                         |
| **Multiple accounts**                    | show, hide or merge them                                                                                                                                    |
| **Your data stays yours**                | local database, automatic backups, export and import                                                                                                        |
| **Diagnostics**                          | versions, connection states, database size and folders, with a report you can copy or export                                                                |
| **Updates**                              | checks GitHub Releases on start, can install automatically, with download progress                                                                          |

## Install

Windows 10/11 (64-bit). Download `Rift.Records.Setup.exe` from [Releases](https://github.com/dxmegg/Rift-Records/releases) and run it. It installs for the current user, no administrator rights needed. Coming from the portable version, your history is picked up automatically. After the first install the app updates itself from GitHub Releases.

### If the app does not start

The executable is not signed by a trusted certificate authority, so Windows may treat a fresh download with suspicion:

- If a blue "Windows protected your PC" screen appears, click **More info → Run anyway**.
- If nothing happens at all, right-click the setup file → **Properties** → tick **Unblock** → OK, then run it again. Also check Windows Security → Protection history, in case antivirus quarantined it.
- If the app opens an error window, or `%APPDATA%\rift-records\startup.log` exists, include that text in your report.
- If the app starts but something misbehaves, the log files next to `startup.log`, in the `logs` folder (`errors.log` first), say what happened. Settings → Diagnostics opens it.

## Data and network

Match history is stored in `%APPDATA%\rift-records`; the database and backup folders can be changed in Settings. Uninstalling keeps your data unless you choose to delete it. There is no Rift Records account. The app talks to the League client, the Riot Games API (through a small proxy that holds the API key), Data Dragon, CommunityDragon, the League of Legends wiki and Riot's Universe site (game art), the Rift Ladder server (the online ranking pages, and uploads if you agree) and GitHub (update checks).

### Online ranking

If you agree when the app asks, or turn it on in Settings → General, each ARAM Mayhem and ARAM game you play from then on is sent to the public [Rift Ladder ranking](https://rift-ladder.pages.dev/#ranking). A sent game holds the Riot IDs, player IDs and stats of all ten players. While you are in such a game, the ranking's Live games page also shows your name, champion and game time. Nothing is sent before you agree, and earlier games are never sent. Turning it off stops new uploads; games already sent stay. See the ranking's [privacy page](https://rift-ladder.pages.dev/#privacy).

### Diagnostic reports

Rift Records sends a diagnostic report to its author, through the same proxy, at start, after an error and when you press the button in Settings → Diagnostics. A report holds the app, Windows, Electron and League client versions, recent error, app, network and performance logs, the database size, the number of games, the champion, mode, result and length of your last 10 games, and a random installation ID. It never holds Riot IDs or player names. Reports are on by default, but nothing is sent automatically until you answer the notice the app shows about them; turn them off in that notice or in Settings → Diagnostics.

## Development

```
npm install
npm run dev       # Start the application in development mode
npm run dist      # Build the Windows installer (dist/Rift Records Setup.exe)
```

## Legal

Rift Records was created under Riot Games' ["Legal Jibber Jabber" policy](https://www.riotgames.com/en/legal) using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.

Rift Records isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

## License

[MIT](LICENSE)

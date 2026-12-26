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

**1.3.8**

- **(IMPROVED)** Online Records matches Rift Ladder and fills in missing stats for games you shared
- **(CHANGED)** Three rarely used stats appear in record lists only when they have a positive value

**1.3.7**

- **(IMPROVED)** Far more records on the ranking website
- **(FIXED)** Live games now appear on the ranking website

**1.3.6**

- **(CHANGED)** Online ranking points come from your Rift Rating, with placements and your League rank in the first games
- **(NEW)** Live games page on the ranking website for players who share their games

**1.3.5**

- **(NEW)** Season Recap, weekly missions, comebacks and thrown leads, kill and death maps, group pages, copy as image
- **(NEW)** Build order, items by enemy team and strong partners on champion pages; patch changes in Best Champions
- **(IMPROVED)** Last Game, friend pages and Live Game show more of your own history
- **(REMOVED)** Augment win rates, which Riot does not allow; pick rates take their place

**1.3.4**

- **(NEW)** Tier List group with champions, augments, items and runes; Runes page
- **(NEW)** 30 achievements, 24 Personal Best records, champion matchups and role filter
- **(IMPROVED)** Far more data on the match page and in Live Game; correct Summoner's Rift lanes
- **(CHANGED)** Calmer, more consistent look on every page
- Various small fixes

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
| **Season Recap**                         | a month or a year of your games: totals against the period before, longest win streak, best day, most played champions, best game and personal bests set                                  |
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

# Rift Records

A Windows desktop app that keeps your League of Legends match history on your own computer and turns it into dashboards: champions, items, augments, trends, records and live game data. ARAM Mayhem comes first, every other queue is tracked too.

**[Download the latest release](https://github.com/dxmegg/Rift-Records/releases/latest)** · [Changelog](CHANGELOG.md)

## Recent Changes

**1.1.1**

- **(NEW)** Rift Rating with 0–100 scores, a five-part breakdown, and performance tags.
- **(IMPROVED)** Arena ratings account for placement and combat contribution, with consistent results and badges across views.
- **(IMPROVED)** Redesigned Live Game views, with visible gaps when Game Flow samples are missing.
- **(IMPROVED)** Database backup before migration, progress during rating recalculation, and clearer Database Manager panels.
- Various small fixes


**1.1.0**

- **(NEW)** New look: AMOLED black, matte square panels, IBM Plex fonts, and an Appearance tab in Settings
- **(NEW)** Stats coloured by how good they are against your own games in each mode; gold only for top results and records
- **(NEW)** Collapsible sidebar in groups, a back button and a notification center
- **(IMPROVED)** Calmer Trends, Match History, Records and Home; Data Downloader and Storage easier to read
- **(CHANGED)** Dates and numbers in one English format; remakes show as "Remake"
- Various small fixes

**1.0.4-b**

- **(REMOVED)** Sync & repair tab in Settings: downloads and repairs are in the Database Manager
- **(CHANGED)** Backups in Settings keeps export, import, folders and automatic backups; the rest moved to the Database Manager
- Various small fixes

**1.0.4**

- **(NEW)** Database Manager in Settings: scan for missing data, repair, download, check backups and table sizes
- **(NEW)** Accounts and Static data panels: rank, mastery, challenges and honor for every saved account
- **(NEW)** Full match data for every queue, and new games appear in every view on their own
- **(IMPROVED)** Trends: Augments tab, CC time, multikills, map sides, summoner spells and richer charts
- **(CHANGED)** Check button in the title bar replaces Sync; questions open inside the app instead of Windows dialogs
- Various small fixes

**1.0.3**

- **(NEW)** Trends tab rebuilt: seven date ranges, a fixed header with period-over-period changes, and six tabs (Overview, Performance, Habits, When you play, History, Matchups)
- **(NEW)** Recent form: your last 20 games at a glance
- **(IMPROVED)** Everything in Trends follows the selected date range, with graded colours and hover details
- **(CHANGED)** Export and import leave computer-specific settings out
- Various small fixes

Full history: [CHANGELOG.md](CHANGELOG.md) · [Early builds changelog](CHANGELOG-EARLY.md)

## Screenshots

![Home dashboard](docs/screenshots/home.png)

|                                                  |                                            |
| ------------------------------------------------ | ------------------------------------------ |
| ![Match history](docs/screenshots/match-history.png) | ![Champions](docs/screenshots/champions.png) |
| ![Augments](docs/screenshots/augments.png)       | ![Trends](docs/screenshots/trends.png)     |

## Features

- **Automatic tracking**: detects the League client and stores games as you play, also from the system tray
- **Live Game**: scoreboard, game flow charts, events and peak stats while a match is running
- **Match history**: grouped by day and session, with a detailed page per match (items, runes, augments, per-player stats)
- **Champions, Items, Augments**: win rates, KDA, damage, gold, multikills and detailed breakdowns
- **Match timeline**: gold and XP lead and a kill map for ARAM Mayhem games
- **Misc. Data**: what the other players in your games picked and built
- **Rift Rating**: 0–100 match scores weighted by play style, with a category breakdown, places in the lobby, and MVP/ACE badges
- **Your Profile, Friends & Foes, Trends, Records**: habits, time-of-day patterns, who you play with and your best games
- **Achievements**: tiers from Iron to Challenger
- **Multiple accounts**: show, hide or merge them
- **Your data stays yours**: local database, automatic backups, export and import
- **Diagnostics**: versions, connection states, database size and folders, with a report you can copy or export
- **Updates**: checks GitHub Releases on start, can install automatically, with download progress

## Install

Windows 10/11 (64-bit). Download `Rift.Records.Setup.exe` from [Releases](https://github.com/dxmegg/Rift-Records/releases) and run it. It installs for the current user, no administrator rights needed. Coming from the portable version, your history is picked up automatically.

### If the app does not start

The executable is not signed by a trusted certificate authority, so Windows may treat a fresh download with suspicion:

- If a blue "Windows protected your PC" screen appears, click **More info → Run anyway**.
- If nothing happens at all, right-click the setup file → **Properties** → tick **Unblock** → OK, then run it again. Also check Windows Security → Protection history, in case antivirus quarantined it.
- If the app opens an error window, or `%APPDATA%\rift-records\startup.log` exists, include that text in your report.
- If the app starts but something misbehaves, the log files next to `startup.log`, in the `logs` folder (`errors.log` first), say what happened. Settings → Diagnostics opens it.

## Data and network

Match history is stored in `%APPDATA%\rift-records`; the database and backup folders can be changed in Settings. Uninstalling keeps your data unless you choose to delete it. There is no Rift Records account. The app talks to the League client, the Riot Games API (through a small proxy that holds the API key), Data Dragon and CommunityDragon (game art) and GitHub (update checks).

## Development

```
npm install
npm run rebuild   # Rebuild native modules for Electron
npm run dev       # Start the application in development mode
npm run dist      # Build the Windows installer (dist/Rift Records Setup.exe)
```

## Legal

Rift Records was created under Riot Games' ["Legal Jibber Jabber" policy](https://www.riotgames.com/en/legal) using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.

Rift Records isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

## License

[MIT](LICENSE)

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Electron desktop app for Windows.

## Users

The owner and players like them: League of Legends players whose main mode is ARAM Mayhem. Someone new should still be able to find their way.

They open the app:

- after a game, to see how it went;
- before and during a game, on Live Game;
- to analyse what works and follow progress;
- to browse their archive and records.

## Product Purpose

Keep a player's League of Legends match history on their own computer and turn it into statistics: champions, items, augments, trends, records and live game data.

## Positioning

ARAM Mayhem comes first. Every other queue is tracked too.

## Capabilities and Constraints

- Detects the League client and records games, also from the system tray.
- Match History and Match Details, Rift Rating (0–100), Trends, Season Recap, Personal Best and Achievements use the local archive.
- Live Game follows the active League client. Last Game opens the most recent saved match in the selected account and match scope. Tier List summarizes picks and performance from saved games. The Leaderboards group opens the online Rift Ladder Ranking and Records.
- The interface is in English. Polish is a goal and is not built yet.

## Brand Commitments

- Name: Rift Records.
- The visual system is documented in `DESIGN.md`.

## Product Principles

1. **ARAM Mayhem first.** When modes compete for space or priority, Mayhem wins.
2. **Never guess.** Missing data is shown as missing, never as zero or an estimate. Small samples are treated as such.
3. **Nothing is lost.** Saved matches are not deleted or overwritten without consent.

## Accessibility & Inclusion

Appearance supports Dark, Light and System themes, interface zoom and list density. The Animations switch and the system's reduced-motion setting limit decorative motion.

---
name: Rift Records
description: A solid, matte-black desktop archive of your League of Legends games.
colors:
  amoled-black: "#030303"
  sidebar-black: "#070607"
  graphite-black: "#0a0a0a"
  card: "#111111"
  card-hover: "#161616"
  card-active: "#1c1c1c"
  seam: "#262626"
  seam-hover: "#454545"
  ink-bright: "#f4f4f5"
  ink: "#a1a1aa"
  ink-muted: "#85858b"
  ink-disabled: "#71717a"
  button-white: "rgba(255, 255, 255, 0.92)"
  on-button-white: "#0f1219"
  accent-all: "#d4d4d8"
  accent-all-light: "#f4f4f5"
  accent-mayhem: "#8b5cf6"
  accent-mayhem-light: "#c084fc"
  accent-aram: "#38bdf8"
  accent-aram-light: "#22d3ee"
  accent-sr: "#14b8a6"
  accent-sr-light: "#2dd4bf"
  accent-arena: "#f97316"
  accent-arena-light: "#fb923c"
  victory-green: "#2f9e6a"
  defeat-red: "#cc4a55"
  defeat-red-text: "#e05a66"
  prestige-gold: "#e6bc63"
  assist-blue: "#4db8ff"
  quality-poor: "#f05252"
  quality-good: "#4ade80"
  quality-great: "#60a5fa"
  quality-elite: "#ff8a3d"
typography:
  display:
    fontFamily: "Chakra Petch, Segoe UI, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1
  headline:
    fontFamily: "Chakra Petch, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1
  title:
    fontFamily: "Chakra Petch, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "IBM Plex Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  numeric:
    fontFamily: "IBM Plex Mono, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 500
  label:
    fontFamily: "IBM Plex Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.08em"
rounded:
  item: "3px"
  pill: "3px"
  button: "4px"
  tile: "4px"
  card: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  gap: "14px"
  panel: "16px"
components:
  button-primary:
    backgroundColor: "{colors.button-white}"
    textColor: "{colors.on-button-white}"
    typography: "{typography.body}"
    rounded: "{rounded.button}"
    padding: "8px 16px"
  button-secondary:
    backgroundColor: "{colors.card-active}"
    textColor: "{colors.ink-bright}"
    rounded: "{rounded.button}"
    padding: "8px 16px"
  chip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  chip-active:
    backgroundColor: "{colors.card-active}"
    textColor: "{colors.ink-bright}"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink-bright}"
    rounded: "{rounded.button}"
    padding: "6px 12px"
  panel:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    padding: "{spacing.panel}"
  tile:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.tile}"
    padding: "{spacing.md}"
  nav-item:
    textColor: "{colors.ink}"
    rounded: "{rounded.item}"
    padding: "8px 10px"
  nav-item-active:
    backgroundColor: "{colors.card-active}"
    textColor: "{colors.accent-mayhem-light}"
---

# Design System: Rift Records

> **Source of truth.** This file describes the look approved on the design mock-up (pattern "hybrid", AMOLED background, matte). The code does not fully match it yet; the differences are listed at the end under "Current code differs". New work follows this file, and old screens move over when they are reworked.

## Overview

**Creative North Star: "The Obsidian Archive"**

Rift Records is an archive cut from obsidian: hard, solid and matte black, with colour that shows only where light catches an edge. It is a dashboard, an archive and a repository at once: every game, score and record kept in one durable store, with the numbers that matter lit like a trophy. There is no parchment, no ornament and no glass.

The mood is dark and tournament-like. The window is AMOLED black, panels are near-black slabs with square corners and hard hairline edges, and colour is earned: green and red for good and bad, gold for prestige, the mode accent for where you are. Everything else is neutral ink on black stone. It is a desktop tool used between games, so it favours scanning over decoration, with enough breathing room that dense data stays readable.

Controls are solid and material, precise and compact, with the bearing of a game client through a technical display face, hard edges and small uppercase labels. It borrows the _genre_ of a game client, never Riot's assets, logos or brand marks. Surfaces are matte by default; a glossy look is a user option layered on top.

**Key Characteristics:**

- AMOLED black window (#030303); panels a step lighter, tinted faintly by the mode.
- Square, hard corners: 3–6px, never soft.
- Solid, matte surfaces: no glass, blur, glow or shadow; depth from tone and hairline seams.
- Colour as meaning: a rarity-style quality ladder for stats, animated gold for prestige.
- IBM Plex Sans for reading, IBM Plex Mono for data, Chakra Petch for headings and hero values.

## Colors

Black stone, one accent per mode, and a small, fixed set of meaning colours.

### Primary

The **mode accent** marks where you are: the active navigation item, panel headings, the sorted table column, focus rings, active filters. Each mode has an accent and a light step; panel headings and the active nav item use the light step.

| Mode            | Accent                 | Light step                   |
| --------------- | ---------------------- | ---------------------------- |
| ALL             | {colors.accent-all}    | {colors.accent-all-light}    |
| Mayhem          | {colors.accent-mayhem} | {colors.accent-mayhem-light} |
| ARAM            | {colors.accent-aram}   | {colors.accent-aram-light}   |
| Summoner's Rift | {colors.accent-sr}     | {colors.accent-sr-light}     |
| Arena           | {colors.accent-arena}  | {colors.accent-arena-light}  |

### Neutral

- **AMOLED Black** ({colors.amoled-black}): the window. **Sidebar Black** ({colors.sidebar-black}): the sidebar, a hair lighter. With the Settings switch "AMOLED background" off, both become **Graphite Black** ({colors.graphite-black}).
- **Card tones** for panels and tiles: rest, hover, active. The frontmatter holds the ALL-mode values; other modes take a faint tint of their accent:

| Mode            | Card          | Hover               | Active               | Seam          | Seam hover          |
| --------------- | ------------- | ------------------- | -------------------- | ------------- | ------------------- |
| ALL             | {colors.card} | {colors.card-hover} | {colors.card-active} | {colors.seam} | {colors.seam-hover} |
| Mayhem          | #100e14       | #15121a             | #1b1721              | #262428       | #444248             |
| ARAM            | #0e1114       | #12161a             | #171d21              | #242728       | #424548             |
| Summoner's Rift | #0e1411       | #121a16             | #17211d              | #242827       | #424845             |
| Arena           | #14100e       | #1a1512             | #211b17              | #282624       | #484442             |

- **Ink:** **Ink Bright** ({colors.ink-bright}) for values and headings of pages, **Ink** ({colors.ink}) for body text, **Ink Muted** ({colors.ink-muted}) for captions and table headers, **Ink Disabled** ({colors.ink-disabled}), for disabled controls only: it sits near 4:1 on a card, below the 4.5:1 that readable text needs. All neutral; no warm or tinted greys.
- **Button White** ({colors.button-white}) with **On Button White** ({colors.on-button-white}): the primary button in every mode.

### Quality ladder

Stat values are coloured by how good they are, like item rarity in games: each step up is rarer.

| Step     | Meaning                                                           | Colour                                                     |
| -------- | ----------------------------------------------------------------- | ---------------------------------------------------------- |
| q1       | poor                                                              | **Quality Poor** ({colors.quality-poor})                   |
| q2       | average                                                           | Ink, no colour                                             |
| q3       | good                                                              | **Quality Good** ({colors.quality-good})                   |
| q4       | great                                                             | **Quality Great** ({colors.quality-great})                 |
| q5       | elite                                                             | **Quality Elite** ({colors.quality-elite})                 |
| prestige | perfect or near-perfect: 90–100% rates, very high KDA, score 9–10 | **Prestige Gold** ({colors.prestige-gold}), animated shine |

Thresholds per stat and per mode live in code. The ladder is colour only, by the owner's choice (no extra marks for colour-blind users). q5 sits close to the Arena accent; the overlap is accepted (owner's decision). Colour only the key values of a panel (two to four), not every number.

### Semantic

- **Victory Green** ({colors.victory-green}) and **Defeat Red** ({colors.defeat-red}): game results. Also the faint row tint and the champion icon frame by result. A remake is neither and stays in neutral ink. Small text in the loss colour uses **Defeat Red Text** ({colors.defeat-red-text}): Defeat Red is 4.2:1 on a card, below 4.5:1, so it stays for fills, bars and frames only.
- **Assist Blue** ({colors.assist-blue}): assists and team figures.
- Chart series colours (`--theme-violet`, `--theme-orange`, `--theme-yellow`, `--theme-sky`, `--theme-blue`, `--theme-teal`, `--theme-orange-dark`, `--theme-brown` in `global.css`) are for chart series only.

### Named Rules

**The One Accent Rule.** A screen carries one mode accent. Gold, green and red are not accents; they are meanings.

**The Meaning Colour Rule.** Red and green mean bad and good: a lost game, a poor stat; a won game, a good stat. Game results use the deeper pair, the quality ladder the brighter pair. Never use them for decoration, buttons or headings.

**The Prestige Rule.** Gold means prestige and nothing else: records and perfect results. Sorting, focus and selection use the mode accent, never gold.

**The Chrome Is Ink Rule.** Chart series colours never appear on borders, buttons or navigation.

## Typography

**Display Font:** Chakra Petch (500/600/700, bundled), for page titles, panel headings and hero values.
**Body Font:** IBM Plex Sans (400/500/600, bundled), for all running text, labels and table text.
**Numeric Font:** IBM Plex Mono (to be bundled), for numbers in tables, tiles and lists.

**Character:** one family for reading and data (Plex Sans and Plex Mono share a skeleton), and one squared, technical face for headings and the few big numbers that lead a screen.

### Hierarchy

Seven sizes only: 11, 12, 13, 15, 20, 28, 34px.

- **Display** (700, 34px, line-height 1): the hero value of a screen (score, win rate on Home). Chakra Petch.
- **Headline** (700, 28px, line-height 1): page titles. Chakra Petch.
- **Title** (600, 15px): panel and tile headings, in the mode's light step. 20px for section headings inside a page.
- **Body** (400, 13px, line-height 1.45): running text, list rows. 12px for secondary text.
- **Numeric** (500, 13px): numbers in tables, tiles and lists. Plex Mono.
- **Label** (600, 11px, uppercase, 0.08em tracking): group headings, filter chips, table headers.

### Named Rules

**The Two Numbers Rule.** Hero values (one or two per screen, 28–34px) are Chakra Petch. Every other number is IBM Plex Mono, right-aligned in columns.

**The Neutral Page Heading Rule.** Page titles are neutral ink; panel headings take the mode's light step. Values carry meaning colours; headings never do.

## Layout

A full-height desktop window: a collapsible left sidebar (navigation grouped under uppercase labels) and a top bar with a back arrow, then a scrolling content area. Home stays a dashboard of panels and tiles. Matches are grouped by day.

Spacing follows a 4px base with roomy panels: panel padding 16px, gaps between panels 14px, tile padding 12px, list rows padded 6px. Where in doubt, add space between groups rather than shrinking text. There are no breakpoints beyond window resizing; the sidebar collapses to icons by user choice.

### Motion

Motion only when layout changes: the sidebar collapsing (200ms), a panel opening, a menu or drawer sliding in or out. Hover gets one short colour transition (about 80ms, background and border only) so states do not jump; nothing moves or scales on hover. The decorative exceptions are the prestige shine and the in-game dot beside Live game in the sidebar, which pulses while a game is running.

A Settings switch **"Animations"** (on by default) turns all of it off: layout changes snap, the prestige shine becomes static. The app also follows the system's reduced-motion setting.

## Elevation & Depth

**Flat and matte.** Depth comes only from tone (window → sidebar → card → hover → active) and 1px hairline seams. No shadows, no glow, no blur, no light sheen.

A **Matte / Glossy** switch in Settings, **matte by default**. Glossy turns on the whole set at once: translucent cards with backdrop blur, a lit top edge, soft panel shadows (`0 1px 3px rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)`) and the accent glow on the active item and on hover. Glossy is a theme layer, never built into a component; every component is designed matte first.

### Named Rules

**The Solid Material Rule.** Surfaces are matte and opaque, like stone. No blur, glass, shadow or glow in the matte look. The single exception is the prestige shine on gold values.

## Shapes

Square and hard. Radii: 3px on list items, navigation items, pills and chips; 4px on buttons, inputs and tiles; 6px on panels. Nothing rounder, except avatars and dots. Borders are 1px hairlines in the seam colour.

No angular cuts (bevelled corners) and no coloured 3px top edges; both were rejected on the mock-up.

## Components

Solid, precise and compact: small controls, hard edges, uppercase labels, no ornament.

### Buttons

- **Primary:** Button White fill with dark text, in every mode; 4px corners, 8px × 16px padding, 13px medium. Hover: full white. The accent never fills a button: on light accents (ALL, ARAM) white text would be unreadable.
- **Secondary:** the active card tone with bright ink; hover one tone lighter.
- **Ghost:** no fill; hover takes the hover card tone.
- **Focus:** a 2px ring in the mode accent, offset 2px from the button so it stays visible on the white fill; at least 3:1 against the background. Disabled: Ink Disabled text, no fill change.

### Chips (filters)

- **Style:** 3px corners, card fill, 1px seam, Ink text, 11px uppercase label.
- **State:** active takes the active card tone, the hover seam and bright ink.

### Panels and tiles

- **Corners:** panels 6px, tiles 4px.
- **Background:** the mode's card tone on the black window; hover moves one tone up.
- **Border:** 1px seam; hover seam on hover.
- **Heading:** Chakra Petch 15px in the mode's light step, no bar or line beside it.
- **Padding:** panels 16px, tiles 12px.

### Inputs / Fields

- **Style:** 4px corners, card fill, 1px seam, bright ink text, 6px × 12px padding. Selects carry an inline chevron.
- **Focus:** the border takes the mode accent; no glow.

### Navigation (sidebar)

- **Style:** Sidebar Black background, 13px medium items with 15px icons, 3px corners, grouped under 11px uppercase labels.
- **Default:** Ink text, icon at 70%. **Hover:** hover card tone, bright ink.
- **Active:** the active card tone, a 1px inset ring in the hover seam, text and icon in the mode's light step.
- **Collapsed:** icons only; the width change animates (layout motion).
- **In game:** a small dot in the mode accent beside Live game pulses while a game is running; collapsed, it sits on the icon's corner.

### Tables

Right-aligned numeric columns in Plex Mono, left-aligned first column, 11px uppercase headers in Ink Muted, the sorted header in the mode accent, 1px row seams, hover row in the hover card tone. Match rows take a faint tint by result.

### Data marks

- **Change pill:** a 3px-corner pill beside a value with the change against the previous period (+/−), coloured by the quality meaning.
- **Percentage bars:** a thin bar beside a percentage, filled to the value.
- **Recent form:** the last 10 games as small win/loss marks in a page header.
- **Insight cards:** short text cards stating one takeaway from the data.
- **Result frame:** the champion icon framed in the win or loss colour.
- **Prestige value:** gold text with a slow light sweep across it (about 1.2s, repeating every few seconds); static faint glow when animations are off.

## Do's and Don'ts

### Do:

- **Do** use the AMOLED black window (#030303) and the mode's card tone with a 1px seam for every panel.
- **Do** keep corners square: 3px items, 4px buttons and tiles, 6px panels.
- **Do** make the primary button white with dark text in every mode.
- **Do** colour two to four key values per panel with the quality ladder, and give perfect results animated gold.
- **Do** set numbers in IBM Plex Mono, right-aligned; hero values in Chakra Petch.
- **Do** mark sorting, focus and selection with the mode accent.
- **Do** animate only layout changes, the prestige shine, the in-game dot and the 80ms hover colour change, and respect the Animations switch.
- **Do** keep a visible keyboard focus ring on every interactive element.

### Don't:

- **Don't** add shadows, glow, glass or blur to the matte look; glossy is a separate layer.
- **Don't** round corners beyond 6px, and don't use bevelled corners or coloured top edges.
- **Don't** fill buttons with the mode accent.
- **Don't** use gold for anything but prestige, or red and green for anything but bad and good.
- **Don't** use warm or tinted greys for text, or Ink Disabled for anything but disabled controls.
- **Don't** show a remake as a win or a loss.
- **Don't** use Riot's logos, artwork or brand marks as decoration; borrow the game-client genre, not its assets.
- **Don't** put chart series colours on chrome.

## Current code differs

Until the colour and look revision lands, the code still has: a red-cast background (`#0d080c`) and warm ink; a crimson accent (`#d22b47`) in the default look; glass cards with blur, lit edges, drop shadows and accent glow; 8–16px rounded corners; bevelled `.bevel-*` utilities and 3px coloured tile tops; the system UI face for body text and tabular figures instead of Plex Mono; gold on sorted columns and input focus; inputs in old blue-grey `lol-*` colours. Do not copy these into new work. Region themes are deferred to future plans.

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
  victory-green: "#2f9e6a"
  defeat-red: "#cc4a55"
  defeat-red-text: "#e05a66"
  prestige-gold: "#e6bc63"
  assist-blue: "#4db8ff"
  warning-yellow: "#facc15"
  quality-poor: "#f05252"
  quality-good: "#4ade80"
  quality-great: "#60a5fa"
  quality-elite: "#ff8a3d"
typography:
  display:
    fontFamily: "Chakra Petch, Rajdhani, Segoe UI, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1
  headline:
    fontFamily: "Chakra Petch, Rajdhani, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1
  title:
    fontFamily: "Chakra Petch, Rajdhani, Segoe UI, system-ui, sans-serif"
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
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "4px 10px"
  chip-active:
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
    rounded: "{rounded.card}"
    padding: "{spacing.panel}"
  nav-item:
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "8px 10px"
  nav-item-active:
    backgroundColor: "{colors.card-active}"
    textColor: "{colors.accent-mayhem-light}"
---

# Design System: Rift Records

> **Source of truth.** This file documents the current implementation of the Obsidian Archive design approved in the hybrid mock-up. Use it when extending the interface and update it when shared design patterns change.

## Overview

**Creative North Star: "The Obsidian Archive"**

Rift Records is an archive cut from obsidian: hard, solid and matte black, with colour that shows only where light catches an edge. It is a dashboard, an archive and a repository at once: every game, score and record kept in one durable store, with the numbers that matter lit like a trophy. There is no parchment, no ornament and no glass.

The mood is dark and tournament-like. The window is AMOLED black, panels are near-black slabs with square corners and hard hairline edges, and colour is earned: green and red for good and bad, gold for prestige, the mode accent for where you are. Everything else is neutral ink on black stone. It is a desktop tool used between games, so it favours scanning over decoration, with enough breathing room that dense data stays readable.

Controls are solid and material, precise and compact, with the bearing of a game client through a technical display face, hard edges and small uppercase labels. It borrows the _genre_ of a game client, never Riot's assets, logos or brand marks. Surfaces are matte by default; a glossy look is a user option layered on top.

**Key Characteristics:**

- AMOLED black window (#030303); panels a step lighter, tinted faintly by the mode.
- Small 3–6px corner radii on the main surfaces and controls, with round controls in the top bar.
- Solid, matte surfaces: no glass, blur, glow or shadow; depth from tone and hairline seams.
- Colour as meaning: a rarity-style quality ladder for stats, animated gold for prestige.
- IBM Plex Sans for reading, IBM Plex Mono for data, Chakra Petch for headings and hero values.

## Colors

Black stone, one accent per mode, and a small, fixed set of meaning colours.

### Primary

The **mode accent** marks the active mode, active navigation, panel headings, the sorted table column, focus rings and active filters. The global switch offers Mayhem by default and All when **All matches mode** is enabled in Settings. Panel headings and the active sidebar item use the light step.

| Mode   | Accent                 | Light step                   |
| ------ | ---------------------- | ---------------------------- |
| Mayhem | {colors.accent-mayhem} | {colors.accent-mayhem-light} |
| All    | {colors.accent-all}    | {colors.accent-all-light}    |

### Neutral

- **AMOLED Black** ({colors.amoled-black}): the window. **Sidebar Black** ({colors.sidebar-black}): the sidebar, a hair lighter. With the Settings switch "AMOLED background" off, both become **Graphite Black** ({colors.graphite-black}).
- **Card tones** cover the default, hover and active states. The frontmatter holds the All values. Mayhem uses the tinted values below.

| Mode   | Card          | Hover               | Active               | Seam          | Seam hover          |
| ------ | ------------- | ------------------- | -------------------- | ------------- | ------------------- |
| ALL    | {colors.card} | {colors.card-hover} | {colors.card-active} | {colors.seam} | {colors.seam-hover} |
| Mayhem | #100e14       | #15121a             | #1b1721              | #262428       | #444248             |

- **Ink:** **Ink Bright** ({colors.ink-bright}) for values and headings of pages, **Ink** ({colors.ink}) for body text, **Ink Muted** ({colors.ink-muted}) for captions and table headers, **Ink Disabled** ({colors.ink-disabled}), for disabled controls only: it sits near 4:1 on a card, below the 4.5:1 that readable text needs. All neutral; no warm or tinted greys.
- **Button White** ({colors.button-white}) with **On Button White** ({colors.on-button-white}): the primary button in every mode.

### Quality ladder

Stat values are coloured by how good they are, like item rarity in games: each step up is rarer.

| Step     | Meaning                                        | Colour                                                     |
| -------- | ---------------------------------------------- | ---------------------------------------------------------- |
| q1       | poor                                           | **Quality Poor** ({colors.quality-poor})                   |
| q2       | average                                        | Ink, no colour                                             |
| q3       | good                                           | **Quality Good** ({colors.quality-good})                   |
| q4       | great                                          | **Quality Great** ({colors.quality-great})                 |
| q5       | elite                                          | **Quality Elite** ({colors.quality-elite})                 |
| prestige | top tier for the stat, or a Rift Rating of 100 | **Prestige Gold** ({colors.prestige-gold}), animated shine |

The thresholds in `lib/quality.ts` use the owner's per-mode distribution for KDA and damage per minute (bottom 20% poor, top 10% elite, top 3% prestige). Mayhem win rate has its own thresholds. Rift Rating runs from 0 to 100 and uses fixed thresholds across modes (50, 70, 85, 95 and 100). A win rate needs at least 10 games. Small samples are weighted toward the mode's middle step, using the equivalent of 10 extra games at that step. The hover names the step and the game count. Mixed-mode win rates use neutral ink. The ladder uses colour alone. Reserve it for two to four key values per panel.

### Semantic

- **Victory Green** ({colors.victory-green}) and **Defeat Red** ({colors.defeat-red}): game results. Also the faint row tint and the champion icon frame by result. A remake is neither and stays in neutral ink. Small text in the loss colour uses **Defeat Red Text** ({colors.defeat-red-text}): Defeat Red is 4.2:1 on a card, below 4.5:1, so it stays for fills, bars and frames only.
- **Assist Blue** ({colors.assist-blue}): assists and team figures.
- **Warning Yellow** ({colors.warning-yellow}): warnings that need the owner's attention (a paused download, a link that failed). Lemon yellow, kept apart from the sand Prestige Gold and the orange q5; never for values.
- Chart series colours (`--theme-violet`, `--theme-orange`, `--theme-yellow`, `--theme-sky`, `--theme-blue`, `--theme-teal`, `--theme-orange-dark`, `--theme-brown` in `global.css`) are for chart series only.

### Named Rules

**The One Accent Rule.** A screen carries one mode accent. Gold, green and red are not accents; they are meanings.

**The Meaning Colour Rule.** Red and green mean bad and good: a lost game, a poor stat; a won game, a good stat. Game results use the deeper pair, the quality ladder the brighter pair. Never use them for decoration, buttons or headings.

**The Prestige Rule.** Gold means prestige and nothing else: records and perfect results. Sorting, focus and selection use the mode accent, never gold.

**The Chrome Is Ink Rule.** Chart series colours never appear on borders, buttons or navigation.

## Typography

**Display Font:** Chakra Petch (500/600/700, bundled), for page titles, panel headings and hero values.
**Body Font:** IBM Plex Sans (400/500/600, bundled), for all running text, labels and table text.
**Numeric Font:** IBM Plex Mono (500/600, bundled), for numeric columns and compact stats.

**Character:** one family for reading and data (Plex Sans and Plex Mono share a skeleton), and one squared, technical face for headings and the few big numbers that lead a screen.

### Hierarchy

Seven sizes only: 11, 12, 13, 15, 20, 28, 34px.

- **Display** (700, 34px, line-height 1): the hero value of a screen (score, win rate on Home). Chakra Petch.
- **Headline** (700, 28px, line-height 1): page titles. Chakra Petch.
- **Title** (600, 15px): panel and tile headings, in the mode's light step. 20px for section headings inside a page.
- **Body** (400, 13px, line-height 1.45): running text, list rows. 12px for secondary text.
- **Numeric** (500, 13px): numbers in tables, tiles and lists. Plex Mono.
- **Label** (600, 11px, uppercase, 0.08em tracking): group headings and table headers.

### Named Rules

**Numeric alignment.** Right-align numeric table columns in IBM Plex Mono. Hero values (28–34px) and the Rift Rating badges in Match History and match details use Chakra Petch.

**The Neutral Page Heading Rule.** Page titles are neutral ink; panel headings take the mode's light step. Values carry meaning colours; headings never do.

## Layout

The full-height desktop window has a narrow mode switcher on the far left, a collapsible sidebar with grouped navigation, and a top bar with a back arrow above the scrolling content. Home is a dashboard of panels and tiles. Matches are grouped by day.

Panels and shared tiles use 16px padding. The shared panel-gap token is 14px. Home's stats and shortcuts grid uses a 16px gap and switches between one, two and four columns as the window widens. The sidebar collapses to icons by user choice.

### Motion

The sidebar changes width over 200ms. Page content fades in and slides up by 8px over 280ms on navigation. Shared surfaces use an 80ms hover transition for border and background colours. The Home summary uses a 150ms opacity transition while the selected period loads, with a status message beside the date tabs. The prestige value shines, and the dot beside Live Game pulses during an active game.

The **Animations** switch in Settings is on by default. Turning it off disables transitions and decorative animations. The system's reduced-motion setting has the same effect. Loading spinners keep moving in both cases.

## Elevation & Depth

**Flat and matte.** Depth comes only from tone (window → sidebar → card → hover → active) and 1px hairline seams. No shadows, no glow, no blur, no light sheen.

The **Glossy surfaces** switch in Settings is off by default. Glossy applies translucent gradients, a 10px backdrop blur and an inset highlight (`inset 0 1px 0 rgba(255, 255, 255, 0.06)`) to shared surfaces, with a deeper shadow (`0 14px 34px -18px rgba(0, 0, 0, 0.8)`). On hover, cards and tiles use a tinted border and a larger accent shadow. Featured tiles use a radial accent tint in their resting state, with no blur or shadow.

### Named Rules

**The Solid Material Rule.** Surfaces are matte and opaque, like stone. No blur, glass, shadow or glow in the matte look. The single exception is the prestige shine on gold values.

## Shapes

Use 3px corners on compact list items and stat pills, 4px on standard buttons, inputs and filter chips, and 6px on shared panels, tiles and sidebar links. The top bar uses circular action buttons and pill-shaped status controls. Avatars and dots may be round. Shared surface borders are 1px hairlines in the seam colour.

No angular cuts (bevelled corners) and no coloured 3px top edges; both were rejected on the mock-up.

## Components

Solid, precise and compact: small controls, hard edges, uppercase labels, no ornament.

### Buttons

- **Primary:** Button White fill with dark text in both modes, with 4px corners, 8px × 16px padding and 13px medium text. Hover uses full white.
- **Secondary:** the active card tone with bright ink; hover one tone lighter.
- **Ghost:** no fill; hover takes the hover card tone.
- **Focus:** a 2px ring in the mode accent, offset 2px from the button so it stays visible on the white fill; at least 3:1 against the background. Disabled: Ink Disabled text, no fill change.

### Chips (filters)

- **Style:** 4px corners, 4px × 10px padding, a card fill at 40% opacity, a 1px seam at 50% opacity and a 12px bold uppercase label in Ink.
- **State:** active uses the mode accent at 20% opacity for the fill and 60% for the border, with bright ink for the label.
- **Home date tabs:** 4px corners, 4px × 12px padding and 12px semibold Chakra Petch. The selected tab uses a 15% mode-accent fill, a 60% mode-accent border and bright ink.

### Panels and tiles

- **Corners:** 6px on shared panels and tiles.
- **Background:** the mode's card tone on the black window; hover moves one tone up.
- **Border:** 1px seam; hover seam on hover.
- **Heading:** Chakra Petch 15px in the mode's light step, no bar or line beside it.
- **Padding:** 16px on shared panels and tiles.

### Inputs / Fields

- **Style:** 4px corners, card fill, 1px seam, bright ink text, 6px × 12px padding. Selects carry an inline chevron.
- **Focus:** the border takes the mode accent; no glow.

### Navigation

- **Mode switcher:** the active button uses a 15% mode-accent fill, an 80% mode-accent border, bright ink for the label and the light accent for the icon.
- **Sidebar:** Sidebar Black background, 13px medium items with 15px icons, 6px corners, grouped under 11px uppercase labels.
- **Default:** Ink text, icon at 70%. **Hover:** hover card tone, bright ink.
- **Active:** the active card tone, a 1px inset ring in the hover seam, text and icon in the mode's light step.
- **Collapsed:** icons only; the width change animates (layout motion).
- **In game:** a small dot in the mode accent beside Live game pulses while a game is running; collapsed, it sits on the icon's corner.

### Tables

Right-aligned numeric columns in Plex Mono, left-aligned first column, 11px uppercase headers in Ink Muted, the sorted header in the mode accent, 1px row seams, hover row in the hover card tone. Match rows take a faint tint by result.

### Data marks

- **Change pill:** a 3px-corner pill beside a value with the change against the previous period (+/−), coloured by the quality meaning.
- **Percentage bars:** a thin bar beside a percentage, filled to the value.
- **Recent form on Home:** the Trends & progress card shows up to 20 games in green and red for wins and losses. Bar height represents Rift Rating, dashed markers identify unscored games, and the newest game sits on the right.
- **Insight cards:** short text cards stating one takeaway from the data.
- **Result frame:** the champion icon framed in the win or loss colour.
- **Prestige value:** gold text with a slow light sweep across it (about 1.2s, repeating every few seconds); static faint glow when animations are off.

## Do's and Don'ts

### Do:

- **Do** use the AMOLED black window (#030303) and the mode's card tone with a 1px seam for every panel.
- **Do** use the shared corner sizes for list items, controls, panels and tiles.
- **Do** make the primary button white with dark text in every mode.
- **Do** colour two to four key values per panel with the quality ladder, and give perfect results animated gold.
- **Do** right-align numeric table columns in IBM Plex Mono and use Chakra Petch for hero values and Rift Rating badges.
- **Do** mark sorting, focus and selection with the mode accent.
- **Do** respect the Animations switch and system reduced motion in page transitions, hover effects and status indicators. Keep visible loading spinners moving.
- **Do** keep a visible keyboard focus ring on every interactive element.

### Don't:

- **Don't** add shadows, glow, glass or blur to the matte look; glossy is a separate layer.
- **Don't** use bevelled corners or coloured top edges on shared surfaces.
- **Don't** extend the active mode switch's gradient to primary action buttons.
- **Don't** use gold for anything but prestige, or red and green for anything but bad and good.
- **Don't** use warm or tinted greys for text, or Ink Disabled for anything but disabled controls.
- **Don't** show a remake as a win or a loss.
- **Don't** use Riot's logos, artwork or brand marks as decoration; borrow the game-client genre, not its assets.
- **Don't** put chart series colours on chrome.

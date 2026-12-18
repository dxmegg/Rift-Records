---
name: Rift Records
description: A solid, matte-black desktop archive of your League of Legends games.
colors:
  amoled-black: "#030303"
  sidebar-black: "#070607"
  graphite-black: "#0a0a0a"
  card: "#100e14"
  card-hover: "#15121a"
  card-active: "#1b1721"
  seam: "#262428"
  seam-hover: "#444248"
  ink-bright: "#f4f4f5"
  ink: "#a1a1aa"
  ink-muted: "#85858b"
  ink-disabled: "#71717a"
  button-white: "rgba(255, 255, 255, 0.92)"
  on-button-white: "#0f1219"
  accent-mayhem: "#8b5cf6"
  accent-mayhem-light: "#c084fc"
  victory-green: "#2f9e6a"
  defeat-red: "#cc4a55"
  defeat-red-text: "#e05a66"
  prestige-gold: "#e6bc63"
  assist-blue: "#4db8ff"
  warning-yellow: "#facc15"
  on-win: "#0b1a14"
  on-loss: "#2a0710"
  ace: "#a98bff"
  on-ace: "#150c33"
  slate: "#64748b"
  quality-poor: "#f05252"
  quality-fair: "#cdbdfa"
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
  panel-heading:
    fontFamily: "Chakra Petch, Rajdhani, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    letterSpacing: "0.1em"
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

- AMOLED black window (#030303); panels a step lighter, tinted faintly by the accent.
- Small 3–6px corner radii on the main surfaces and controls, with round controls in the top bar.
- Solid, matte surfaces: no glass or blur; depth from tone and hairline seams, with a gradient card border, a light hover glow and a pointer light.
- Colour as meaning: a rarity-style quality ladder for stats, animated gold for prestige.
- IBM Plex Sans for reading, IBM Plex Mono for data, Chakra Petch for headings and hero values.

## Colors

Black stone, one accent, and a small, fixed set of meaning colours.

### Primary

The **mode accent** marks the active mode, active navigation, panel headings, the sorted table column, focus rings and active filters. The global switch offers Mayhem by default and All when **All matches mode** is enabled in Settings. Panel headings and the active sidebar item use the light step.

Every mode uses the same violet ({colors.accent-mayhem}, light step {colors.accent-mayhem-light}) until modes get their own themes.

### Neutral

- **AMOLED Black** ({colors.amoled-black}): the window. **Sidebar Black** ({colors.sidebar-black}): the sidebar, a hair lighter. With the Settings switch "AMOLED background" off, both become **Graphite Black** ({colors.graphite-black}).
- **Card tones** ({colors.card}, {colors.card-hover}, {colors.card-active}) cover the default, hover and active states; seams are {colors.seam} and {colors.seam-hover}. All carry a faint violet tint.

- **Ink:** **Ink Bright** ({colors.ink-bright}) for values and headings of pages, **Ink** ({colors.ink}) for body text, **Ink Muted** ({colors.ink-muted}) for captions and table headers, **Ink Disabled** ({colors.ink-disabled}), for disabled controls only: it sits near 4:1 on a card, below the 4.5:1 that readable text needs. All neutral; no warm or tinted greys.
- **Button White** ({colors.button-white}) with **On Button White** ({colors.on-button-white}): the primary button in every mode.

### Quality ladder

Stat values are coloured by how good they are, like item rarity in games: each step up is rarer.

| Step     | Meaning                                        | Colour                                                     |
| -------- | ---------------------------------------------- | ---------------------------------------------------------- |
| q1       | poor                                           | **Quality Poor** ({colors.quality-poor})                   |
| q2       | average                                        | **Quality Fair** ({colors.quality-fair}), lilac            |
| q3       | good                                           | **Quality Good** ({colors.quality-good})                   |
| q4       | great                                          | **Quality Great** ({colors.quality-great})                 |
| q5       | elite                                          | **Quality Elite** ({colors.quality-elite})                 |
| prestige | top tier for the stat, or a Rift Rating of 100 | **Prestige Gold** ({colors.prestige-gold}), animated shine |

The thresholds in `src/renderer/lib/quality.ts` use the owner's per-mode distribution for KDA and damage per minute (bottom 20% poor, top 10% elite, top 3% prestige). Mayhem win rate has its own thresholds. Rift Rating runs from 0 to 100 and uses fixed thresholds across modes (50, 70, 85, 95 and 100). A win rate needs at least 10 games. Small samples are weighted toward the mode's middle step, using the equivalent of 10 extra games at that step. The hover names the step and the game count. Mixed-mode win rates use neutral ink. The ladder uses colour alone. Every graded value carries its step's colour, the average included.

### Semantic

- **Victory Green** ({colors.victory-green}) and **Defeat Red** ({colors.defeat-red}): game results. Also the faint row tint and the champion icon frame by result. A remake is neither and stays in neutral ink. Small text in the loss colour uses **Defeat Red Text** ({colors.defeat-red-text}): Defeat Red is 4.2:1 on a card, below 4.5:1, so it stays for fills, bars and frames only.
- **Assist Blue** ({colors.assist-blue}): assists and team figures.
- **ACE** ({colors.ace}): the ACE tag and its share bar have their own token (`--theme-ace`), apart from chart series and the mode accent; it does not follow the mode. **On Win, On Loss, On Ace** ({colors.on-win}, {colors.on-loss}, {colors.on-ace}): dark text on solid win, loss and ACE fills (result badges, the Wins filter, the ACE tag). **Slate** ({colors.slate}) marks something with no tier or rarity yet.
- **Warning Yellow** ({colors.warning-yellow}): warnings that need the owner's attention (a paused download, a link that failed). Lemon yellow, kept apart from the sand Prestige Gold and the orange q5; never for values. It is the only warning colour: gold, red and the accent never mark a warning.
- Chart series colours (`--theme-violet`, `--theme-orange`, `--theme-yellow`, `--theme-sky`, `--theme-blue`, `--theme-teal`, `--theme-orange-dark`, `--theme-brown` in `global.css`) are for chart series only.
- **Game palettes** are colours the game itself defines and are kept as written, in one place: `src/renderer/lib/gamePalettes.ts` (achievement tiers, augment rarities, rune trees, ability text colours, live stat accents, record categories). They never reach chrome (borders, buttons, navigation). The test `scripts/check-colors.mjs` (part of `npm test`) keeps hexes out of every file except `gamePalettes.ts` and `global.css`. Known exceptions, not yet moved: `#000` stroke in `MatchTimeline.tsx` and the Dev page `pages/DebugTesting.tsx`.

### Named Rules

**The One Accent Rule.** A screen carries one mode accent. Gold, green and red are not accents; they are meanings.

**The Meaning Colour Rule.** Red and green mean bad and good: a lost game, a poor stat; a won game, a good stat. Game results use the deeper pair, the quality ladder the brighter pair. Never use them for decoration, buttons or headings.

**The Prestige Rule.** Gold means prestige and nothing else: records, perfect results and MVP (the MVP badge carries the sweep, MVP counts and bars are plain gold; ACE has its own token, {colors.ace}). Damage dealt is shown in red, following the game, and does not mean bad. Sorting, focus and selection use the mode accent, never gold. Warnings, prompts and retry links never use gold either.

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
- **Title** (600, 15px): row and shortcut-tile titles, Chakra Petch in bright ink. 20px for section headings inside a page.
- **Panel heading** (700, 11–13px, uppercase, 0.1em tracking): panel and section titles in Chakra Petch and the mode's light step (`SectionTitle`, Home cards). Stat tile titles (`StatCard`) are the same size in Plex Sans bold uppercase, in Ink.
- **Body** (400, 13px, line-height 1.45): running text, list rows. 12px for secondary text.
- **Numeric** (500, 13px): numbers in tables, tiles and lists. Plex Mono.
- **Label** (600, 11px, uppercase, 0.08em tracking): group headings and table headers, in the plain `.tbl` too.

### Named Rules

**Numeric alignment.** Right-align numeric table columns in IBM Plex Mono. Hero values (28–34px) and the Rift Rating badges in Match History and match details use Chakra Petch.

**The Neutral Page Heading Rule.** Page titles are neutral ink; panel headings take the mode's light step. Values carry meaning colours; headings never do.

## Layout

The full-height desktop window is framed by a black rail on the left and a top bar (back arrow, status, account, actions) that share one background; the scrolling content sits inside that frame with a rounded top-left corner. The rail holds the navigation; the data mode is chosen on the Dev tab. Home is a dashboard of panels and tiles. Matches are grouped by day.

Panels and shared tiles use 16px padding. The shared panel-gap token is 14px. Home's stats and shortcuts grid uses a 16px gap and switches between one, two and four columns as the window widens. The sidebar collapses to icons by user choice.

### Motion

When they appear, bars grow from their base and hero numbers count up, once, over 500ms. The record frame sweeps once.

The sidebar changes width over 200ms. Page content fades in and slides up by 8px over 280ms on navigation. Shared surfaces use an 80ms hover transition for border and background colours. The prestige value shines, the place dots in the score window slide to the player's place when it opens, and the dot beside Live Game pulses during an active game.

The **Animations** switch in Settings is on by default. Turning it off disables transitions and decorative animations. The system's reduced-motion setting has the same effect. Loading spinners keep moving in both cases.

## Elevation & Depth

**Flat and matte.** Depth comes from tone (window → sidebar → card → hover → active) and 1px hairline seams. No blur and no resting shadows. Shared cards (`.glass-card`, `.app-tile`) add three accent effects, defined once in `global.css`:

- **Gradient border:** 1px, brightest at the top left, fading to the seam and returning faintly at the bottom right.
- **Hover glow:** `0 8px 24px -14px` in the accent at 60%. The card does not lift or move.
- **Pointer light:** a soft accent light on the border and fill follows the pointer. It is off with the Animations switch and system reduced motion.

A hovered table row takes a 10% accent tint with a 2px accent mark in its first cell, and a hovered chart bar brightens.

The **Glossy surfaces** switch in Settings is off by default. Glossy applies translucent gradients, a 10px backdrop blur and an inset highlight (`inset 0 1px 0 rgba(255, 255, 255, 0.06)`) to shared surfaces, with a deeper shadow (`0 14px 34px -18px rgba(0, 0, 0, 0.8)`). On hover, cards and tiles use a tinted border and a larger accent shadow. Featured tiles use a radial accent tint in their resting state, with no blur or shadow.

### Named Rules

**The Solid Material Rule.** Surfaces are matte and opaque, like stone. No blur or glass in the matte look. The only light is the card border, hover glow and pointer light above, plus the prestige shine on gold values.

## Shapes

Use 3px corners on compact list items and stat pills, 4px on standard buttons, inputs and filter chips, and 6px on shared panels, tiles and sidebar links. The top bar uses circular action buttons and pill-shaped status controls. Avatars and dots may be round. Shared surface borders are 1px hairlines in the seam colour. In code `rounded-tile` is the 4px control radius (buttons, chips, inputs, segmented controls) and `rounded-card` the 6px panel radius; shared `.app-tile` cards take 6px from `--tile-radius`, while the small shortcut `.tile` keeps 4px.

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
- **Home date tabs:** 4px corners in a 36px-high frame (1px seam, 3px inner padding), 10px side padding and 12px semibold Plex Sans. The selected tab uses the active card tone, bright ink and a 1px inset ring in the hover seam.

### Panels and tiles

- **Corners:** 6px on shared panels and tiles.
- **Background:** the mode's card tone on the black window.
- **Border:** 1px accent gradient over the seam, with the hover glow (see Elevation & Depth). Glossy keeps its own border.
- **Heading:** the panel heading style (Chakra Petch 11–13px uppercase in the mode's light step); stat tiles use Ink. No bar or line beside it.
- **Padding:** 16px on shared panels and tiles.

### Shortcut tiles

- **Shape:** 4px corners, 12px padding, a 1px seam; hover takes the hover card tone and the hover seam.
- **Signature:** the icon sits in a 1px frame in the tile accent at 42%, and a 5px diamond in the tile accent leads the title. Title in Chakra Petch 15px semibold, caption in Ink Muted 12px. A `.tier` badge (3px corners, Chakra Petch 12px bold) may sit at the top.

### Inputs / Fields

- **Style:** 4px corners, card fill, 1px seam, bright ink text, 6px × 12px padding. Selects carry an inline chevron.
- **Focus:** the border takes the mode accent; no glow.

### Navigation

- **Rail:** 88px wide, on the frame background. Tiles are 72 × 62px, 4px-radius slabs with an icon and an 11px uppercase label: Home (a direct link), then the categories Live, Account, Analytics and Collect, with Storage and the Dev tab at the bottom.
- **Tile states:** resting is a faint accent tint with bright ink and an accent icon; hover strengthens the border and tint, adds the hover glow and scales the icon; open (menu showing) takes the active card tone with a full accent ring; the category holding the current page is the one solid accent block (a gradient from the accent mixed with black), white text.
- **Menu:** a category opens a short list to the right of the rail, level with its tile: a card with the category title and its pages, 13px medium items with 15px icons, the current page in the active card tone with a 1px inset ring and the mode's light step. It slides in over 220ms and out over 150ms, and closes after a pick, on a click outside, on Esc and 450ms after the pointer leaves the rail and the list. It never pushes the page.
- **In game:** a small pulsing dot on the Live tile (white on the solid current tile, accent otherwise).

### Tables

Right-aligned numeric columns in Plex Mono, left-aligned first column, 11px uppercase headers in Ink Muted (the plain `.tbl` and custom tables alike), the sorted header in the mode accent, 1px row seams, hover row in the hover card tone. Match rows take a gradient by result.

### Data marks

- **Change pill:** a 3px-corner pill beside a value with the change against the previous period (+/−), coloured by the quality meaning.
- **Percentage bars:** a thin bar beside a percentage, filled to the value.
- **Recent form on Home:** the Trends & progress card shows up to 20 games as green and red bars for wins and losses. Bar height represents Rift Rating when available, with the newest game on the right.
- **Insight cards:** short text cards stating one takeaway from the data.
- **Result frame:** the champion icon framed 2px in the win or loss colour, and match rows carry a gradient of the same colour from the left.
- **Rating ring:** a large Rift Rating sits in a ring filled to the score in its quality colour. Table cells keep the plain number.
- **Record frame:** record cards and a match with a rating of 100 take a gold frame and one sweep of light. Records nobody wants (deaths, losses) stay plain.
- **Prestige value:** gold text with a slow light sweep across it (about 1.2s, repeating every few seconds); static faint glow when animations are off.

## Do's and Don'ts

### Do:

- **Do** use the AMOLED black window (#030303) and the mode's card tone with a 1px seam for every panel.
- **Do** use the shared corner sizes for list items, controls, panels and tiles.
- **Do** make the primary button white with dark text in every mode.
- **Do** colour every graded value with the quality ladder, average in lilac, and give perfect results animated gold.
- **Do** make charts and percentage bars green or red by whether the result is good, unless the series is a category.
- **Do** build cards from `.app-tile` or `.glass-card` so they get the shared border, glow and pointer light.
- **Do** right-align numeric table columns in IBM Plex Mono and use Chakra Petch for hero values and Rift Rating badges.
- **Do** mark sorting, focus and selection with the mode accent.
- **Do** respect the Animations switch and system reduced motion in page transitions, hover effects and status indicators. Keep visible loading spinners moving.
- **Do** keep a visible keyboard focus ring on every interactive element.
- **Do** mark every warning in Warning Yellow; use the mode accent for a neutral prompt or retry link.
- **Do** set dark On Win / On Loss / On Ace text on solid result and ACE fills instead of a hex in the component.

### Don't:

- **Don't** add other shadows or glow, or any glass or blur, to the matte look; glossy is a separate layer.
- **Don't** lift or move a card on hover, tint card fills per section, or give sections their own colour.
- **Don't** use bevelled corners or coloured top edges on shared surfaces.
- **Don't** extend the active mode switch's gradient to primary action buttons.
- **Don't** use gold for anything but prestige, or red and green for anything but bad and good.
- **Don't** use warm or tinted greys for text, or Ink Disabled for anything but disabled controls.
- **Don't** show a remake as a win or a loss.
- **Don't** use Riot's logos, artwork or brand marks as decoration; borrow the game-client genre, not its assets.
- **Don't** put chart series colours on chrome.
- **Don't** use gold for a warning, prompt or retry link.
- **Don't** add a hex colour outside `global.css` unless it is a game palette (see Colors).
- **Don't** copy the styling of the Dev tab (blur, a violet-to-cyan gradient, its own hex): that page of unfinished tools sits outside the system.

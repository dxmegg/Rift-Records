---
name: Rift Records
description: A solid desktop archive of your League of Legends games, matte black by default with a light theme.
colors:
  window-black: "#0c0c0f"
  sidebar-black: "#0d0d10"
  graphite-black: "#0a0a0a"
  card: "#141417"
  card-hover: "#19191e"
  card-active: "#252529"
  seam: "rgba(255, 255, 255, 0.09)"
  seam-hover: "rgba(255, 255, 255, 0.18)"
  ink-bright: "#fafafa"
  ink: "#b6b5bf"
  ink-muted: "#85858b"
  ink-disabled: "#71717a"
  button-white: "#ffffff"
  on-button-white: "#111111"
  accent-mayhem: "#8b5cf6"
  accent-mayhem-light: "#c084fc"
  victory-green: "#2f9e6a"
  win-mint: "#5ed8aa"
  lavender: "#c5a6ff"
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
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1
  headline:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1
  title:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  panel-heading:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    letterSpacing: "0.1em"
  numeric:
    fontFamily: "IBM Plex Mono, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 500
  label:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    letterSpacing: "0.08em"
rounded:
  item: "3px"
  pill: "9999px"
  button: "9px"
  nav: "9px"
  nav-collapsed: "15px"
  card: "14px"
  panel: "22px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  gap: "clamp(16px, 1.42% of content width, 30px)"
  panel: "clamp(18px, 1.7% of content width, 34px)"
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
    rounded: "{rounded.pill}"
    padding: "4px 12px"
  chip-active:
    textColor: "{colors.ink-bright}"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink-bright}"
    rounded: "{rounded.button}"
    padding: "6px 12px"
  panel:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel}"
  tile:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel}"
  nav-item:
    textColor: "{colors.ink}"
    rounded: "{rounded.nav}"
    padding: "0 12px"
  nav-item-active:
    backgroundColor: "{colors.card-active}"
    textColor: "{colors.ink-bright}"
---

# Design System: Rift Records

> **Source of truth.** This file documents the current implementation of the Obsidian Archive design approved in the hybrid mock-up. Use it when extending the interface and update it when shared design patterns change.

## Overview

**Creative North Star: "The Obsidian Archive"**

Rift Records is an archive cut from obsidian: matte near-black, large type and splash art, with colour that shows where it means something. It is a dashboard, an archive and a repository at once: every game, score and record kept in one durable store. There is no parchment and no ornament.

The default mood is dark and tournament-like; the colours and names below describe the dark theme, and [Appearance](#appearance) says what Light changes. The window is near-black, panels are flat rounded slabs a step lighter with hairline edges, and colour is earned: green and red for good and bad, gold for prestige, the mode accent and lavender for where you are. Champion splash art heads the pages. It is a desktop tool used between games, so it favours scanning over decoration, with enough breathing room that dense data stays readable.

Controls are rounded and compact, and answer the pointer: they rise, brighten and sink when pressed. The app borrows the _genre_ of a game client; champion, item and augment art is game data, while Riot's logos and brand marks are never used. Surfaces are matte; there is no glossy variant.

**Key Characteristics:**

- Near-black window ({colors.window-black}); panels a step lighter in a neutral tone.
- Generous corners: 22px panels, 14px cards, 9px controls, pill chips; 3px on items.
- Flat, matte panels with a hairline border; motion, not glow, shows what can be clicked.
- Colour as meaning: a rarity-style quality ladder for stats, animated gold for prestige.
- Geist for reading, headings and hero values, IBM Plex Mono for data.
- Large game icons: champions 40px and items 32px by default, bigger on detail pages.

### References

The app's own identity comes first. Each reference lends one thing, and nothing else is copied from it.

| Reference    | What it lends                                                                              |
| ------------ | ------------------------------------------------------------------------------------------ |
| Rift Records | game art, meaning colours, dense local data, one accent for every mode                     |
| Linear       | dark flat surfaces, 1px hairlines, clear type steps, tabular numerals, little visual noise |
| Memorables   | one focal moment per editorial page: art cards, a leading number, a two-tone heading       |
| Framer       | short transitions that explain a change, on transform and opacity only                     |

### Surfaces

Every region of a page is one of two kinds. A page can hold both: Champions is editorial, its table is not.

| Kind           | Where                                                                    | Hover                                          | Character                                            |
| -------------- | ------------------------------------------------------------------------ | ---------------------------------------------- | ---------------------------------------------------- |
| **Operate**    | match rows, tables, filter bars, Live Game, Trends                       | colour only: nothing lifts, grows or brightens | dense, solid panels, one summary per fact            |
| **Experience** | Home, Your profile, champion, item and augment pages, Tier List, Records | the lifts described in [Motion](#motion)       | one focal moment, art, `text-lead` two-tone headings |

Mark an operate region with `data-surface="operate"`; it resets the `--hover-*` variables in `global.css`. Every `table` and `role="table"` is operate without a mark. Experience is the default. Put the mark on the row or bar itself, so details opened inside it keep their own behaviour; only a page that is dense throughout (Live Game, Trends, Settings, Help, Data Downloader) carries it on its root.

- **One summary per fact.** Do not repeat a number that is already on screen: a day with a single session shows one record, and a header strip does not restate a lead card.
- **Headings stay below the page title.** A section heading never exceeds `text-lead`.
- **Text over a chart line** sits on a card-tone backing, so the line never crosses a digit.

## Colors

Black stone, one accent, and a small, fixed set of meaning colours.

### Primary

The **mode accent** marks the active mode, active navigation, the sorted table column, focus rings and active filters. The global switch offers Mayhem by default and All when **All matches mode** is enabled in Settings. The active sidebar item has bright ink on the active card tone.

Every mode uses the same accent, violet ({colors.accent-mayhem}, light step {colors.accent-mayhem-light}) unless the user picks another one in [Appearance](#appearance), until modes get their own themes.

### Neutral

- **Window Black** ({colors.window-black}): the window. **Sidebar Black** ({colors.sidebar-black}): the rail, a hair lighter.
- **Card tones** ({colors.card}, {colors.card-hover}, {colors.card-active}) cover the default, hover and active states; seams are {colors.seam} and {colors.seam-hover}. All neutral.
- **Lavender** ({colors.lavender}): the detail accent (focus rings, the current rail icon).

- **Ink:** **Ink Bright** ({colors.ink-bright}) for values and headings of pages, **Ink** ({colors.ink}) for body text, **Ink Muted** ({colors.ink-muted}) for captions and table headers, **Ink Disabled** ({colors.ink-disabled}), for disabled controls only: it sits near 4:1 on a card, below the 4.5:1 that readable text needs. All neutral; no warm or tinted greys.
- **Button White** ({colors.button-white}) with **On Button White** ({colors.on-button-white}): the primary button in every mode (near-black with white text in Light).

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

The thresholds in `src/renderer/lib/quality.ts` use the owner's per-mode distribution for KDA and damage per minute (bottom 20% poor, top 10% elite, top 3% prestige). Mayhem win rate has its own thresholds. Rift Rating runs from 0 to 100 and uses fixed thresholds across modes (50, 70, 85, 95 and 100). A win rate needs at least 10 games. Small samples are weighted toward the mode's middle step, using the equivalent of 10 extra games at that step. Only a win rate has a hover: the step, the game count and the colour legend. Mixed-mode win rates use neutral ink. The ladder uses colour alone. Every graded value carries its step's colour, the average included.

### Semantic

- **Win Mint** ({colors.win-mint}, `--theme-win`) and **Defeat Red** ({colors.defeat-red}): win and loss text and marks. **Victory Green** ({colors.victory-green}, `--theme-victory`) is the deeper win tone. A remake is neither and stays in neutral ink. Small text in the loss colour uses **Defeat Red Text** ({colors.defeat-red-text}): Defeat Red is below 4.5:1 on a card, so it stays for fills, bars and frames only.
- **Assist Blue** ({colors.assist-blue}): assists and team figures.
- **ACE** ({colors.ace}): the ACE tag and its share bar have their own token (`--theme-ace`), apart from chart series and the mode accent; it does not follow the mode. **On Win, On Loss, On Ace** ({colors.on-win}, {colors.on-loss}, {colors.on-ace}): dark text on solid win, loss and ACE fills (result badges, the Wins filter, the ACE tag). **Slate** ({colors.slate}) marks something with no tier or rarity yet.
- **Warning Yellow** ({colors.warning-yellow}): warnings that need the owner's attention (a paused download, a link that failed). Lemon yellow, kept apart from the sand Prestige Gold and the orange q5; never for values. It is the only warning colour: gold, red and the accent never mark a warning.
- Chart series colours (`--theme-violet`, `--theme-orange`, `--theme-yellow`, `--theme-sky`, `--theme-blue`, `--theme-teal` in `global.css`) are for chart series only.
- **Game palettes** are colours the game itself defines and are kept as written, in one place: `src/renderer/lib/gamePalettes.ts` (achievement tiers, augment rarities, rune trees, ability text colours, live stat accents, record categories). They never reach chrome (borders, buttons, navigation). The test `scripts/check-colors.mjs` (part of `npm test`) keeps hexes out of every file except `gamePalettes.ts` and `global.css`. The Dev page `pages/DebugTesting.tsx` is not checked, and the test still allows `MatchTimeline.tsx`.

### Named Rules

**The One Accent Rule.** A screen carries one mode accent. Gold, green and red are not accents; they are meanings.

**The Meaning Colour Rule.** Red and green mean bad and good: a lost game, a poor stat; a won game, a good stat. Game results use the deeper pair, the quality ladder the brighter pair. Never use them for decoration, buttons or headings.

**The Prestige Rule.** Gold means prestige and nothing else: records, perfect results and MVP (the MVP badge carries the sweep, MVP counts and bars are plain gold; ACE has its own token, {colors.ace}). Damage dealt is shown in red, following the game, and does not mean bad. Sorting, focus and selection use the mode accent, never gold. Warnings, prompts and retry links never use gold either.

**The Chrome Is Ink Rule.** Chart series colours never appear on borders, buttons or navigation.

## Appearance

Settings → Appearance. Every default keeps the look described in this document; the switches are stored in the settings table and applied as attributes on `<html>` (`src/renderer/lib/appearance.ts`), and `global.css` keys the look off them.

| Setting        | Choices (default first)     | What it changes                                                          |
| -------------- | --------------------------- | ------------------------------------------------------------------------ |
| Animations     | on, off                     | transitions and decorative animations                                    |
| Theme          | Dark, Light, System         | `data-theme="light"`; System follows Windows, also while the app is open |
| Accent colour  | violet, blue, amber, pink   | `--theme-crimson` and its two light steps; win and loss never change     |
| List density   | Normal, Compact             | match rows and table rows                                                |
| Interface size | 100%, 90%, 110%             | window zoom                                                              |
| Splash art     | on at 100%, 30–150%, or off | the art only, never text or scrims                                       |
| Header art     | per page                    | champion, skin, framing and Reset, the same picker as on the header      |

### Dark theme as shipped

`src/renderer/theme-experiment.css` loads after `global.css` and overrides the dark theme, so on screen these values replace the ones in the front matter. The light theme uses `global.css` alone.

| Token                               | Value                             |
| ----------------------------------- | --------------------------------- |
| window / rail                       | `#07050b` / `#09060e`             |
| card / hover / active               | `#0e0a16` / `#161021` / `#221834` |
| seam                                | `rgba(178, 148, 232, 0.12)`       |
| ink bright / ink / muted            | `#f6f3fc` / `#b4aac8` / `#857a9f` |
| accent / bright / light             | `#6d35c9` / `#a66bff` / `#c7a6ff` |
| primary button                      | `#6d35c9` with white text         |
| loss / loss text                    | `#e84057` / `#ff6b7e`             |
| quality fair / ACE                  | `#cbc8d8` / `#f472b6`             |
| corners: item / tile / card / panel | 4 / 6 / 8 / 10px                  |
| page title                          | 32–48px                           |

A chosen filter or tab is an accent tint with a 2px accent underline, not a solid fill. The dark accent is for fills; small text uses its bright or light step.

### Light theme

- **Surfaces:** a light grey window, white rail, panels and popups, near-black ink, dark seams. The primary button turns near-black with white text.
- **Meaning colours:** win, loss, quality ladder, gold, chart series and ACE use darker shades of the same hues. Game palettes are darkened through `--theme-game-mix`.
- **Art stays dark:** page headers and art cards with text on them carry `.on-art`, which restores the dark colours inside them; a header ends with its art instead of fading into the page. With splash art off, headers and cards follow the light theme.
- **Match rows** keep the light card, with the art fainter behind it.

**The Two Themes Rule.** Take colours from the theme variables so both themes follow. `--color-white` and `--color-black` turn to ink and soft grey in Light, so `white/..` hairlines and `black/..` wells work in both; a label that must stay white on a solid fill takes `.keep-white`, and text placed on splash art takes `.on-art` on the card.

## Typography

**Display and Body Font:** Geist (variable, bundled), for page titles, panel headings, hero values, running text, labels and table text.
**Numeric Font:** IBM Plex Mono (500/600, bundled), for numeric columns and compact stats.

**Character:** one family for reading and headings (Geist), and a monospace face for data.

### Hierarchy

Sizes are tokens in `global.css` (`--text-*`, `--rr-display`, `--rr-context`); most scale with the content width. Use the token, not a pixel value.

- **Page title** (650, `--rr-display`, 72–175px, tight negative tracking): the heading over header art. Geist.
- **Hero stat** (`text-hero-stat`, 28–55px) and **Lead** (`text-lead`, 26–42px): the leading values of a screen.
- **Section** (600, `text-section`, 20–31px): section titles (`SectionTitle`), bright ink, sentence case.
- **Panel** and **Card** (`text-panel`, `text-card`, 18–30px) head panels and cards; **Title** (600, `text-title`, 16–18px) heads rows.
- **Body** (400, `text-body`, 14–16px): running text and list rows; `text-caption` (13–14px) for secondary text.
- **Numeric** (500, Plex Mono): numbers in tables, tiles and lists.
- **Label** (600, `text-label`, 12–13px): group headings. Table headers are 11px (see [Tables](#tables)).

### Named Rules

**Numeric alignment.** Right-align numeric table columns in IBM Plex Mono. Page titles, hero values and the Rift Rating badges in Match History and match details use Geist.

**The Neutral Page Heading Rule.** Page titles, section and panel headings are neutral ink. Values carry meaning colours; headings never do.

## Layout

The full-height desktop window is framed by a black rail on the left and a top bar (back arrow, status, account, actions) that share one background; the scrolling content sits inside that frame with a rounded top-left corner. The rail holds the navigation; the data mode is chosen from the scope tile on the expanded rail or the scope pill on the top bar. Home is a dashboard of panels and tiles. Matches are grouped by day.

Panels and shared tiles use `--theme-space-panel` (18–34px) and sit `--theme-space-gap` (16–30px) apart; both scale with the content width, as does the page gutter (`--rr-gutter`). The sidebar collapses to icons by user choice.

### Motion

One timing for everything that answers the pointer, defined in the Motion block of `global.css`: hover `--motion-hover` (180ms), popups `--motion-popup` (220ms), easing `--motion-ease` (`cubic-bezier(0.22, 1, 0.36, 1)`).

- **Hover** (experience surfaces; [operate](#surfaces) ones change colour only)**:** a button rises 2px and brightens, and shrinks to 95% when pressed. A clickable card lifts 4px with a drop shadow and a 1px accent ring; a shortcut `.tile` lifts 3px. Champion, item, augment, rune and spell icons grow to 118%. A rail entry leans 3px towards the page and its icon grows to 120%. A card that cannot be clicked only changes its border.
- **Page entry:** sections cascade in (14px rise and fade over 450ms, 60ms apart, at most 240ms delay); header art is not part of the cascade. A match page view or player change uses `view-enter`.
- **Popups:** popovers, selects, tooltips and dialogs fade with an 8px slide; tab panels fade. Hand-made popups that React removes fade out through `fadeOut` (`src/renderer/lib/motion.ts`).
- **Pictures:** images at least 200px wide fade in over 450ms once loaded (`fadeInImages`).
- **Data:** bars grow from their base and hero numbers count up once (`CountUp`, 500ms); the record frame sweeps once; the prestige value shines; the Live Game dot pulses during a game.

The sidebar changes width at once, so heavy pages do not reflow frame by frame. Write new motion against these variables, and check it under `html[data-motion="off"]`.

The **Animations** switch in Settings is on by default. Turning it off disables transitions and decorative animations. The system's reduced-motion setting has the same effect. Loading spinners keep moving in both cases.

## Elevation & Depth

**Flat at rest.** Depth comes from tone (window → rail → card → hover → active) and 1px hairline seams. Panels (`.glass-card`, `.app-tile`) have no gradient border, glow or pointer light. A shadow appears only under a lifted clickable card and under floating menus and popovers. Header art sits behind a gradient that fades it into the window; the pill controls laid over art may use a translucent dark fill and backdrop blur so they stay readable.

A hovered table row takes a light accent tint, and a hovered chart bar brightens.

There is no glossy variant.

### Named Rules

**The Solid Material Rule.** Panels are matte and opaque. Blur and translucency belong only to controls over header art and the top bar.

## Shapes

Corners come from tokens: `rounded-item` 3px (items, stat pills), `rounded-tile` 9px (buttons, inputs, selects, shortcut tiles), `rounded-card` and the inner radius 14px, `rounded-panel` 22px (panels, tiles, match cards), 9px on expanded rail rows and 15px on collapsed rail buttons. Filter chips, hero actions and top-bar controls are pills. Surface borders are 1px hairlines in the seam colour.

No angular cuts (bevelled corners) and no coloured top edges; both were rejected on the mock-up.

## Components

Rounded, compact and responsive to the pointer; no ornament.

### Buttons

- **Primary:** Button White fill with dark text in every mode (reversed in Light), `rounded-tile` (a pill on hero headers), 36px high.
- **Secondary:** the active card tone with bright ink; hover one tone lighter.
- **Ghost:** no fill; hover takes the hover card tone.
- **Focus:** a 2px ring in the mode accent, offset 2px from the button so it stays visible on the white fill; at least 3:1 against the background. Disabled: Ink Disabled text, no fill change.

### Chips (filters)

- **Style:** pill, 4px × 12px padding, card fill, 1px seam, `text-caption` medium in Ink. Hover takes the active card tone and bright ink.
- **State:** active is Button White with dark text.
- **Segmented tabs** (Home date range): pills in one pill frame; the selected one is light with dark text.

### Panels and tiles

- **Corners:** 22px (`rounded-panel`).
- **Background:** the card tone on the window.
- **Border:** 1px seam, the hover seam on hover.
- **Heading:** bright Geist in sentence case (`SectionTitle`); no bar or line beside it.
- **Padding:** `--theme-space-panel`.

### Shortcut tiles

- **Shape:** 9px corners, 12px padding, a 1px seam; hover takes the hover card tone and the hover seam and lifts 3px.
- **Signature:** the icon sits in a 1px frame in the tile accent at 42%, and a 5px diamond in the tile accent leads the title. Title in Geist 15px semibold, caption in Ink Muted 12px. A `.tier` badge (3px corners, Geist 12px bold) may sit at the top.

### Inputs / Fields

- **Style:** 9px corners, card fill, 1px seam, bright ink text. Selects carry an inline chevron.
- **Focus:** the border takes the mode accent; no glow.

### Navigation

- **Rail, expanded:** brand, the current scope tile (it opens a menu with both modes; a plain tile when All is off), Home, every page listed under Live, Account, Analytics and Collect, then Tools, Storage and Help. The Dev tab, when on, is a button in the top bar.
- **Rail, collapsed:** 86px wide: the logo, Home, one button per group, then Tools, Storage and Help, each an icon over a short label. No scope tile. The current button is a filled slab with an accent icon.
- **Menu:** on the collapsed rail a group opens a 244px list to its right, level with its button, with the group title and its pages. It closes after a pick, on a click outside and on Esc, and never pushes the page.
- **In game:** a small pulsing dot on Live Game (on the Live button when collapsed).

### Header art

- **Where:** page headers (`PageHeader`, `StatHeader`, Home) draw a champion splash behind the title, faded into the window (in Light the header is a dark slab and the art ends with it).
- **Art button:** a pill in the top right corner opens a panel to pick the champion, skin, full or centered splash, position and zoom; **Original art** restores the automatic pick. One choice is saved per page. A header that already shows a match or champion has no button.
- **Sources:** the default skin uses the League wiki HD splash at 2560px (`useSplashSrc`), with the Data Dragon splash (1215×717) when the wiki has none. Other skins and centered art come from CommunityDragon (up to 1280×720), which wide windows upscale.

### Icons

Game icons are large enough to recognise at a glance: `ChampionIcon` 40px and `ItemIcon` 32px by default, augments 30–44px in match rows and cards, 48–90px for the hero of a detail view. Do not shrink them to fit more columns; drop or wrap a column instead.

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

- **Do** use the window black and the card tone with a 1px seam for every panel.
- **Do** use the shared corner sizes for list items, controls, panels and tiles.
- **Do** make the primary button white with dark text in every mode of the dark theme, and let `--theme-button` reverse it in Light.
- **Do** check a new view in both themes.
- **Do** colour every graded value with the quality ladder, average in lilac, and give perfect results animated gold.
- **Do** make charts and percentage bars green or red by whether the result is good, unless the series is a category.
- **Do** build cards from `.app-tile` or `.glass-card`, and give a clickable card `rounded-card` or `rounded-panel` on a link or button so it lifts.
- **Do** right-align numeric table columns in IBM Plex Mono and use Geist for hero values and Rift Rating badges.
- **Do** mark sorting, focus and selection with the mode accent.
- **Do** respect the Animations switch and system reduced motion in page transitions, hover effects and status indicators. Keep visible loading spinners moving.
- **Do** keep a visible keyboard focus ring on every interactive element.
- **Do** mark every warning in Warning Yellow; use the mode accent for a neutral prompt or retry link.
- **Do** set dark On Win / On Loss / On Ace text on solid result and ACE fills instead of a hex in the component.

### Don't:

- **Don't** move, enlarge or brighten a dense row on hover, or reveal its art; a colour change is enough.
- **Don't** add resting shadows, glow or gradient borders to panels, or glass outside header controls and the top bar.
- **Don't** lift a card that cannot be clicked, tint card fills per section, or give sections their own colour.
- **Don't** give a component its own hover or popup timing.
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

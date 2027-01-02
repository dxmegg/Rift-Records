---
name: "Rift Records"
description: "A Windows archive for League of Legends matches, with a dark violet theme and a light option."
colors:
  window-black: "#07050b"
  sidebar-black: "#09060e"
  card: "#0e0a16"
  card-hover: "#161021"
  card-active: "#221834"
  seam: "rgba(178, 148, 232, 0.12)"
  seam-hover: "rgba(150, 95, 240, 0.55)"
  ink-bright: "#f6f3fc"
  ink: "#b4aac8"
  ink-muted: "#857a9f"
  ink-disabled: "#71717a"
  primary-button: "#6d35c9"
  on-primary-button: "#ffffff"
  accent-default: "#6d35c9"
  victory-green: "#2f9e6a"
  win-mint: "#5ed8aa"
  defeat-red: "#e84057"
  defeat-red-text: "#ff6b7e"
  prestige-gold: "#e6bc63"
  assist-blue: "#4db8ff"
  warning-yellow: "#facc15"
  on-win: "#0b1a14"
  on-loss: "#2a0710"
  ace: "#f472b6"
  on-ace: "#150c33"
  slate: "#64748b"
  quality-poor: "#f05252"
  quality-fair: "#cbc8d8"
  quality-good: "#4ade80"
  quality-great: "#60a5fa"
  quality-elite: "#ff8a3d"
  accent-bright: "#a66bff"
  lavender: "#c7a6ff"
typography:
  display:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(32px, calc(var(--cw, 1200px) * 0.024), 48px)"
    fontWeight: 650
    lineHeight: 1.01
  section:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(20px, calc(var(--cw, 1200px) * 0.0158), 31px)"
    fontWeight: 600
  title:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(16px, calc(var(--cw, 1200px) * 0.01077), 18px)"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(14px, calc(var(--cw, 1200px) * 0.00957), 16px)"
    fontWeight: 400
    lineHeight: 1.45
  caption:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(13px, calc(var(--cw, 1200px) * 0.00837), 14px)"
    lineHeight: 1.4
  panel-heading:
    fontFamily: "Geist Variable, Geist, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(18px, calc(var(--cw, 1200px) * 0.01495), 30px)"
    lineHeight: 1.2
  numeric:
    fontFamily: "IBM Plex Mono, Consolas, monospace"
    fontWeight: 500
rounded:
  item: "4px"
  button: "6px"
  card: "8px"
  panel: "10px"
  inner: "6px"
  pill: "9999px"
spacing:
  gap: "clamp(16px, calc(var(--cw, 1200px) * 0.0142), 30px)"
  panel: "clamp(18px, calc(var(--cw, 1200px) * 0.017), 34px)"
components:
  button-primary:
    backgroundColor: "{colors.primary-button}"
    textColor: "{colors.on-primary-button}"
    rounded: "{rounded.button}"
    height: "36px"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.ink-bright}"
    rounded: "{rounded.button}"
    height: "36px"
    padding: "8px 16px"
  chip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.item}"
    padding: "4px 12px"
  chip-active:
    backgroundColor: "color-mix(in srgb, #6d35c9 30%, transparent)"
    textColor: "{colors.ink-bright}"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink-bright}"
    rounded: "{rounded.button}"
    padding: "6px 12px"
  nav-item:
    textColor: "{colors.ink}"
    rounded: "{rounded.item}"
    height: "35px"
    padding: "0 12px"
  nav-item-active:
    backgroundColor: "{colors.card-active}"
    textColor: "{colors.ink-bright}"
  panel:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel}"
  tile:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.panel}"
    padding: "{spacing.panel}"
  match-rating:
    rounded: "{rounded.button}"
    height: "26px"
    padding: "0 6px"
---

# Design System: Rift Records

> Reviewed 2026-12-27 against `redesign` at `c585a7a0`, after v1.3.11. Frontmatter and [Impeccable previews](.impeccable/design.json) represent the default Dark theme. The renderer defines the cascade and saved overrides. [Base CSS](src/renderer/global.css) · [Dark overrides](src/renderer/theme-experiment.css) · [Appearance settings](src/renderer/lib/appearance.ts)

## Overview

**Creative North Star: "The Obsidian Archive"**

Rift Records layers matte surfaces over a near-black window in Dark. Champion art anchors selected headers. The interface favours quick scanning between games, with room for dense tables and comparisons. Colour marks selection, match results and the quality of a stat.

**Key Characteristics:**

- Near-black window and violet-tinted cards in Dark, with compact 4–10px corners.
- Geist for headings and body text, IBM Plex Mono for tabular data.
- Champion splash art for orientation, game icons for recognition.
- Dense rows keep their position on hover. Clickable expanded cards can lift.

### Surfaces

Use `data-surface="operate"` on dense rows and toolbars. Tables, including `role="table"`, inherit the same shared hover resets. Live Game, Trends and dense tools can use the marker for the full view. Home, Your Profile, entity details, Tier List and Records can combine an art-led header or lead stat with dense data below it.

## Colors

### Accent and match scope

**The One Accent Rule.** Use the appearance accent for selection and focus. Match scopes share the accent setting.

The Dark default uses violet ({colors.accent-default}), with brighter marks in {colors.accent-bright} and {colors.lavender}. **Settings → Appearance** offers violet, blue, amber and pink. The selection accent follows the user choice. The primary action uses `--theme-button` and `--theme-on-button`, violet with white text in Dark. In Light, ordinary controls use near-black with white text. Primary actions inside dark art regions can use white with dark text, as on Home and in the Match History calendar.

### Surfaces and ink

| Role                               | Dark                            | Light                           |
| ---------------------------------- | ------------------------------- | ------------------------------- |
| Window                             | `#07050b`                       | `#eeeef2`                       |
| Rail                               | `#09060e`                       | `#ffffff`                       |
| Card, hover, active                | `#0e0a16`, `#161021`, `#221834` | `#ffffff`, `#f4f4f7`, `#e4e4ea` |
| Bright, ordinary and secondary ink | `#f6f3fc`, `#b4aac8`, `#857a9f` | `#17171c`, `#4b4a55`, `#6b6b75` |
| Primary action fill outside art    | `#6d35c9`                       | `#17171c`                       |

[`main.tsx`](src/renderer/main.tsx) imports `theme-experiment.css` after `global.css`. In Light, `.on-art` keeps the dark treatment where text sits over art, while `.keep-white` preserves white text on a solid fill. The `--theme-game-mix` token adapts fixed game palettes for Light.

### Results and quality

**The Meaning Colour Rule.** Use semantic tokens for game results, quality grades and warnings. Reserve chart series colours for the data marks they identify.

- Use `--theme-win` for win text and `--theme-loss-text` for loss text. Use the result fills and their `--theme-on-win`, `--theme-on-loss` and `--theme-on-ace` foreground tokens on solid badges. The ACE token is pink in Dark and violet in Light. Remakes use neutral ink.
- Warnings use `--theme-warning`. Failed reads use [`ReadError`](src/renderer/components/ReadError.tsx) with semantic loss text and an optional Retry chip.
- Use [`gamePalettes.ts`](src/renderer/lib/gamePalettes.ts) for game-defined colours such as augment rarities and rune trees. [`check-colors.mjs`](scripts/check-colors.mjs) checks renderer TypeScript for raw hex colours and records the existing exceptions.
- Quality uses six grades: poor, fair, good, great, elite and prestige. The fair colour is muted lilac in Dark. Rift Rating is 0–100 with lower bounds of 50, 70, 85, 95 and 100. KDA and DPM use per-mode thresholds. A win rate with a game count needs at least 10 games and blends with a 10-game prior for the grade. Mixed-mode win rates use neutral ink. [Quality thresholds](src/renderer/lib/quality.ts) · [Quality tooltip](src/renderer/components/QualityValue.tsx)

**The Prestige Rule.** Gold marks prestige in interface stats, including perfect ratings and MVP. Game-defined palettes can independently use gold for game content.

## Typography

- **Display and body:** bundled Geist, also used for hero figures and match rating badges.
- **Numeric:** use IBM Plex Mono for dense numeric tables where the table uses the mono treatment. Match History cards use Geist with tabular figures for KDA, damage, gold and other headline metrics.
- **Header:** `--rr-display` (32–48px in Dark, 72–175px in Light) on headers that use the token. `text-hero-stat` and `text-lead` set prominent values, `text-section` sets section titles, and `text-body` (14–16px) and `text-caption` (13–14px) set reading sizes. Home uses a smaller, separately sized Last session heading.

**The Neutral Page Heading Rule.** Use bright ink for page and panel headings. Apply grade and result colours to the data.

## Layout

[`AppShell`](src/renderer/components/AppShell.tsx) measures the content area as `--cw`, which drives page gutters, panel padding (18–34px) and panel gaps (16–30px). Home sets its own compact 12px gap and 14px tile padding. The title bar is 56px high. The sidebar is 204–248px expanded and 86px collapsed. The [main window](src/main/index.ts) has a 1440 × 600 minimum. Test narrow and wide layouts with the user's interface scale in mind.

### Navigation

The expanded rail contains Home, a match scope tile, and collapsible groups for Live, Account, Analytics, Tier List, Leaderboards and Collection. Rank thresholds, Tools, Storage and Help sit below them. The Dev entry uses the top bar when enabled. In the collapsed rail, group icons open flyouts beside the rail.

The scope chooser is available in the top bar with the rail expanded or collapsed. The expanded rail also has an illustrated shortcut to the same options. The chooser offers ARAM Mayhem (default), ARAM, Summoner's Rift, Ranked and Arena. **All matches** appears when enabled in Settings. Each mode tile has a label, description, champion art and a selection indicator. [Rail](src/renderer/components/Rail.tsx) · [Navigation groups](src/renderer/components/Sidebar.tsx) · [Modes](src/renderer/lib/dataMode.ts)

### Appearance

**Settings → Appearance** stores Dark, Light or System, four accent choices, Normal or Compact list density, 90/100/110% interface scale, and splash art brightness (30–150%) or off. Defaults are Dark, violet, Normal, 100% scale, art on at 100% brightness, and animations on. The system theme follows Windows. On supported pages, use the Change header art icon in the top-right of the header. The picker offers places or champions, with skin and framing controls for champion art. [Appearance options](src/renderer/lib/appearance.ts) · [Header art](src/renderer/components/ProfileSplash.tsx)

### Motion

CSS owns the shared 180ms hover, 220ms popup and ease-out curve. The rail highlight and grouped filter underline slide at 250ms. Clickable cards may lift 4px and shortcut tiles 3px. Tables and dense regions use tone for hover. Sections can enter in sequence. Match History rows appear together without individual entrance animations. The Animations switch and system reduced motion suppress decorative transitions, with loading spinners retained. [Motion CSS](src/renderer/global.css) · [Motion helpers](src/renderer/lib/motion.ts)

## Elevation & Depth

**The Solid Material Rule.** Layer matte panels with card tones and seams. Floating menus, lifted cards and controls over art may use depth effects.

Dark adds a stronger violet seam to some outer tiles and cards. Floating menus use shadows. Header art can fade into the Dark canvas. In Light, an art-led header can retain its dark foreground treatment with the image ending at the panel edge.

## Shapes

| Token           | Dark | Light | Role                                        |
| --------------- | ---- | ----- | ------------------------------------------- |
| `rounded-item`  | 4px  | 3px   | Filters, rail rows, small marks             |
| `rounded-tile`  | 6px  | 9px   | Standard buttons, inputs and shortcut tiles |
| `rounded-card`  | 8px  | 14px  | Cards and match panels                      |
| `rounded-panel` | 10px | 22px  | Large panels and flyouts                    |
| `rounded-inner` | 6px  | 14px  | Nested surfaces and scope tiles             |

Light rounds eligible text-only controls into pills. Content panels use thin seams.

## Components

| Pattern                                                                                                                                                                          | Use                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Button](src/renderer/components/ui/button.tsx)                                                                                                                                  | Default, outline and ghost variants. Standard height 36px, small 32px. Use the paired action tokens and preserve the focus ring.                                                                                                                                                                                                                      |
| [FilterChip](src/renderer/components/FilterChip.tsx), [FilterSelect](src/renderer/components/FilterSelect.tsx), [SegmentedControl](src/renderer/components/SegmentedControl.tsx) | Chips for a short fixed set, menus for longer lists and segment groups for switching views. Dark styles selected action-tone chips and tabs with an accent tint and 2px underline. In Light, selected filters can use a solid action fill. Groups using `.rr-slide`, such as the result filter in Match History, retain the underline in both themes. |
| [Panel](src/renderer/components/Panel.tsx), [StatCard](src/renderer/components/StatCard.tsx)                                                                                     | Shared surface and stat patterns. Panels use the card tone and shared padding.                                                                                                                                                                                                                                                                        |
| [StatHeader](src/renderer/components/StatHeader.tsx), [ProfileSplash](src/renderer/components/ProfileSplash.tsx)                                                                 | Key page title, art and summary data. The Art picker selects a champion, skin and framing. [Splash sources](src/renderer/hooks/useSplashSrc.ts)                                                                                                                                                                                                       |
| [MatchLayout](src/renderer/components/MatchLayout.tsx)                                                                                                                           | Shared panel, rating badge and segmented selector for [Match Details](src/renderer/pages/MatchDetailPage.tsx) and [Last Game](src/renderer/components/live/LiveLastGame.tsx). Available views depend on the source data.                                                                                                                              |
| [EmptyState](src/renderer/components/EmptyState.tsx), [ReadError](src/renderer/components/ReadError.tsx)                                                                         | Keep loading, empty results and failed reads distinct. Offer Retry where the read can be repeated.                                                                                                                                                                                                                                                    |

### Header art and icons

Use the Change header art icon on headers that support a saved choice. A hero tied to a specific match or champion uses its own champion art. Default skins request the League wiki HD splash with a Data Dragon fallback. Other skins and centered art use CommunityDragon. [Art picker](src/renderer/components/ProfileSplash.tsx) · [Splash sources](src/renderer/hooks/useSplashSrc.ts)

Render game icons through the shared components. Champion portraits default to 40px and item icons to 32px. Wrap or hide lower-priority columns before shrinking game icons in a dense view. [Champion icon](src/renderer/components/ChampionIcon.tsx) · [Item icon](src/renderer/components/ItemIcon.tsx)

### Tables and data marks

- Use a left-aligned name or entity column and right-aligned numeric columns. Keep thin row seams and an accent for sorting or selection. Standard table hover adds a light tint and a 2px leading edge.
- Match History groups matches by day. Build, Augments and Multikills each get a column from 1100px of **list width**. Below that, they move below the main metrics within each card. At 1400px of list width the columns get roomier. At 1440 × 600 and 100% scale the tested expanded rail left about 1128px for the list. At 110% it left about 1021px, and collapsing the rail increased it to about 1131px. Keep the game count visible beside rates.
- Draw win/loss, quality grades, changes and percentages with their existing tokens. The prestige value uses the shared gold sweep and has a static reduced-motion variant.
- Keep local Personal Best and online Records under their existing, separate destinations. Tier List has Best Champions, Most Picked, Best Items and Best Runes. Online Ranking and Records sit under Leaderboards.

## Do's and Don'ts

### Do

- **Do** use shared theme tokens and check both themes when adding a view.
- **Do** use the shared filter, panel and header components and keep keyboard focus visible.
- **Do** respect reduced motion and keep loading indicators visible.
- **Do** show the sample size with percentages and use separate loading, empty and failed-read states.
- **Do** give sortable numeric columns consistent alignment.

### Don't

- **Don't** add raw hex colours to renderer components. Use shared CSS tokens or the game palette.
- **Don't** move or enlarge dense rows on hover.
- **Don't** add decorative glows or gradient borders to shared surfaces.
- **Don't** assign a win or loss colour to a remake.
- **Don't** use Riot logos or brand marks as interface decoration.

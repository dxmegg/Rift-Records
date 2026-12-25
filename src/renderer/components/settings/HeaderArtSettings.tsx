import { artStyle, useHeaderArt } from "../ProfileSplash";
import { Section } from "./parts";

// Pages whose header offers the art button: route segment, page name, the header's own champion.
// Home has no fixed champion (it follows the last match). Dev-only pages are left out.
const PAGES: [segment: string, name: string, artKey?: string][] = [
  ["home", "Home"],
  ["test", "Live Game", "Ahri"],
  ["match-history", "Match History", "Ashe"],
  ["champions", "Champions", "Katarina"],
  ["items", "Items", "Garen"],
  ["augments", "Augments", "Senna"],
  ["runes", "Runes", "Ryze"],
  ["masteries", "Masteries", "Aatrox"],
  ["friends", "Friends & Foes", "Thresh"],
  ["trends", "Trends", "Lux"],
  ["records", "Records", "Jhin"],
  ["achievements", "Achievements", "Garen"],
  ["misc", "Others’ picks", "Akali"],
  ["data", "Storage", "Bard"],
  ["help", "Help", "Soraka"],
  ["tools", "What makes your score", "Viktor"],
  ["settings", "Settings", "Orianna"],
  ["whats-new", "What’s new", "Zoe"],
];

function HeaderRow({ segment, name, artKey }: { segment: string; name: string; artKey?: string }) {
  const { art, place, pref, reset, picker } = useHeaderArt(artKey, segment);
  const shown = art ?? (place ? { src: place, x: 50, y: 50, zoom: 100, cover: true } : null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {shown ? (
        <div className="h-12 w-36 shrink-0 overflow-hidden rounded-inner">
          <div className="rr-art h-full w-full bg-no-repeat" style={artStyle(shown)} />
        </div>
      ) : (
        <div className="flex h-12 w-36 shrink-0 items-center justify-center rounded-inner border border-line text-caption text-lol-text">
          Last champion
        </div>
      )}
      <span className="min-w-0 flex-1 font-display text-body font-semibold text-lol-text-bright">
        {name}
      </span>
      {picker}
      <button
        type="button"
        onClick={reset}
        disabled={!pref}
        className="h-8 rounded-item border border-white/15 bg-black/40 px-3 font-display text-caption font-semibold text-lol-text transition-colors enabled:hover:text-lol-text-bright disabled:opacity-40"
      >
        Reset
      </button>
    </div>
  );
}

export function HeaderArtSettings() {
  return (
    <Section title="Headers">
      {PAGES.map(([segment, name, artKey]) => (
        <HeaderRow key={segment} segment={segment} name={name} artKey={artKey} />
      ))}
    </Section>
  );
}

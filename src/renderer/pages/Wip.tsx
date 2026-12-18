import { Link } from "react-router-dom";
import { ModePicker } from "../components/ModePicker";
import { Panel } from "../components/Panel";
import { SectionTitle } from "../components/SectionTitle";
import { useActiveMode } from "../hooks/useActiveMode";

// Folders for what is not finished: each one opens the page holding it
const FOLDERS = [
  {
    to: "/wip/random",
    name: "Random panels",
    kind: "Working panels",
    text: "Panels taken off Live Game and Home",
  },
  {
    to: "/wip/post-game",
    name: "Post-game data",
    kind: "Raw data",
    text: "Raw data captured after each game",
  },
  { to: "/debug", name: "Your Profile Redesign", kind: "Demo", text: "Preview with template data" },
  { to: "/challenges", name: "Challenges", kind: "Working page", text: "Your challenge progress" },
  { to: "/runes", name: "Runes", kind: "Working page", text: "Win rates of the runes you used" },
  { to: "/season-recap", name: "Season Recap", kind: "Empty draft", text: "No content yet" },
];

export default function Wip() {
  const [mode] = useActiveMode();
  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <h1 className="font-display text-headline font-bold leading-none text-lol-text-bright">
        Dev tab
      </h1>
      <Panel>
        <SectionTitle>Data mode</SectionTitle>
        <ModePicker />
      </Panel>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {/* Mayhem has no runes */}
        {FOLDERS.filter((folder) => !(mode === "mayhem" && folder.to === "/runes")).map(
          ({ to, name, kind, text }) => (
            <Link
              key={to}
              to={to}
              className="rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
            >
              <Panel variant="tile" className="h-full transition-transform">
                <div className="text-label font-bold uppercase tracking-widest text-fg-subtle">
                  {kind}
                </div>
                <div className="font-display text-title font-bold text-lol-text-bright">{name}</div>
                <div className="mt-1 text-caption text-lol-text">{text}</div>
              </Panel>
            </Link>
          ),
        )}
      </div>
    </div>
  );
}

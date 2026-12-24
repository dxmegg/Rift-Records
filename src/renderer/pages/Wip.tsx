import { PageHeader } from "../components/SplashHero";
import { Link } from "react-router-dom";
import { ModePicker } from "../components/ModePicker";
import { Panel } from "../components/Panel";

import { useActiveMode } from "../hooks/useActiveMode";

// Folders for what is not finished: each one opens the page holding it
const FOLDERS = [
  {
    to: "/wip/collected-data",
    name: "Collected data",
    kind: "Reference",
    text: "What the app stores and where it comes from",
  },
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
      <PageHeader titleStyle="utility" artKey="Ekko" title="Dev tab">
        <div className="flex flex-wrap items-center gap-4 rounded-panel bg-lol-card/80 px-5 py-3">
          <span className="text-panel font-semibold">Data mode</span>
          <ModePicker />
        </div>
      </PageHeader>
      <div
        className={`grid grid-cols-2 gap-3 md:grid-cols-3 ${mode === "mayhem" ? "xl:grid-cols-5" : "xl:grid-cols-6"}`}
      >
        {/* Mayhem has no runes */}
        {FOLDERS.filter((folder) => !(mode === "mayhem" && folder.to === "/runes")).map(
          ({ to, name, kind, text }) => (
            <Link
              key={to}
              to={to}
              className="rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
            >
              <Panel variant="tile" className="h-full min-h-48 hover:bg-card-active">
                <div className="text-body font-medium mb-8 text-fg-subtle">{kind}</div>
                <div className="font-display text-title font-semibold text-lol-text-bright">
                  {name}
                </div>
                <div className="mt-1 text-body text-lol-text">{text}</div>
              </Panel>
            </Link>
          ),
        )}
      </div>
    </div>
  );
}

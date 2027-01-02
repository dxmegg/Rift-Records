import { LADDER_ELITE_RV } from "../../shared/ladder";
import { useActiveMode } from "../hooks/useActiveMode";
import { useShowAllMode } from "../hooks/useShowAllMode";
import { MODE_IDS, MODES, type DataMode } from "../lib/dataMode";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { formatNumber } from "../lib/format";
import { Check, Crown } from "lucide-react";

const MODE_ART: Record<DataMode, string> = {
  mayhem: "Jinx",
  aram: "Braum",
  sr: "Garen",
  ranked: "Yasuo",
  arena: "Draven",
  all: "Ashe",
};

export function ModeTiles({ onPick }: { onPick: () => void }) {
  const [mode, setMode] = useActiveMode();
  const [showAll] = useShowAllMode();
  return (
    <div className="grid grid-cols-1 gap-2" role="group" aria-label="Match scope">
      {MODE_IDS.filter((id) => showAll || id !== "all").map((id) => {
        const active = mode === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => {
              setMode(id);
              onPick();
            }}
            className={`on-art relative flex h-[66px] flex-col items-start justify-center gap-0.5 overflow-hidden rounded-inner border px-4 text-left text-caption font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender [@media(max-height:745px)]:h-[54px] ${
              active
                ? "border-white/40 bg-card-active text-lol-text-bright"
                : "border-line bg-lol-card text-lol-text hover:text-lol-text-bright"
            }`}
          >
            <img
              src={CHAMPION_SPLASH_URL(MODE_ART[id])}
              alt=""
              className={`absolute inset-0 size-full object-cover object-[70%_18%] ${active ? "opacity-85" : "opacity-55"}`}
            />
            <span className="absolute inset-0 bg-gradient-to-r from-black/90 to-black/10" />
            <span className="relative text-title text-lol-text-bright">{MODES[id].label}</span>
            <span className="relative font-normal text-lol-text-bright">
              {MODES[id].description}
            </span>
            {active ? (
              <Check
                aria-hidden
                className="absolute right-4 top-1/2 size-5 -translate-y-1/2 rounded-full bg-lavender p-0.5 text-on-button"
              />
            ) : (
              <span
                aria-hidden
                className="absolute right-4 top-1/2 size-5 -translate-y-1/2 rounded-full border border-white/40"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

// Mirrors the all-time placement rules in Rift Ladder's src/ranks.ts.
const elite = `${formatNumber(LADDER_ELITE_RV)}+`;
const thresholds = [
  ["Ascendant", `${elite} · Top 1.5%`],
  ["Sovereign", `${elite} · Top 5%`],
  ["Mythic", `${elite} · Top 10%`],
  ["Obsidian", `2,200–${formatNumber(LADDER_ELITE_RV - 1)}`],
  ["Jade", "1,800–2,199"],
  ["Cobalt", "1,400–1,799"],
  ["Brass", "1,000–1,399"],
  ["Pewter", "600–999"],
  ["Copper", "200–599"],
  ["Scrap", "0–199"],
];

export function RankGuide() {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label="Rank thresholds"
        className="flex size-[33px] shrink-0 items-center justify-center rounded-item text-lol-text outline-none hover:bg-card-active focus-visible:ring-2 focus-visible:ring-lavender"
      >
        <Crown className="size-5 shrink-0 text-lavender" />
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        align="end"
        collisionPadding={10}
        className="w-72 rounded-panel border-line bg-lol-card p-4 text-lol-text shadow-xl"
      >
        <h2 className="text-title font-semibold text-lol-text-bright">Rift Valor · RV</h2>
        <p className="my-2">
          All-time rank after 5 games in a mode. Ranking starts at Scrap II with 0 RV. Each division
          takes 100 RV. Players need the listed percentile to advance beyond Obsidian I.
        </p>
        <dl>
          {thresholds.map(([tier, range]) => (
            <div
              key={tier}
              className="flex items-center justify-between border-t border-line py-1.5"
            >
              <dt className="font-semibold text-lol-text-bright">{tier}</dt>
              <dd className="tabular-nums">{range}</dd>
            </div>
          ))}
        </dl>
      </TooltipContent>
    </Tooltip>
  );
}

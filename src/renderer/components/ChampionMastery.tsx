import ChampionIcon from "./ChampionIcon";
import { formatCompact } from "../lib/format";
import { getChampionName } from "../hooks/useChampions";
import type { ChampionData, ProfileMasteryChampion } from "../../shared/api";

export function ChampionMastery({
  rows,
  champData,
}: {
  rows: ProfileMasteryChampion[];
  champData: ChampionData;
}) {
  return (
    <div className="flex flex-col">
      {rows.map((row) => (
        <div
          key={row.championId}
          className="grid grid-cols-[38px_1fr_auto] items-center gap-3 border-t border-lol-border/40 py-2"
        >
          <ChampionIcon championId={row.championId} size={38} className="rounded-full" />
          <div>
            <b className="block font-display text-title font-semibold text-lol-text-bright">
              {getChampionName(champData, row.championId)}
            </b>
            <small className="text-body text-lol-text">
              {formatCompact(row.championPoints)} points
            </small>
          </div>
          <span className="rounded-tile border border-lol-gold/45 px-2 py-0.5 font-display text-caption font-semibold text-lol-gold">
            Level {row.championLevel}
          </span>
        </div>
      ))}
    </div>
  );
}

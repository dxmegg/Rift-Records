import {
  LADDER_RECORD_STATS,
  riotIdKey,
  type LadderRecords,
  type LadderRecordStat,
} from "../../../shared/ladder";
import { formatNumber, formatPlain, formatTimeAgo } from "../../lib/format";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import ChampionIcon from "../ChampionIcon";
import { EmptyState } from "../EmptyState";
import { Hint } from "../Hint";
import { Panel } from "../Panel";

const TITLES: Record<LadderRecordStat, string> = {
  points: "Match points",
  damage: "Damage to champions",
  damageTaken: "Damage taken",
  mitigated: "Damage self-mitigated",
  kills: "Kills",
  assists: "Assists",
  healing: "Ally heal and shield",
  cc: "Crowd control",
  gold: "Gold earned",
  pentas: "Penta kills",
};

const formatValue = (stat: LadderRecordStat, value: number) => {
  if (stat === "points") return formatPlain(value, 1);
  if (stat === "cc") return `${formatNumber(Math.round(value))} s`;
  return formatNumber(value);
};

export function Records({ data, own }: { data: LadderRecords; own: ReadonlySet<string> }) {
  const champions = useChampionData();
  if (LADDER_RECORD_STATS.every((stat) => !data.records[stat]?.length)) {
    return <EmptyState text="No records in this period." variant="roomy" />;
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {LADDER_RECORD_STATS.map((stat) => {
        const entries = data.records[stat] ?? [];
        return (
          <Panel key={stat}>
            <h2 className="mb-2 text-body font-semibold text-lol-text-bright">{TITLES[stat]}</h2>
            {entries.length === 0 ? (
              <p className="text-caption text-fg-subtle">No record yet.</p>
            ) : (
              <ol className="space-y-1 text-body text-lol-text tabular-nums">
                {entries.map((entry, i) => {
                  const mine = own.has(riotIdKey(entry.gameName, entry.tagLine));
                  return (
                    <li
                      key={`${entry.gameName}#${entry.tagLine}`}
                      className={`flex items-center gap-2 rounded-tile px-1.5 py-1 ${mine ? "bg-lol-crimson/10" : ""}`}
                    >
                      <span className="w-4 shrink-0 text-right text-fg-subtle">{i + 1}</span>
                      <Hint text={getChampionName(champions, entry.championId)}>
                        <ChampionIcon championId={entry.championId} size={28} />
                      </Hint>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 break-words font-semibold text-lol-text-bright">
                          {entry.gameName}
                          <span className="font-normal text-fg-subtle">#{entry.tagLine}</span>
                        </span>
                        <span className="block text-caption text-fg-subtle">
                          {formatTimeAgo(entry.playedMs)}
                          {mine && <span className="text-lavender"> · You</span>}
                        </span>
                      </span>
                      <span className="shrink-0 font-bold text-accent">
                        {formatValue(stat, entry.value)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        );
      })}
    </div>
  );
}

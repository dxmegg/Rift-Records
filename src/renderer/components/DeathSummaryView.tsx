import { useEffect, useState } from "react";
import type { DeathSummary, DeathSummaryFilter } from "../../shared/api";
import { totalDamage } from "../../shared/deaths";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { formatNumber } from "../lib/format";
import ChampionIcon from "./ChampionIcon";
import { EmptyState } from "./EmptyState";
import { FilterSelect } from "./FilterSelect";
import { LineChart } from "./LineChart";
import { SplitRow } from "./MatchDeaths";
import { Panel } from "./Panel";
import { Title } from "./live/shared";

const ROWS = 10;

const note = (text: string) => <span className="text-body text-lol-text">{text}</span>;

// Your deaths over many games. With onChampion it also offers the champion filter and the
// breakdown by your champion; without it the filter is fixed by the page around it.
export function DeathSummaryView({
  filter,
  onChampion,
}: {
  filter: DeathSummaryFilter;
  onChampion?: (championId: number | null) => void;
}) {
  const { queue, account, days, patch, championId } = filter;
  const champions = useChampionData();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  useEffect(() => window.api.onDeathProgress(setProgress), []);
  const { data, error, refetch } = useIpc<DeathSummary>(
    () => window.api.getDeathSummary(filter),
    [queue, account, days, patch, championId],
  );

  if (error)
    return (
      <Panel variant="tile">
        <p className="text-body text-lol-text">Could not load your deaths.</p>
        <button
          type="button"
          onClick={refetch}
          className="text-body text-lol-crimson-bright underline"
        >
          Try again
        </button>
      </Panel>
    );
  if (!data)
    return (
      <EmptyState
        text={
          progress && progress.done < progress.total
            ? `Reading timelines, needed once: ${progress.done} of ${progress.total}`
            : "Loading deaths…"
        }
      />
    );

  const total = totalDamage(data.split);
  const share = (part: number) => (total ? `${Math.round((part / total) * 100)}%` : "—");
  const picker = onChampion && data.yourChampions.length > 0 && (
    <FilterSelect
      value={championId ?? undefined}
      onChange={(value) => onChampion(value ?? null)}
      placeholder="All your champions"
      allowClear
      options={data.yourChampions.map((c) => ({
        value: c.championId,
        label: `${getChampionName(champions, c.championId)} (${c.games})`,
      }))}
    />
  );
  const summary = [
    `${formatNumber(data.games)} games`,
    `${formatNumber(data.deaths)} deaths`,
    data.games > 0 && `${(data.deaths / data.games).toFixed(1)} per game`,
    data.withoutTimeline > 0 && `${formatNumber(data.withoutTimeline)} games have no timeline`,
  ]
    .filter(Boolean)
    .join(" · ");

  const maxThreat = Math.max(1, ...(data?.threats ?? []).map((row) => row.damage));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        {picker}
        {note(summary)}
      </div>
      {data.deaths === 0 ? (
        <EmptyState text="No deaths with a stored timeline for these filters." />
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
          <Panel variant="tile">
            <Title aside={note("Before your deaths")}>Biggest threats</Title>
            <table className="w-full text-body">
              <thead className="text-caption text-lol-text">
                <tr>
                  <th className="py-1 text-left">Enemy champion</th>
                  <th className="text-right">Damage</th>
                  <th className="text-right">Games</th>
                  <th className="text-right">Killed you</th>
                  <th className="text-right">Per game</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {data.threats.slice(0, ROWS).map((t) => (
                  <tr key={t.championId} className="border-t border-lol-border/40">
                    <td className="py-2.5">
                      <span className="flex items-center gap-2 text-lol-text-bright">
                        <ChampionIcon
                          championId={t.championId}
                          size={38}
                          className="rounded-tile"
                        />
                        {getChampionName(champions, t.championId)}
                      </span>
                    </td>
                    <td className="relative text-right">
                      <span className="relative z-10">{formatNumber(t.damage)}</span>
                      <span
                        aria-hidden
                        className="absolute bottom-1 right-0 h-1 rounded-full bg-lol-loss/75"
                        style={{ width: `${(100 * t.damage) / maxThreat}%` }}
                      />
                    </td>
                    <td className="text-right">{formatNumber(t.games)}</td>
                    <td className="text-right">{formatNumber(t.kills)}</td>
                    <td className="text-right">{(t.kills / Math.max(t.games, 1)).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <div className="flex min-w-0 flex-col gap-3">
            <Panel variant="tile">
              <Title aside={note("Before your deaths")}>Damage types</Title>
              <div className="flex flex-col gap-5">
                <SplitRow label="All damage" split={data.split} />
                {onChampion &&
                  championId === null &&
                  data.yourChampions
                    .filter((c) => c.deaths > 0)
                    .slice(0, ROWS - 2)
                    .map((c) => (
                      <SplitRow
                        key={c.championId}
                        label={`${getChampionName(champions, c.championId)} (${c.games} games)`}
                        split={c.split}
                      />
                    ))}
              </div>
            </Panel>

            <Panel variant="tile">
              <Title
                aside={note(
                  `Turrets ${share(data.turretDamage)} · minions ${share(data.minionDamage)} of the damage`,
                )}
              >
                When you die
              </Title>
              <LineChart
                values={data.byMinute}
                xLabels={data.byMinute.map((_, minute) => `${minute} min`)}
                format={(v) => `${formatNumber(v)} deaths`}
                yFormat={formatNumber}
                color="var(--theme-loss)"
                min={0}
                height={170}
              />
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}

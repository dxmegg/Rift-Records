import { useState } from "react";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { Panel } from "../components/Panel";
import { PageHeader } from "../components/SplashHero";
import SummonerIcon from "../components/SummonerIcon";
import { useIpc } from "../hooks/useIpc";
import { formatNumber } from "../lib/format";
import {
  LADDER_BASE_URL,
  type LadderMode,
  type LadderPeriod,
  type LadderPlayer,
} from "../../shared/ladder";

const PERIODS: [LadderPeriod, string][] = [
  ["all", "All time"],
  ["30d", "Last 30 days"],
  ["7d", "Last 7 days"],
];
const MODES: [LadderMode, string, string][] = [
  ["lp", "Rift Points", "Rift Points"],
  ["total", "Total", "Total points"],
];

const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

function Row({ player: p, position }: { player: LadderPlayer; position: string }) {
  const multikills = [
    ["Penta", p.multikills.penta],
    ["Quadra", p.multikills.quadra],
    ["Triple", p.multikills.triple],
  ] as const;
  return (
    <tr className="border-t border-lol-border/40 hover:bg-card-active">
      <td className="px-3 py-1.5">{position}</td>
      <td className="px-3 py-1.5 text-left">
        <span className="flex items-center gap-2">
          <SummonerIcon iconId={p.profileIcon} size={28} />
          <span className="font-semibold text-lol-text-bright">
            {p.gameName}
            <span className="font-normal text-fg-subtle">#{p.tagLine}</span>
          </span>
        </span>
      </td>
      <td className="px-3 py-1.5 text-base font-bold text-accent">{p.score.toFixed(1)}</td>
      <td className="px-3 py-1.5">{formatNumber(p.games)}</td>
      <td className={`px-3 py-1.5 ${p.winRate >= 0.5 ? "text-positive" : "text-negative"}`}>
        {percent(p.winRate)}
      </td>
      <td className="px-3 py-1.5 text-lol-text-bright">{p.kda.toFixed(2)}</td>
      <td className="px-3 py-1.5">{percent(p.kp)}</td>
      <td className="px-3 py-1.5">{formatNumber(p.dpm)}</td>
      <td className="px-3 py-1.5">{percent(p.damageShare)}</td>
      <td className="px-3 py-1.5 text-left">
        {multikills
          .filter(([, count]) => count > 0)
          .map(([name, count]) => `${name} ×${count}`)
          .join(", ")}
      </td>
    </tr>
  );
}

export default function Ladder() {
  const [period, setPeriod] = useState<LadderPeriod>("all");
  const [mode, setMode] = useState<LadderMode>("lp");
  // Scoped to the filters, so one selection's numbers never show under another's label
  const scope = `${period}:${mode}`;
  const { data, loading, error, refetch } = useIpc(
    () => window.api.getLeaderboard(period, mode),
    [scope],
    false,
    scope,
  );
  const scoreName = MODES.find(([value]) => value === mode)?.[2] ?? "";
  const headers = [
    "#",
    "Player",
    scoreName,
    "Games",
    "Win rate",
    "KDA",
    "KP",
    "DPM",
    "DMG",
    "Multikills",
  ];

  let body;
  if (loading) body = <EmptyState text="Loading the ladder..." variant="roomy" />;
  else if (error && !data) {
    body = (
      <div className="flex flex-col items-center gap-3">
        <EmptyState text="Could not load the ladder." variant="roomy" className="w-full" />
        <FilterChip onClick={refetch}>Retry</FilterChip>
      </div>
    );
  } else if (!data) {
    body = <EmptyState text="The online ranking is not available in this build." variant="roomy" />;
  } else if (data.players.length + data.pending.length === 0) {
    body = <EmptyState text="No games in this period." variant="roomy" />;
  } else {
    body = (
      <Panel>
        {/* Its own scroll box in both directions, so the header can stick */}
        <div className="max-h-[75vh] overflow-auto">
          <table className="w-full whitespace-nowrap text-right text-body text-lol-text tabular-nums">
            <thead className="sticky top-0 z-10 bg-lol-card">
              <tr className="text-caption text-fg-subtle">
                {headers.map((header, i) => (
                  <th
                    key={header}
                    className={`px-3 py-2 font-medium ${i === 1 || i === 9 ? "text-left" : ""}`}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.players.map((p, i) => (
                <Row key={`${p.gameName}#${p.tagLine}:${i}`} player={p} position={`${i + 1}`} />
              ))}
            </tbody>
            {data.pending.length > 0 && (
              <tbody className="opacity-60">
                <tr className="border-t border-lol-border/40">
                  <th colSpan={headers.length} className="px-3 pt-4 pb-1 text-left">
                    Not ranked yet: {data.minGames} games needed
                  </th>
                </tr>
                {data.pending.map((p, i) => (
                  <Row
                    key={`${p.gameName}#${p.tagLine}:${i}`}
                    player={p}
                    position={`${p.totalGames}/${data.minGames}`}
                  />
                ))}
              </tbody>
            )}
          </table>
        </div>
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Ladder"
        subtitle="Online ARAM Mayhem ranking"
        artKey="Jinx"
        chips={false}
        actions={
          <div className="flex items-center gap-2">
            <FilterChip onClick={refetch}>Refresh</FilterChip>
            <a
              href={LADDER_BASE_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-line bg-lol-card px-3 py-1 text-caption font-medium text-lol-text hover:bg-card-active hover:text-lol-text-bright"
            >
              Open website
            </a>
          </div>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {MODES.map(([value, label]) => (
            <FilterChip key={value} active={mode === value} onClick={() => setMode(value)}>
              {label}
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {PERIODS.map(([value, label]) => (
            <FilterChip key={value} active={period === value} onClick={() => setPeriod(value)}>
              {label}
            </FilterChip>
          ))}
        </div>
      </div>
      {error && data && (
        <p role="alert" className="text-caption text-fg-subtle">
          Could not refresh the ladder. Showing the last loaded ranking.
        </p>
      )}
      {body}
    </div>
  );
}

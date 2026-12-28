import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { PlayerAvatar, RankLine, RecentLine, RvScore } from "../components/ladder/PlayerParts";
import { LadderFilters, useLadderMode } from "../components/ladder/Filters";
import { Panel } from "../components/Panel";
import { StatHeader, type HeaderStat } from "../components/StatHeader";
import { PlaceBadge } from "../components/PlaceBadge";
import { QualityValue } from "../components/QualityValue";
import { ReadError } from "../components/ReadError";
import { rateTier } from "../components/TrendRate";
import { getAccountsWithData, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { formatNumber } from "../lib/format";
import type { ChampionData } from "../lib/types";
import {
  LADDER_SITE_URL,
  ownStandings,
  riotIdKey,
  type LadderMode,
  type LadderPeriod,
  type LadderPlayer,
  type Standing,
} from "../../shared/ladder";

const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;
const SORTS = [
  ["score", "Rift Valor"],
  ["wins", "Wins"],
  ["games", "Games"],
  ["winRate", "Win rate"],
  ["kda", "KDA"],
] as const;
type Sort = (typeof SORTS)[number][0];

// Mirrors points.ts of the rift-ladder server
const RULES: [string, string][] = [
  ["Win", "Adds your Rift Rating (10 to 100) to your RV. Always a gain."],
  [
    "Loss",
    "Costs 100 minus your Rift Rating, adjusted by bonuses. The minimum is 15 RV unless your balance is lower.",
  ],
  [
    "First 10 games",
    "Placements: up to 30 extra RV on a win or up to 30 RV off the cost of a loss.",
  ],
  [
    "First 20 games",
    "Your League rank counts, the higher of Solo/Duo and Flex: from −20 for Iron, 0 for Gold, to +20 for Master and above. Unranked changes nothing.",
  ],
];

function RvExplainer({ minGames }: { minGames: number }) {
  return (
    <Panel>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-body font-medium text-lol-text-bright">
          How RV is calculated
          <ChevronDown className="size-4 shrink-0 text-lol-text transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 max-w-3xl space-y-3 text-body text-lol-text">
          <p>
            Match points are your Rift Rating, the same score as in Match History. It grades how you
            played, not the result.
          </p>
          <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
            {RULES.map(([name, rule]) => (
              <div key={name} className="contents">
                <dt className="font-medium text-lol-text-bright">{name}</dt>
                <dd>{rule}</dd>
              </div>
            ))}
          </dl>
          <p>
            AFK: in a game of 6 minutes or more, under 40 damage to champions and under 110 gold per
            minute gives at most 10 match points.
          </p>
          <p>
            A period counts only its own games. You need {minGames} games in total to be ranked.
          </p>
          <p>Normal ARAM has its own ranking with the same scoring.</p>
        </div>
      </details>
    </Panel>
  );
}

function standingText(s: Standing): string {
  if ("gamesNeeded" in s) {
    return `${s.gamesNeeded} more ${s.gamesNeeded === 1 ? "game" : "games"} to be ranked`;
  }
  const own = `#${s.place} · ${formatNumber(s.player.score)} RV`;
  if (s.gap === null) return own;
  if (s.gap === 0) return `${own} · tied`;
  if (s.place === 1) return `${own} · leading by ${formatNumber(s.gap)} RV`;
  return `${own} · ${formatNumber(s.gap)} RV behind`;
}

function Row({
  player: p,
  position,
  own,
  champions,
  mode,
}: {
  player: LadderPlayer;
  position: ReactNode;
  own: boolean;
  champions: ChampionData;
  mode: LadderMode;
}) {
  const multikills = [
    ["Penta", p.multikills.penta],
    ["Quadra", p.multikills.quadra],
    ["Triple", p.multikills.triple],
  ] as const;
  return (
    <tr className={`border-t border-line hover:bg-card-active ${own ? "bg-lol-crimson/10" : ""}`}>
      <td className="px-3 py-1.5">{position}</td>
      <td className="px-3 py-1.5 text-left">
        <span className="flex items-center gap-3">
          <PlayerAvatar player={p} champions={champions} />
          <span className="flex flex-col gap-0.5">
            <span className="flex items-center gap-2">
              <span className="font-semibold text-lol-text-bright">
                {p.gameName}
                <span className="font-normal text-fg-subtle">#{p.tagLine}</span>
              </span>
              {own && <span className="text-caption text-lavender">You</span>}
            </span>
            <RankLine player={p} />
            <RecentLine player={p} />
          </span>
        </span>
      </td>
      <td className="px-3 py-1.5 text-title font-bold text-lavender">
        <RvScore player={p} />
      </td>
      <td className="px-3 py-1.5">{p.wins === undefined ? "—" : formatNumber(p.wins)}</td>
      <td className="px-3 py-1.5">{formatNumber(p.games)}</td>
      <td className="px-3 py-1.5">
        <QualityValue tier={rateTier(p.winRate * 100, p.games, mode)} games={p.games}>
          {percent(p.winRate)}
        </QualityValue>
      </td>
      <td className="px-3 py-1.5 text-lol-text-bright">{p.kda.toFixed(2)}</td>
      <td className="px-3 py-1.5">{percent(p.kp)}</td>
      <td className="px-3 py-1.5">{formatNumber(p.dpm)}</td>
      <td className="px-3 py-1.5">{percent(p.damageShare)}</td>
      <td className="px-3 py-1.5 text-left">
        {multikills
          .filter(([, count]) => count > 0)
          .map(([name, count]) => `${name} ×${count}`)
          .join(", ") || "—"}
      </td>
    </tr>
  );
}

export default function Ranking() {
  const [mode, setMode] = useLadderMode();
  const [period, setPeriod] = useState<LadderPeriod>("all");
  const [sort, setSort] = useState<Sort>("score");
  // Scoped to the filters, so one selection's numbers never show under another's label
  const { data, loading, error, refetch } = useIpc(
    () => window.api.getLeaderboard(period, mode),
    [period, mode],
    false,
    { resource: "leaderboard", keepPreviousData: false },
  );
  const champions = useChampionData();
  // A reload with the same filter keeps the old table up, so the button says it is working
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };
  // Only marks rows: the ranking stays readable if the accounts cannot be listed
  const { data: accounts } = useIpc(getAccountsWithData, [], false);
  const own = new Set(
    (accounts ?? []).flatMap((a) =>
      a.gameName && a.tagLine ? [riotIdKey(a.gameName, a.tagLine)] : [],
    ),
  );
  const isOwn = (p: LadderPlayer) => own.has(riotIdKey(p.gameName, p.tagLine));
  const headers = [
    "#",
    "Player",
    "Rift Valor",
    "Wins",
    "Games",
    "Win rate",
    "KDA",
    "KP",
    "DPM",
    "DMG",
    "Multikills",
  ];
  const filters = (
    <LadderFilters mode={mode} onMode={setMode} timeFilter={{ period, onPeriod: setPeriod }} />
  );
  const top = data?.players[0];
  const stats: HeaderStat[] = [];
  if (data && top) {
    const ranked = data.players.length;
    // The server caps each list at 100 players.
    stats.push({ label: "Ranked players", value: ranked === 100 ? "100+" : formatNumber(ranked) });
  }
  if (data?.matches !== undefined) {
    stats.push({ label: "Games played", value: formatNumber(data.matches) });
  }
  if (top)
    stats.push({ label: "Top player", value: top.gameName, sub: `${formatNumber(top.score)} RV` });

  let body;
  if (loading) body = <EmptyState text="Loading the ranking..." variant="roomy" />;
  else if (error && !data) {
    body = <ReadError text="Could not load the ranking." onRetry={refetch} />;
  } else if (!data) {
    body = <EmptyState text="The online ranking is not available in this build." variant="roomy" />;
  } else if (data.players.length + data.pending.length === 0) {
    body = <EmptyState text="No games in this period." variant="roomy" />;
  } else {
    const standings = ownStandings(data, own);
    const position = (player: LadderPlayer) =>
      data.players.findIndex((entry) => entry.score === player.score);
    const sorted = (players: LadderPlayer[]) =>
      sort === "score" ? players : [...players].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1));
    body = (
      <>
        {data.players.length > 0 && (
          <details open>
            <summary className="w-fit cursor-pointer rounded-item px-1 text-body font-semibold text-lol-text-bright focus-visible:ring-2 focus-visible:ring-lavender">
              Top three
            </summary>
            <ol className="mt-2 grid gap-2 lg:grid-cols-3">
              {data.players.slice(0, 3).map((player, index) => (
                <li
                  key={`${riotIdKey(player.gameName, player.tagLine)}:${index}`}
                  className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-lol-card p-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <PlayerAvatar player={player} champions={champions} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-body font-semibold text-lol-text-bright">
                        <span className="shrink-0">
                          <PlaceBadge index={position(player)} />
                        </span>
                        <span className="truncate" title={`${player.gameName}#${player.tagLine}`}>
                          {player.gameName}
                        </span>
                      </p>
                      <RankLine player={player} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="text-title font-semibold text-lol-text-bright tabular-nums">
                      {formatNumber(player.score)}{" "}
                      <span className="text-caption text-lol-text">RV</span>
                    </span>
                    <span className="text-caption text-lol-text tabular-nums">
                      {percent(player.winRate)} WR · {formatNumber(player.games)}{" "}
                      {player.games === 1 ? "game" : "games"} · {player.kda.toFixed(2)} KDA
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </details>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {filters}
          <label className="text-caption lg:hidden">
            <span className="sr-only">Sort by</span>
            <select
              className="rounded-item border border-line bg-lol-card p-1.5"
              value={sort}
              onChange={(event) => {
                const next = SORTS.find(([id]) => id === event.currentTarget.value);
                if (next) setSort(next[0]);
              }}
            >
              {SORTS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {own.size > 0 && (
            <details className="relative ml-auto">
              <summary className="cursor-pointer rounded-item border border-line bg-lol-card px-3 py-2 text-caption font-semibold">
                Your accounts ({own.size})
              </summary>
              <div className="absolute right-0 z-30 mt-1 max-h-60 w-[min(22rem,75vw)] overflow-auto rounded-panel border border-line bg-lol-card p-3 shadow-lg">
                {standings.length === 0 ? (
                  <p className="text-body text-fg-subtle">
                    Your accounts are not in the top 100 lists of this period.
                  </p>
                ) : (
                  <ul className="space-y-1 text-body text-lol-text tabular-nums">
                    {standings.map((s) => (
                      <li
                        key={riotIdKey(s.player.gameName, s.player.tagLine)}
                        className="flex flex-wrap items-baseline gap-x-3"
                      >
                        <span className="font-semibold text-lol-text-bright">
                          {s.player.gameName}
                          <span className="font-normal text-fg-subtle">#{s.player.tagLine}</span>
                        </span>
                        <span>{standingText(s)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </details>
          )}
        </div>
        <div className="overflow-x-auto rounded-panel border border-line bg-lol-card">
          <table className="w-full whitespace-nowrap text-right text-body text-lol-text tabular-nums">
            <thead>
              <tr className="border-b border-line text-caption text-lol-text">
                {headers.map((header) => {
                  const key = SORTS.find(([, label]) => label === header)?.[0];
                  return (
                    <th
                      key={header}
                      scope="col"
                      aria-sort={key === sort ? "descending" : undefined}
                      className={`px-3 py-2 font-semibold ${header === "Player" || header === "Multikills" ? "text-left" : ""}`}
                    >
                      {key ? (
                        <button
                          type="button"
                          className="hover:text-lol-text-bright"
                          onClick={() => setSort(key)}
                        >
                          {header}
                          {key === sort && <span aria-hidden="true"> ↓</span>}
                        </button>
                      ) : (
                        header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sorted(data.players).map((p, i) => (
                <Row
                  key={`${p.gameName}#${p.tagLine}:${i}`}
                  player={p}
                  position={<PlaceBadge index={position(p)} />}
                  own={isOwn(p)}
                  champions={champions}
                  mode={mode}
                />
              ))}
            </tbody>
            {data.pending.length > 0 && (
              <tbody className="opacity-60">
                <tr className="border-t border-line">
                  <th
                    colSpan={headers.length}
                    className="px-3 pt-4 pb-1 text-left text-caption font-semibold text-lol-text"
                  >
                    Not ranked yet: {data.minGames} games needed
                  </th>
                </tr>
                {sorted(data.pending).map((p, i) => (
                  <Row
                    key={`${p.gameName}#${p.tagLine}:${i}`}
                    player={p}
                    position={
                      <span className="inline-grid justify-items-end gap-1">
                        {p.totalGames}/{data.minGames}
                        <progress
                          className="h-1 w-9 accent-accent"
                          value={p.totalGames}
                          max={data.minGames}
                          aria-label="Games played towards ranking"
                        />
                      </span>
                    }
                    own={isOwn(p)}
                    champions={champions}
                    mode={mode}
                  />
                ))}
              </tbody>
            )}
          </table>
        </div>
      </>
    );
  }

  return (
    <div className="space-y-4">
      <StatHeader
        large
        titleSpacing="normal"
        compactSubtitle
        stats={stats}
        title="Ranking"
        subtitle={`Online ${mode === "aram" ? "ARAM" : "ARAM Mayhem"} ranking`}
        artKey="Jinx"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <FilterChip disabled={refreshing} onClick={refresh}>
              {refreshing ? "Refreshing..." : "Refresh"}
            </FilterChip>
            <a
              href={`${LADDER_SITE_URL}/#ranking?period=${period}&mode=${mode}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-item border border-line bg-lol-card px-3 py-1 text-caption font-medium text-lol-text hover:bg-card-active hover:text-lol-text-bright"
            >
              Open website
            </a>
          </div>
        }
      />
      {(!data || data.players.length + data.pending.length === 0) && filters}
      {error && data && (
        <p role="alert" className="text-caption text-fg-subtle">
          Could not refresh the ranking. Showing the last loaded one.
        </p>
      )}
      {body}
      {data && <RvExplainer minGames={data.minGames} />}
    </div>
  );
}

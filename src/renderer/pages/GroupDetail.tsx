import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { HomeTimePeriod } from "../../shared/api";
import { qualityMode } from "../../shared/queues";
import { BackLink } from "../components/BackLink";
import { BentoStats } from "../components/BentoStats";
import ChampionIcon from "../components/ChampionIcon";
import { EmptyState } from "../components/EmptyState";
import { Panel } from "../components/Panel";
import { PeriodButtons } from "../components/PeriodButtons";
import { ReadError } from "../components/ReadError";
import ScrollMore, { SCROLL_PAGE } from "../components/ScrollMore";
import { PageHeader } from "../components/SplashHero";
import { WinRate } from "../components/TrendRate";
import { Title } from "../components/live/shared";
import { SmoothChart } from "../components/ui/chart";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useScopedIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatDate, formatGames, formatTimeAgo, kdaRatio } from "../lib/format";
import { useScopedQueue } from "../lib/historyScope";
import { runningWinRate } from "../lib/trendStats";

const CHAMPIONS_SHOWN = 5;

// One regular group: the games its members played on your team
export default function GroupDetail() {
  const { id = "" } = useParams();
  const [localQueue] = useViewState<number | undefined>("friendsExp.queue", undefined);
  const queue = useScopedQueue(localQueue);
  // Shared with the Friends list, so both count the same games
  const [timePeriod, setTimePeriod] = useViewState<HomeTimePeriod>("friends.timePeriod", "full");
  const [activeAccount] = useActiveAccount();
  const account = activeAccount === ALL_ACCOUNTS_SENTINEL ? "all" : activeAccount;
  const champions = useChampionData();
  const [visible, setVisible] = useState(SCROLL_PAGE);
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getTeammateGroup(id, queue, timePeriod, account),
    [id, queue, timePeriod, account],
  );

  const games = data?.games ?? [];
  const wins = games.filter((game) => game.win === 1).length;
  const curve = runningWinRate([...games].reverse());
  const total = (pick: (member: { kills: number; deaths: number; assists: number }) => number) =>
    (data?.members ?? []).reduce((sum, member) => sum + pick(member), 0);

  return (
    <div className="flex min-h-full w-full flex-col gap-[var(--theme-space-gap)]">
      <PageHeader
        artKey="Rakan"
        title="Group"
        subtitle={
          data
            ? data.members
                .filter((member) => member.key !== null)
                .map((member) => member.name)
                .join(", ")
            : undefined
        }
      >
        <BackLink to="/friends" label="Friends" />
        <PeriodButtons value={timePeriod} onChange={setTimePeriod} />
      </PageHeader>
      {error && !data ? (
        <ReadError text="The group could not be loaded." onRetry={refetch} />
      ) : loading ? (
        <EmptyState text="Loading…" variant="roomy" />
      ) : !data ? (
        <EmptyState
          text="This group has no games together for this mode, period and account."
          variant="roomy"
        />
      ) : (
        <>
          <BentoStats
            stats={[
              { label: "Games together", value: games.length },
              {
                label: "Win rate",
                value: (
                  <WinRate
                    rate={(wins / games.length) * 100}
                    games={games.length}
                    mode={qualityMode(queue)}
                  />
                ),
                sub: `${wins}W ${games.length - wins}L`,
              },
              {
                label: "KDA of the group",
                value: kdaRatio(
                  total((m) => m.kills),
                  total((m) => m.deaths),
                  total((m) => m.assists),
                ),
              },
              {
                label: "Last played",
                value: formatTimeAgo(games[0].game_creation),
              },
            ]}
          />
          <Panel variant="tile">
            <Title aside={<span className="text-body text-lol-text">after each game</span>}>
              Win rate over time
            </Title>
            {curve.length > 1 ? (
              <SmoothChart
                points={curve.map((point) => ({
                  label: formatDate(point.time),
                  games: point.games,
                  value: point.rate,
                  color: "var(--theme-win)",
                  detail: "win rate up to this game",
                }))}
                yMin={0}
                yMax={100}
                ticks={[0, 50, 100]}
                refValue={50}
                format={(value) => `${value.toFixed(0)}%`}
              />
            ) : (
              <EmptyState text="A few more games together are needed for a trend." />
            )}
          </Panel>
          <Panel variant="tile">
            <Title aside={<span className="text-body text-lol-text">most played together</span>}>
              Champions
            </Title>
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-3">
              {data.members.map((member) => (
                <div key={member.key ?? "you"} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-2 border-b border-line pb-1.5">
                    {member.key === null ? (
                      <b className="text-body text-lol-text-bright">You</b>
                    ) : (
                      <Link
                        to={`/friends/${encodeURIComponent(member.key)}`}
                        className="truncate text-body font-bold text-lol-text-bright hover:text-lavender"
                      >
                        {member.name}
                      </Link>
                    )}
                    <span className="shrink-0 text-caption tabular-nums text-lol-text">
                      {kdaRatio(member.kills, member.deaths, member.assists)} KDA
                    </span>
                  </div>
                  {member.champions.slice(0, CHAMPIONS_SHOWN).map((champion) => (
                    <div
                      key={champion.championId}
                      className="flex items-center gap-2 py-1.5 text-body"
                    >
                      <ChampionIcon
                        championId={champion.championId}
                        size={30}
                        className="rounded-tile"
                      />
                      <span className="min-w-0 flex-1 truncate text-lol-text-bright">
                        {getChampionName(champions, champion.championId)}
                      </span>
                      <span className="tabular-nums text-lol-text">
                        {formatGames(champion.games)}
                      </span>
                      <span className="w-16 text-right font-semibold tabular-nums">
                        <WinRate
                          rate={(champion.wins / champion.games) * 100}
                          games={champion.games}
                          mode={qualityMode(queue)}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </Panel>
          <Panel variant="tile">
            <Title>Games together</Title>
            <div className="flex flex-col gap-1.5">
              {games.slice(0, visible).map((game) => (
                <Link
                  key={game.game_id}
                  to={`/match/${game.game_id}`}
                  state={{ account: account === "all" ? game.account : account }}
                  className="flex min-w-0 items-center gap-3 rounded-card border border-line bg-black/25 px-3 py-2 transition-colors hover:border-line-hover"
                >
                  <b
                    className={`w-12 text-body ${game.win ? "text-lol-win" : "text-lol-loss-text"}`}
                  >
                    {game.win ? "Win" : "Loss"}
                  </b>
                  <span className="flex flex-1 flex-wrap gap-1.5">
                    {game.champions.map((championId, i) => (
                      <ChampionIcon
                        key={i}
                        championId={championId}
                        size={34}
                        className="rounded-tile"
                      />
                    ))}
                  </span>
                  <span className="text-body tabular-nums text-lol-text">
                    {formatDate(game.game_creation)}
                  </span>
                </Link>
              ))}
            </div>
            {visible < games.length && (
              <ScrollMore onMore={() => setVisible((count) => count + SCROLL_PAGE)} />
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

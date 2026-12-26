import type { HomeTimePeriod, ImpactSide } from "../../shared/api";
import { useScopedIpc } from "../hooks/useIpc";
import { formatGames, formatNumber, kdaRatio } from "../lib/format";
import { TREND_MIN_GAMES } from "../lib/trendStats";
import { EmptyState } from "./EmptyState";
import { Panel } from "./Panel";
import { Title } from "./live/shared";

const share = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";

function Side({ label, side }: { label: string; side: ImpactSide }) {
  const enough = side.games >= TREND_MIN_GAMES;
  return (
    <div className="min-w-0 flex-1 rounded-tile bg-black/25 p-4">
      <div className="text-body font-semibold text-lol-text-bright">{label}</div>
      <div className="mt-2 text-section font-bold tabular-nums text-lol-text-bright">
        {enough ? `${((side.wins / side.games) * 100).toFixed(1)}%` : "—"}
      </div>
      <div className="text-caption text-lol-text">
        {enough
          ? `your win rate in ${formatGames(side.games)}`
          : `${formatGames(side.games)}, ${TREND_MIN_GAMES} needed for a win rate`}
      </div>
      <div className="mt-3 text-title font-bold tabular-nums text-lol-text-bright">
        {side.games > 0 ? kdaRatio(side.kills, side.deaths, side.assists) : "—"}
      </div>
      <div className="text-caption text-lol-text">your KDA</div>
    </div>
  );
}

// Your own games with this friend on your team against the rest of them
export function FriendImpact({
  friend,
  name,
  queue,
  timePeriod,
  account,
}: {
  friend: string;
  name: string;
  queue?: number;
  timePeriod: HomeTimePeriod;
  account?: string;
}) {
  const { data, error } = useScopedIpc(
    () => window.api.getFriendImpact(friend, queue, timePeriod, account),
    [friend, queue, timePeriod, account],
  );
  if (!data)
    return (
      <Panel variant="tile">
        <EmptyState text={error ? "Could not compare your games." : "Loading…"} />
      </Panel>
    );
  const { kills } = data;
  return (
    <div className="grid grid-cols-1 gap-[var(--theme-space-gap)] lg:grid-cols-2">
      <Panel variant="tile">
        <Title>With and without them</Title>
        <div className="flex gap-3">
          <Side label="With them" side={data.together} />
          <Side label="Without them" side={data.apart} />
        </div>
      </Panel>
      <Panel variant="tile">
        <Title
          aside={
            <span className="text-body text-lol-text">
              {formatGames(kills.games)} with a timeline
            </span>
          }
        >
          Who helps whom
        </Title>
        {kills.games === 0 ? (
          <EmptyState text="No timeline saved for your games together." />
        ) : (
          <div className="flex gap-3">
            {[
              {
                label: `${name} assisted your kills`,
                part: kills.theyHelped,
                whole: kills.yours,
              },
              {
                label: `You assisted their kills`,
                part: kills.youHelped,
                whole: kills.theirs,
              },
            ].map((row) => (
              <div key={row.label} className="min-w-0 flex-1 rounded-tile bg-black/25 p-4">
                <div className="text-body font-semibold text-lol-text-bright [overflow-wrap:anywhere]">
                  {row.label}
                </div>
                <div className="mt-2 text-section font-bold tabular-nums text-lol-text-bright">
                  {share(row.part, row.whole)}
                </div>
                <div className="text-caption tabular-nums text-lol-text">
                  {formatNumber(row.part)} of {formatNumber(row.whole)} kills
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

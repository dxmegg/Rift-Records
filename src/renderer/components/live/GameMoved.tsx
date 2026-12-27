import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { LastGame } from "../../../shared/lastGame";
import { useChampionData, getChampionName } from "../../hooks/useChampions";
import { useIpc, useScopedIpc } from "../../hooks/useIpc";
import { achievementMoves, topKillers, TIERS, UNITS } from "../../lib/achievements";
import { formatCompact, formatNumber } from "../../lib/format";
import { onTheme } from "../../lib/gamePalettes";
import type { parseParticipants } from "../../lib/participants";
import ChampionIcon from "../ChampionIcon";
import { Medal } from "../Medal";
import { MatchHeading } from "../MatchHeading";
import { MatchPanel } from "../MatchLayout";

type Player = ReturnType<typeof parseParticipants>[number];

const none = (text: string) => <p className="py-2 text-body text-fg-subtle">{text}</p>;

// What the newest game changed: achievements before and after it, and who killed you most.
// It is worked out from the saved games, so a bulk import still gives this one summary.
export function GameMoved({
  game,
  players,
  self,
  queue,
  account,
}: {
  game: LastGame;
  players: Player[];
  self: Player;
  queue?: number;
  account: string;
}) {
  const champData = useChampionData();
  const totals = useScopedIpc(
    () =>
      Promise.all([
        window.api.getAchievementTotals(queue, account, game.gameId),
        window.api.getAchievementTotals(queue, account),
      ]),
    [queue, account, game.gameId],
  );
  const { data: timeline, loading } = useIpc(
    () => window.api.getTimeline(game.gameId),
    [game.gameId],
  );
  const moves = useMemo(
    () => (totals.data ? achievementMoves(totals.data[0], totals.data[1]) : null),
    [totals.data],
  );
  const killers = timeline ? topKillers(timeline.events, self.participantId) : [];

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <MatchPanel className="flex flex-col gap-3 xl:col-span-2">
        <MatchHeading title="What this game moved">
          <Link to="/achievements" className="ml-auto text-body font-semibold hover:text-lavender">
            All achievements ↗
          </Link>
        </MatchHeading>
        {!moves ? (
          none(totals.error ? "Could not read the achievements." : "Loading…")
        ) : moves.reached.length + moves.closer.length === 0 ? (
          none("No achievement moved in this game.")
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {moves.reached.map((a) => (
              <div key={a.key} className="flex items-center gap-3 rounded-tile bg-black/25 p-2.5">
                <Medal color={TIERS[a.tier].color} earned size={38} />
                <div className="min-w-0">
                  <div className="truncate text-body font-semibold text-lol-text-bright">
                    {a.name}{" "}
                    <span style={{ color: onTheme(TIERS[a.tier].color) }}>
                      {TIERS[a.tier].name} reached
                    </span>
                  </div>
                  <div className="truncate text-caption tabular-nums text-lol-text">
                    {a.description} · {formatNumber(a.value)}
                  </div>
                </div>
              </div>
            ))}
            {moves.closer.map((a) => (
              <div key={a.key} className="rounded-tile bg-black/25 p-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-body font-semibold text-lol-text-bright">
                    {a.name}
                  </span>
                  <span className="shrink-0 text-caption tabular-nums text-lol-win">
                    +{formatCompact(a.gained)} {UNITS[a.key]}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-item"
                    style={{
                      width: `${Math.min(100, a.fraction * 100)}%`,
                      backgroundColor: TIERS[a.tier + 1].color,
                    }}
                  />
                </div>
                <div className="mt-1 truncate text-caption tabular-nums text-lol-text">
                  {formatCompact(a.next - a.value)} to {TIERS[a.tier + 1].name}
                </div>
              </div>
            ))}
          </div>
        )}
      </MatchPanel>
      <MatchPanel className="flex flex-col gap-3">
        <MatchHeading title="Who killed you most" />
        {killers.length === 0
          ? none(
              loading
                ? "Loading…"
                : !timeline || timeline.events.length === 0
                  ? "No timeline saved for this game yet."
                  : "No champion killed you in this game.",
            )
          : killers.map(({ participantId, kills }) => {
              const killer = players.find((p) => p.participantId === participantId);
              return (
                <div key={participantId} className="flex items-center gap-3 py-1.5">
                  <ChampionIcon
                    championId={killer?.championId ?? 0}
                    size={36}
                    className="rounded-tile"
                  />
                  <span className="min-w-0 flex-1 truncate text-body text-lol-text-bright">
                    {getChampionName(champData, killer?.championId ?? 0)}
                  </span>
                  <span className="text-body tabular-nums text-lol-text">
                    <b className="text-lol-text-bright">{kills}</b> of {self.deaths}{" "}
                    {self.deaths === 1 ? "death" : "deaths"}
                  </span>
                </div>
              );
            })}
      </MatchPanel>
    </div>
  );
}

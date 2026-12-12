import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { MatchDetail } from "../../../shared/api";
import { MIN_CHAMPION_GAMES, standoutStat, type LastGame } from "../../../shared/lastGame";
import { readRating } from "../../../shared/opScore";
import { QUEUE_SCOPE_MAYHEM } from "../../../shared/queues";
import { useActiveAccount } from "../../hooks/useActiveAccount";
import { useActiveMode } from "../../hooks/useActiveMode";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import { useIpc, useScopedIpc } from "../../hooks/useIpc";
import {
  formatDuration,
  formatNumber,
  formatTimeAgo,
  gameEndedAt,
  kdaRatio,
} from "../../lib/format";
import { parseParticipants } from "../../lib/participants";
import AugmentIcon from "../AugmentIcon";
import ChampionIcon from "../ChampionIcon";
import ItemIcon from "../ItemIcon";
import { MatchDeaths } from "../MatchDeaths";
import { MatchPostGame } from "../MatchPostGame";
import MatchScoreboard from "../MatchScoreboard";
import { Panel } from "../Panel";
import { queueLabel } from "../QueueSelect";
import { Breakdown } from "../ScoreBreakdownTooltip";
import { SegmentedControl } from "../SegmentedControl";
import { PeakStats } from "./PeakStats";
import { Title } from "./shared";

type Tab = "overview" | "deaths" | "stats";
const TABS = [
  { value: "overview", label: "Overview" },
  { value: "deaths", label: "Deaths" },
  { value: "stats", label: "Your stats" },
] as const;

type Player = ReturnType<typeof parseParticipants>[number];

function Message({ children }: { children: ReactNode }) {
  return (
    <Panel variant="tile">
      <p className="text-body text-lol-text" role="status">
        {children}
      </p>
    </Panel>
  );
}

// `delta` is this game minus the average, already in the unit shown; `lowerIsBetter` flips the colour
function Metric({
  label,
  value,
  average,
  delta,
  unit = "%",
  lowerIsBetter = false,
}: {
  label: string;
  value: string;
  average?: string;
  delta?: number | null;
  unit?: string;
  lowerIsBetter?: boolean;
}) {
  const rounded = delta == null ? null : Math.round(delta);
  const tone = !rounded
    ? "text-lol-text"
    : rounded > 0 !== lowerIsBetter
      ? "text-lol-win"
      : "text-lol-loss-text";
  return (
    <div className="rounded-card border border-lol-border/60 bg-black/25 px-4 py-2.5">
      <div className="text-label font-bold uppercase tracking-widest text-lol-text">{label}</div>
      <div className="mt-0.5 font-display text-headline font-bold tabular-nums text-lol-text-bright">
        {value}
      </div>
      {rounded !== null && (
        <div className="text-caption tabular-nums text-lol-text">
          <span className={`font-semibold ${tone}`}>
            {rounded > 0 ? "+" : ""}
            {rounded}
            {unit}
          </span>{" "}
          vs {average}
        </div>
      )}
    </div>
  );
}

const percent = (value: number | null, average: number | null | undefined) =>
  value === null || !average ? null : ((value - average) / average) * 100;

const whole = (value: number | null) => (value === null ? "—" : formatNumber(Math.round(value)));

function HeaderTiles({ game }: { game: LastGame }) {
  const { current, baseline } = game;
  const extra = standoutStat(current, baseline);
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
      <Metric
        label="Rift Rating"
        value={whole(current.score)}
        average={whole(baseline?.score ?? null)}
        delta={
          current.score === null || baseline?.score == null ? null : current.score - baseline.score
        }
        unit=""
      />
      <Metric
        label="Damage / min"
        value={whole(current.damagePerMin)}
        average={whole(baseline?.damagePerMin ?? null)}
        delta={percent(current.damagePerMin, baseline?.damagePerMin)}
      />
      <Metric
        label="Deaths / min"
        value={current.deathsPerMin?.toFixed(2) ?? "—"}
        average={baseline?.deathsPerMin?.toFixed(2)}
        delta={percent(current.deathsPerMin, baseline?.deathsPerMin)}
        lowerIsBetter
      />
      <Metric
        label="Kill participation"
        value={current.killShare === null ? "—" : `${Math.round(current.killShare * 100)}%`}
        average={`${Math.round((baseline?.killShare ?? 0) * 100)}%`}
        delta={
          current.killShare === null || baseline?.killShare == null
            ? null
            : (current.killShare - baseline.killShare) * 100
        }
        unit=" pts"
      />
      {extra ? (
        <Metric
          label={extra === "healPerMin" ? "Healing / min" : "Damage taken / min"}
          value={whole(current[extra])}
          average={whole(baseline?.[extra] ?? null)}
          delta={percent(current[extra], baseline?.[extra])}
        />
      ) : (
        <Metric label="Damage dealt" value={whole(current.damage)} />
      )}
    </div>
  );
}

function Deaths({ gameId, players, self }: { gameId: number; players: Player[]; self: Player }) {
  // Reloads by itself: the app announces a game again once its timeline arrives
  const { data, loading } = useIpc(() => window.api.getTimeline(gameId), [gameId]);
  if (!data || data.frames.length === 0)
    return (
      <Message>
        {loading
          ? "Loading deaths…"
          : "No timeline saved for this game yet. The app downloads it while the League client is open."}
      </Message>
    );
  return <MatchDeaths data={data} players={players} player={self} />;
}

function Game({ game, detail }: { game: LastGame; detail: MatchDetail }) {
  const champData = useChampionData();
  const [tab, setTab] = useState<Tab>("overview");
  const [puuids, setPuuids] = useState<string[] | null>(null);
  useEffect(() => {
    window.api
      .getAllSummonerPuuids()
      .then(setPuuids)
      // Only the highlight of your other accounts depends on it
      .catch(() => {});
  }, []);

  const players = parseParticipants(detail.participants, puuids);
  const self = players.find((p) => p.puuid === game.puuid);
  const champion = getChampionName(champData, game.championId);
  const mode = queueLabel(detail.game.queue_id);
  if (!self) return <Message>Your row is missing from this match.</Message>;

  const win = !!self.win;
  const kills = (mine: boolean) =>
    players.filter((p) => (p.teamId === self.teamId) === mine).reduce((n, p) => n + p.kills, 0);
  const items = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => detail.stats[`item${i}` as "item0"])
    .filter((id): id is number => typeof id === "number" && id > 0);
  const rating = readRating(self.score_breakdown_json);
  const { baseline } = game;

  return (
    <>
      <Panel variant="tile" accent={win ? "var(--color-lol-win)" : "var(--color-lol-loss)"}>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="flex items-center gap-4">
            <ChampionIcon championId={game.championId} size={88} className="rounded-card" />
            <div>
              <div
                className={`font-display text-headline font-bold leading-tight ${win ? "text-lol-win" : "text-lol-loss-text"}`}
              >
                {win ? "Victory" : "Defeat"} · {formatDuration(detail.game.game_duration)}
              </div>
              <div className="font-display text-section font-bold text-lol-text-bright">
                {champion}
              </div>
              <div className="text-body text-lol-text">
                {mode} · {formatTimeAgo(gameEndedAt(detail.game))}
              </div>
            </div>
          </div>

          <div className="text-center">
            <div className="font-display text-display font-bold leading-none tabular-nums text-lol-text-bright">
              {self.kills} / <span className="text-lol-loss-text">{self.deaths}</span> /{" "}
              {self.assists}
            </div>
            <div className="mt-1.5 text-body font-semibold text-lol-text">
              {kdaRatio(self.kills, self.deaths, self.assists)} KDA
            </div>
          </div>

          {/* Arena has many teams, so there is no one score to show */}
          {!self.playerSubteamId && (
            <div className="text-center">
              <div className="text-label font-bold uppercase tracking-widest text-lol-text">
                Team kills
              </div>
              <div className="font-display text-headline font-bold tabular-nums">
                <span className={win ? "text-lol-win" : "text-lol-loss-text"}>{kills(true)}</span>
                <span className="mx-2 text-fg-subtle">:</span>
                <span className={win ? "text-lol-loss-text" : "text-lol-win"}>{kills(false)}</span>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {detail.augments.length > 0 && (
              <div className="flex gap-1.5">
                {detail.augments.map((a) => (
                  <AugmentIcon key={a.slot} augmentId={a.augment_id} size={32} />
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              {items.map((id, i) => (
                <ItemIcon key={`${id}-${i}`} itemId={id} size={30} />
              ))}
            </div>
          </div>

          <Link
            to={`/match/${game.gameId}`}
            state={{ account: game.puuid }}
            className="ml-auto rounded-tile border border-lol-border/60 bg-lol-card/40 px-3.5 py-2 text-caption font-bold uppercase tracking-wider text-lol-text transition-colors hover:border-lol-crimson/60 hover:text-lol-text-bright"
          >
            Full match
          </Link>
        </div>

        <div className="mt-4">
          <HeaderTiles game={game} />
          <p className="mt-2 text-caption text-lol-text">
            {!baseline
              ? `No earlier ${mode} games to compare with yet.`
              : baseline.scope === "champion"
                ? `Compared with your ${champion} average in ${mode}, ${formatNumber(baseline.games)} earlier games.`
                : `Compared with your ${mode} average, ${formatNumber(baseline.games)} earlier games (under ${MIN_CHAMPION_GAMES} on ${champion}).`}
          </p>
        </div>
      </Panel>

      <SegmentedControl
        label="Last game view"
        value={tab}
        onChange={(v) => v && setTab(v)}
        options={TABS}
      />

      {tab === "overview" && (
        <>
          <Panel variant="tile">
            <Title>Rating breakdown</Title>
            {rating ? (
              <div className="px-6">
                <Breakdown
                  breakdown={rating}
                  queueId={detail.game.queue_id}
                  championId={game.championId}
                  championName={champion}
                  lobby={players.length}
                />
              </div>
            ) : (
              <p className="text-body text-lol-text">No rating breakdown for this game.</p>
            )}
          </Panel>
          <MatchScoreboard detail={detail} champData={champData} puuids={puuids} />
          <MatchPostGame data={detail.postGame} players={players} />
        </>
      )}
      {tab === "deaths" && <Deaths gameId={game.gameId} players={players} self={self} />}
      {tab === "stats" && (
        <Panel variant="tile">
          <Title
            aside={<span className="text-body text-lol-text">Recorded live while you played</span>}
          >
            Your stats at the end of this game
          </Title>
          <PeakStats gameId={game.gameId} championId={game.championId} hideZero />
        </Panel>
      )}
    </>
  );
}

// The newest game of the picked mode and account, held against your earlier ones
export function LiveLastGame() {
  const [mode] = useActiveMode();
  const [activeAccount] = useActiveAccount();
  const account = activeAccount || "all";
  const queue = mode === "mayhem" ? QUEUE_SCOPE_MAYHEM : undefined;
  const last = useScopedIpc(() => window.api.getLastGame(account, queue), [account, queue]);
  const game = last.data;
  const match = useScopedIpc(
    async () => (game ? window.api.getMatchDetail(game.gameId, game.puuid) : null),
    [game?.gameId, game?.puuid],
  );

  if (last.error || match.error) return <Message>Could not load the last game.</Message>;
  if (game && match.data) return <Game key={game.gameId} game={game} detail={match.data} />;
  return <Message>{last.loading || game ? "Loading…" : "No games stored yet."}</Message>;
}

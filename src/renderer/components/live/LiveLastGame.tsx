import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { MatchDetail } from "../../../shared/api";
import {
  MIN_BASELINE_GAMES,
  standoutStat,
  type LastGame,
  type Versus,
} from "../../../shared/lastGame";
import { readRating } from "../../../shared/opScore";
import { MAYHEM_QUEUE_IDS, QUEUE_SCOPE_MAYHEM } from "../../../shared/queues";
import { useActiveAccount } from "../../hooks/useActiveAccount";
import { useActiveMode } from "../../hooks/useActiveMode";
import { MODES } from "../../lib/dataMode";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import { useIpc, useScopedIpc } from "../../hooks/useIpc";
import { formatMatchLength, formatNumber } from "../../lib/format";
import { teamOf } from "../../lib/matchPlayers";
import { parseParticipants } from "../../lib/participants";
import AugmentIcon from "../AugmentIcon";
import { FilterChip } from "../FilterChip";
import ChampionIcon from "../ChampionIcon";
import ItemIcon from "../ItemIcon";
import { MatchDeaths } from "../MatchDeaths";
import { MatchHeading } from "../MatchHeading";
import { MatchHero } from "../MatchHero";
import { MatchPanel, MatchTabs } from "../MatchLayout";
import { MatchTeamStrip } from "../MatchPlayerCards";
import { MatchPostGame } from "../MatchPostGame";
import { PageHeader } from "../SplashHero";
import { queueLabel, scopeLabel } from "../QueueSelect";
import { Breakdown } from "../ScoreBreakdownTooltip";
import { SegmentedControl } from "../SegmentedControl";
import { ShareImage, ShareStats } from "../ShareImage";
import { GameMoved } from "./GameMoved";
import { PeakStats } from "./PeakStats";

type Tab = "overview" | "deaths" | "stats";
const TABS = [
  { value: "overview", label: "Overview" },
  { value: "deaths", label: "Deaths" },
  { value: "stats", label: "Your stats" },
] as const;

type Player = ReturnType<typeof parseParticipants>[number];

function Message({ children, hero = false }: { children: ReactNode; hero?: boolean }) {
  return (
    <>
      {hero && <PageHeader artKey="Ahri" title="Last Game" />}
      <MatchPanel>
        <p className="text-body text-lol-text" role="status">
          {children}
        </p>
      </MatchPanel>
    </>
  );
}

type Tone = "good" | "bad" | "even";
const TONE = {
  good: { text: "text-lol-win", bar: "bg-lol-win", edge: "before:bg-lol-win" },
  bad: { text: "text-lol-loss-text", bar: "bg-lol-loss", edge: "before:bg-lol-loss" },
  even: { text: "text-lol-text", bar: "bg-lol-text", edge: "before:bg-lol-border" },
} as const;

// `delta` is this game minus the average, already in the unit shown; `lowerIsBetter` flips the colour
function Metric({
  label,
  value,
  average,
  delta,
  unit = "%",
  lowerIsBetter = false,
  standing,
}: {
  label: string;
  value: string;
  average?: string;
  delta?: number | null;
  unit?: string;
  lowerIsBetter?: boolean;
  // Share of the compared games this one beats, instead of a difference from their average
  standing?: { percent: number; games: number } | null;
}) {
  const rounded = delta == null ? null : Math.round(delta);
  const tone: Tone = standing
    ? standing.percent >= 50
      ? "good"
      : "bad"
    : !rounded
      ? "even"
      : rounded > 0 !== lowerIsBetter
        ? "good"
        : "bad";
  const colour = TONE[tone];
  return (
    <div className="min-w-0 px-4 py-0.5">
      <div className="text-stat-label font-[510] tracking-[-0.015em] text-lol-text-bright/85">
        {label}
      </div>
      <div className="mt-1 text-[clamp(24px,1.8vw,36px)] font-[615] leading-tight tracking-[-0.04em] tabular-nums text-lol-text-bright">
        {value}
      </div>
      {standing && (
        <div className="mt-2">
          <div className="h-1 overflow-hidden rounded-full bg-lol-border/60">
            <div
              className={`h-full rounded-item ${colour.bar}`}
              style={{ width: `${standing.percent}%` }}
            />
          </div>
          <div className="mt-1.5 text-[14px] tabular-nums text-lol-text">
            Better than <span className={`font-semibold ${colour.text}`}>{standing.percent}%</span>{" "}
            of <span className="whitespace-nowrap">{formatNumber(standing.games)} games</span>
          </div>
        </div>
      )}
      {!standing && rounded !== null && (
        <div className="mt-1 text-[14px] tabular-nums text-lol-text">
          <span className={`font-semibold ${colour.text}`}>
            {rounded === 0 ? "On par" : `${rounded > 0 ? "▲ +" : "▼ "}${rounded}${unit}`}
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
    <MatchPanel className="grid grid-cols-2 gap-y-4 divide-line px-0 py-4 sm:grid-cols-3 xl:grid-cols-5 xl:divide-x">
      <Metric
        label="Rift Rating"
        value={whole(current.score)}
        standing={
          baseline && baseline.scores > 0
            ? {
                percent: Math.round((baseline.scoresBelow / baseline.scores) * 100),
                games: baseline.scores,
              }
            : null
        }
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
    </MatchPanel>
  );
}

function Deaths({ gameId, players, self }: { gameId: number; players: Player[]; self: Player }) {
  // Reloads by itself: the app announces a game again once its timeline arrives
  const { data, loading, error, refetch } = useIpc(() => window.api.getTimeline(gameId), [gameId]);
  if (error && !data)
    return (
      <Message>
        Could not read the deaths of this game.{" "}
        <FilterChip onClick={() => void refetch()}>Retry</FilterChip>
      </Message>
    );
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

// The card "Copy as image" copies: your game, then every player by champion
function GameCard({
  detail,
  players,
  self,
  showNames,
}: {
  detail: MatchDetail;
  players: Player[];
  self: Player;
  showNames: boolean;
}) {
  const champData = useChampionData();
  const ours = (p: Player) => teamOf(p) === teamOf(self);
  const sides = [players.filter(ours), players.filter((p) => !ours(p))];
  return (
    <>
      <div className="flex items-center gap-4">
        <ChampionIcon championId={self.championId} size={64} className="rounded-tile" />
        <div className="min-w-0 flex-1">
          <div className="text-headline font-bold leading-tight text-lol-text-bright">
            {getChampionName(champData, self.championId)}
          </div>
          <div className="text-body">
            <b className={self.win ? "text-lol-win" : "text-lol-loss-text"}>
              {self.win ? "Victory" : "Defeat"}
            </b>{" "}
            · {queueLabel(detail.game.queue_id)} · {formatMatchLength(detail.game.game_duration)} ·{" "}
            {new Date(detail.game.game_creation).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </div>
        </div>
        <div className="flex max-w-[260px] flex-wrap justify-end gap-1">
          {detail.augments.map((a) => (
            <AugmentIcon key={a.slot} augmentId={a.augment_id} size={34} tip={false} />
          ))}
        </div>
      </div>
      <ShareStats
        stats={[
          { label: "K / D / A", value: `${self.kills} / ${self.deaths} / ${self.assists}` },
          { label: "Rift Rating", value: self.score?.toFixed(0) ?? "—" },
          { label: "Damage", value: formatNumber(self.totalDamageDealtToChampions) },
          { label: "Damage taken", value: formatNumber(self.totalDamageTaken) },
          { label: "Gold", value: formatNumber(self.goldEarned) },
        ]}
      />
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1">
        {sides.map((side, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-1">
            {side.map((p) => (
              <div
                key={p.participantId}
                className={`flex items-center gap-2 rounded-tile px-2 py-1 ${p === self ? "bg-lavender/20" : "bg-lol-card"}`}
              >
                <ChampionIcon championId={p.championId} size={26} className="rounded-item" />
                <span className="min-w-0 flex-1 truncate text-caption text-lol-text-bright">
                  {getChampionName(champData, p.championId)}
                  {(showNames || p === self) && p.gameName && (
                    <span className="text-lol-text"> · {p.gameName}</span>
                  )}
                </span>
                <span className="text-caption tabular-nums">
                  {p.kills} / {p.deaths} / {p.assists}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

const VERSUS_OPTIONS = [
  { value: "everyone", label: "All players" },
  { value: "mine", label: "Only you" },
] as const;

function Game({
  game,
  detail,
  account,
  queue,
  versus,
  onVersus,
}: {
  game: LastGame;
  account: string;
  queue?: number;
  detail: MatchDetail;
  versus: Versus;
  onVersus: (versus: Versus) => void;
}) {
  const champData = useChampionData();
  const [tab, setTab] = useState<Tab>("overview");
  const players = parseParticipants(detail.participants, [game.puuid]);
  const self = players.find((p) => p.puuid === game.puuid);
  const champion = getChampionName(champData, game.championId);
  const ownScope = MAYHEM_QUEUE_IDS.includes(detail.game.queue_id)
    ? QUEUE_SCOPE_MAYHEM
    : detail.game.queue_id;
  if (!self) return <Message>Your row is missing from this match.</Message>;

  const items = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => detail.stats?.[`item${i}` as "item0"])
    .filter((id): id is number => typeof id === "number" && id > 0);
  const rating = readRating(self.score_breakdown_json);
  const { baseline } = game;

  return (
    <>
      <MatchHero
        detail={detail}
        players={players}
        home={self}
        focus={self}
        account={game.puuid}
        actions={
          <>
            <ShareImage names className="!px-4 !py-2 !text-nav">
              {(showNames) => (
                <GameCard detail={detail} players={players} self={self} showNames={showNames} />
              )}
            </ShareImage>
            <Link
              to={`/match/${game.gameId}`}
              state={{ account: game.puuid }}
              className="inline-flex items-center gap-1.5 rounded-item bg-button px-4 py-2 text-nav font-medium text-on-button transition-opacity hover:opacity-90"
            >
              Full match <span aria-hidden>↗</span>
            </Link>
          </>
        }
      >
        <MatchTeamStrip players={players} self={self} remake={!!detail.game.is_remake} />
      </MatchHero>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            label="Compare with"
            value={versus}
            onChange={(v) => v && onVersus(v)}
            options={VERSUS_OPTIONS}
          />
          <p className="text-body text-lol-text">
            {!baseline
              ? `No other ${champion} games ${versus === "mine" ? "of yours " : ""}to compare with yet.`
              : `Compared with ${formatNumber(baseline.games)} other ${champion} games ${
                  versus === "mine" ? "of yours" : "from all players"
                } in ${scopeLabel(baseline.queue)}${
                  baseline.queue === ownScope
                    ? ""
                    : ` (under ${MIN_BASELINE_GAMES} in ${scopeLabel(ownScope)}, so the mode with most ${champion} games is used)`
                }.`}
          </p>
        </div>
        {detail.augments.length + items.length > 0 && (
          <MatchPanel className="flex flex-wrap items-center gap-3 px-2.5 py-2">
            {detail.augments.length > 0 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Your augments">
                {detail.augments.map((augment) => (
                  <AugmentIcon key={augment.slot} augmentId={augment.augment_id} size={28} />
                ))}
              </div>
            )}
            {items.length > 0 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Your items">
                {items.map((id, i) => (
                  <ItemIcon key={`${id}-${i}`} itemId={id} size={28} />
                ))}
              </div>
            )}
          </MatchPanel>
        )}
      </div>
      <HeaderTiles game={game} />
      <MatchTabs label="Last game view" value={tab} onChange={setTab} options={TABS} />

      {tab === "overview" && (
        <>
          <GameMoved game={game} players={players} self={self} queue={queue} account={account} />
          <MatchPanel className="flex flex-col gap-3">
            <MatchHeading title="Rating breakdown" />
            {rating ? (
              <div className="min-w-0">
                <Breakdown
                  breakdown={rating}
                  queueId={detail.game.queue_id}
                  championId={game.championId}
                  championName={champion}
                  lobby={players.length}
                  onlyPuuid={versus === "mine" ? account : undefined}
                  showPlaystyle
                />
              </div>
            ) : (
              <p className="text-body text-lol-text">No rating breakdown for this game.</p>
            )}
          </MatchPanel>
          <MatchPostGame data={detail.postGame} players={players} />
        </>
      )}
      {tab === "deaths" && <Deaths gameId={game.gameId} players={players} self={self} />}
      {tab === "stats" && (
        <MatchPanel className="flex flex-col gap-3">
          <MatchHeading
            title="Your stats at the end of this game."
            note="Recorded live while you played"
          />
          <PeakStats key={game.gameId} gameId={game.gameId} championId={game.championId} />
        </MatchPanel>
      )}
    </>
  );
}

// The newest game of the picked mode and account, held against your earlier ones
export function LiveLastGame() {
  const [mode] = useActiveMode();
  const [activeAccount] = useActiveAccount();
  const account = activeAccount || "all";
  const queue = MODES[mode].queue;
  const [versus, setVersus] = useState<Versus>("everyone");
  const last = useScopedIpc(
    () => window.api.getLastGame(account, queue, versus),
    [account, queue, versus],
  );
  // Switching the comparison reloads the game: keep the old one up so the open tab stays
  const kept = useRef<{ scope: string; game: LastGame } | null>(null);
  const scope = `${account}|${queue}`;
  useLayoutEffect(() => {
    if (last.data) kept.current = { scope, game: last.data };
    else if (!last.isFetching) kept.current = null;
  }, [last.data, last.isFetching, scope]);
  const game =
    last.data ?? (last.isFetching && kept.current?.scope === scope ? kept.current.game : null);
  const match = useScopedIpc(
    async () => (game ? window.api.getMatchDetail(game.gameId, game.puuid) : null),
    [game?.gameId, game?.puuid],
    true,
    { enabled: !!game },
  );

  if (last.error || match.error)
    return (
      <Message hero>
        Could not load the last game.{" "}
        <FilterChip onClick={last.error ? last.refetch : match.refetch}>Retry</FilterChip>
      </Message>
    );
  if (game && match.data)
    return (
      <Game
        key={game.gameId}
        game={game}
        detail={match.data}
        account={account}
        queue={queue}
        versus={versus}
        onVersus={setVersus}
      />
    );
  const empty =
    mode === "all" ? "No games stored yet." : `No ${MODES[mode].label} games stored yet.`;
  const loading = last.isFetching || (game && match.isFetching);
  return (
    <Message hero>
      {loading ? "Loading…" : game ? "Match details are no longer stored." : empty}
    </Message>
  );
}

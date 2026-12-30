import { MatchRatingBadge } from "./MatchLayout";
import { useState, type SyntheticEvent } from "react";
import { Link } from "react-router-dom";
import { ChevronRightIcon } from "./icons";
import { scoreClass, scorePillClass } from "../lib/quality";
import { formatDuration, formatNumber } from "../lib/format";
import { useIpc } from "../hooks/useIpc";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import ChampionIcon from "./ChampionIcon";
import HoverCard from "./HoverCard";
import ScorePartsCard from "./ScorePartsCard";
import { queueLabel, scopeLabel } from "./QueueSelect";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import type { MatchDetail, MatchParticipantRecord } from "../../shared/api";
import {
  readRating,
  type ScoreBreakdown,
  type ScoreComponent,
  type ScoreComponentKey,
} from "../../shared/opScore";

export const COMPONENT_LABELS: Record<ScoreComponentKey, string> = {
  kda: "KDA",
  kp: "Kill participation",
  dmg: "Damage dealt",
  taken: "Damage taken",
  heal: "Healing",
  gold: "Gold earned",
  cc: "Crowd control",
  cs: "CS per minute",
  vision: "Vision per minute",
  obj: "Objective control",
};

const LABEL = "text-caption font-medium text-lol-text";

const small = (v: number) => (v >= 100 ? formatNumber(v) : Number(v.toFixed(1)).toString());

function componentValue(c: ScoreComponent, value: number): string {
  const unit =
    c.unit ?? (c.key === "kp" ? "%" : c.key === "cs" || c.key === "vision" ? "/min" : "");
  if (unit === "%") return `${Math.round(value * 100)}%`;
  return unit ? `${small(value)} ${unit.replaceAll(" / ", "/")}` : small(value);
}

export function ScoreBreakdownTrigger({
  score,
  badge,
  compact = false,
  inline = false,
  ...target
}: {
  score: number | null;
  badge?: ScoreBreakdown["badge"];
  compact?: boolean;
  inline?: boolean;
} & ScoreTarget) {
  const [open, setOpen] = useState(false);
  if (score == null) return <span className="text-center text-lol-text">—</span>;
  // The window is portalled, but React still bubbles its events to the clickable match card
  const stop = (event: SyntheticEvent) => event.stopPropagation();

  return (
    <span className="contents" onClick={stop} onKeyDown={stop} onContextMenu={stop}>
      <Dialog open={open} onOpenChange={setOpen}>
        <HoverCard
          width={400}
          content={
            <ScorePartsCard
              gameId={target.gameId}
              participantId={target.participantId}
              account={target.account}
            />
          }
        >
          <button
            type="button"
            className="group flex cursor-pointer flex-col items-center gap-1 rounded-tile focus-visible:outline-2 focus-visible:outline-lol-crimson"
            aria-label={`Score ${score.toFixed(0)}${badge ? ` ${badge}` : ""}, show breakdown`}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            {inline ? (
              <MatchRatingBadge score={score} />
            ) : (
              <span
                className={`rounded-tile text-center font-display font-bold tabular-nums ring-1 ring-lol-text-bright/25 transition-colors group-hover:ring-lol-text-bright/70 ${compact ? "w-11 py-0.5 text-title" : "w-14 py-1.5 text-section"} ${scorePillClass(score)}`}
              >
                {score.toFixed(0)}
              </span>
            )}
            {badge && !inline && <Badge badge={badge} />}
          </button>
        </HoverCard>
        {open && (
          <DialogContent
            aria-describedby={undefined}
            className="z-[1000] flex h-[min(820px,86vh)] gap-0 overflow-hidden rounded-panel border-line bg-lol-card p-0 text-lol-text sm:max-w-[min(1250px,92vw)]"
          >
            <ScoreWindow {...target} />
          </DialogContent>
        )}
      </Dialog>
    </span>
  );
}

function Badge({ badge }: { badge: NonNullable<ScoreBreakdown["badge"]> }) {
  return (
    <span
      className={`rounded-tile px-1.5 py-px font-display text-caption font-bold tracking-wide ${
        badge === "MVP" ? "prestige-badge" : "border border-ace text-ace"
      }`}
    >
      {badge}
    </span>
  );
}

// Which player of which match the window opens on: a scoreboard row, or else the match's owner
type ScoreTarget = { gameId: number; account?: string; participantId?: number };

function ratingOf(p: MatchParticipantRecord) {
  const breakdown = readRating(p.score_breakdown_json);
  return {
    breakdown,
    score: breakdown?.score ?? p.score ?? null,
    badge: breakdown ? breakdown.badge : (p.score_badge ?? null),
  };
}

const teamOf = (p: MatchParticipantRecord) => p.playerSubteamId || p.teamId;

function ScoreWindow({ gameId, account, participantId }: ScoreTarget) {
  const { data, loading, refetch } = useIpc<MatchDetail | null>(
    () => window.api.getMatchDetail(gameId, account),
    [gameId, account],
  );
  const champData = useChampionData();
  const { data: localAccounts } = useIpc(() => window.api.getAllSummonerPuuids(), []);
  const [picked, setPicked] = useState(participantId);

  const owner = data?.participants.find((p) => p.puuid === data.viewPuuid);
  const player =
    data?.participants.find((p) => p.participantId === picked) ?? owner ?? data?.participants[0];
  if (!data || !player) {
    return (
      <div className="m-auto p-8 text-body">
        <DialogTitle className="sr-only">Score breakdown</DialogTitle>
        {loading ? (
          "Loading score…"
        ) : (
          <>
            Couldn't load this match.{" "}
            <button type="button" className="underline" onClick={() => void refetch()}>
              Retry
            </button>
          </>
        )}
      </div>
    );
  }

  const home = teamOf(owner ?? player);
  const ranked = data.participants
    .map((p) => ({ p, ...ratingOf(p) }))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const groups = [
    { label: "Your team", rows: ranked.filter((r) => teamOf(r.p) === home) },
    { label: "Opponents", rows: ranked.filter((r) => teamOf(r.p) !== home) },
  ];
  const rating = ratingOf(player);
  const artKey = champData[player.championId]?.key;

  return (
    <>
      <nav
        aria-label="Players in this match"
        className="flex w-[21%] min-w-36 max-w-64 shrink-0 flex-col gap-3 overflow-y-auto border-r border-line bg-black/20 p-3 [zoom:0.85]"
      >
        {groups.map((group) => (
          <div key={group.label} className="flex flex-col">
            <h3 className={`flex items-center justify-between px-2 pb-1 ${LABEL}`}>
              {group.label}
              {group.rows[0] && (
                <span className={group.rows[0].p.win ? "text-lol-win" : "text-lol-loss-text"}>
                  {group.rows[0].p.win ? "Win" : "Loss"}
                </span>
              )}
            </h3>
            {group.rows.map((r) => (
              <button
                key={r.p.participantId}
                type="button"
                aria-pressed={r.p === player}
                autoFocus={r.p === player}
                onClick={() => setPicked(r.p.participantId)}
                className={`flex h-10 w-full shrink-0 items-center gap-2 rounded-inner px-2 text-left text-[14px] hover:bg-lol-card-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lol-crimson ${
                  r.p === player ? "bg-lavender/15 font-semibold text-lol-text-bright" : ""
                }`}
              >
                <ChampionIcon championId={r.p.championId} size={30} className="rounded-tile" />
                <span
                  className="min-w-0 flex-1 truncate"
                  title={[getChampionName(champData, r.p.championId), r.p.gameName]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  {getChampionName(champData, r.p.championId)}
                  {r.p === owner && <span className="ml-1 text-lol-crimson-bright">· You</span>}
                </span>
                <span
                  className={`font-display text-[15px] font-bold tabular-nums ${r.score == null ? "" : scoreClass(r.score)}`}
                >
                  {r.score?.toFixed(0) ?? "—"}
                </span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col [zoom:0.85]">
        <header className="on-art relative isolate flex shrink-0 items-center gap-4 overflow-hidden px-6 py-8 pr-14">
          {artKey && (
            <img
              src={CHAMPION_SPLASH_URL(artKey)}
              alt=""
              className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover object-[50%_25%] opacity-75 [mask-image:linear-gradient(90deg,transparent,black_65%)]"
            />
          )}
          <ChampionIcon championId={player.championId} size={64} className="rounded-tile" />
          <div className="min-w-0">
            <DialogTitle className="truncate font-display text-[36px] font-bold text-lol-text-bright">
              {getChampionName(champData, player.championId)}
              {player.gameName && (
                <span className="ml-2 font-sans text-caption font-normal text-lol-text">
                  {player.gameName}
                </span>
              )}
            </DialogTitle>
            <p className="mt-1 flex flex-wrap gap-x-3 text-[14px] tabular-nums">
              <span>{queueLabel(data.game.queue_id)}</span>
              <span className={player.win ? "text-lol-win" : "text-lol-loss-text"}>
                {player.win ? "Win" : "Loss"}
              </span>
              <span>{formatDuration(data.game.game_duration)}</span>
              <span className="text-lol-text-bright">
                {player.kills} / {player.deaths} / {player.assists}
              </span>
            </p>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-7 pt-3 pb-6">
          {rating.breakdown ? (
            <Breakdown
              key={player.participantId}
              breakdown={rating.breakdown}
              queueId={data.game.queue_id}
              championId={player.championId}
              championName={getChampionName(champData, player.championId)}
              lobby={data.participants.length}
              showPlaystyle={!!player.puuid && (localAccounts?.includes(player.puuid) ?? false)}
              plain
            />
          ) : (
            <p className="mt-2 text-body">Rating breakdown unavailable.</p>
          )}
        </div>
      </div>
    </>
  );
}

const ordinalRules = new Intl.PluralRules("en", { type: "ordinal" });
const ordinalSuffix = { one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" };

// Below this many scores of one champion a percentile says more about the sample than the game
const MIN_SCORES = 20;
function ScoreStanding({
  queueId,
  championId,
  championName,
  score,
  puuid,
}: {
  queueId: number;
  championId: number;
  championName: string;
  score: number;
  // Only this account's games, instead of every player's
  puuid?: string;
}) {
  const { data, error } = useIpc(
    () => window.api.getScoreSpread(queueId, championId, puuid),
    [queueId, championId, puuid],
  );
  // The line keeps its height while loading, so the table below does not jump
  if (!data)
    return <p className="mt-1 min-h-7 text-stat-label">{error && "Comparison unavailable."}</p>;
  const scores = data.rows.reduce((sum, row) => sum + row.n, 0);
  const mode = scopeLabel(data.queue);
  if (scores < MIN_SCORES) {
    return (
      <p className="mt-1 min-h-7 text-stat-label">
        Not enough {championName} scores in {mode} to compare ({scores} of {MIN_SCORES})
      </p>
    );
  }
  const below = data.rows.reduce((sum, row) => sum + (row.score < score ? row.n : 0), 0);
  return (
    <p className="mt-1 min-h-7 text-stat-label">
      Better than <b className="text-lol-text-bright">{Math.round((below / scores) * 100)}%</b> of{" "}
      {puuid ? "your " : ""}
      {formatNumber(scores)} {championName} scores {puuid ? "" : "from all players "}in {mode}
    </p>
  );
}

export const ordinal = (place: number) => `${place}${ordinalSuffix[ordinalRules.select(place)]}`;

// Better half of the lobby is green, worse half red
function placeTone(place: number, lobby: number) {
  return place <= (lobby + 1) / 2
    ? { text: "text-lol-win", dot: "bg-lol-win" }
    : { text: "text-lol-loss-text", dot: "bg-lol-loss" };
}

const COLUMNS =
  "grid grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_4.5rem] items-center gap-x-3";

export function Breakdown({
  breakdown,
  queueId,
  championId,
  championName,
  lobby,
  onlyPuuid,
  showPlaystyle = false,
  plain = false,
}: {
  breakdown: ScoreBreakdown;
  queueId: number;
  championId: number;
  championName: string;
  lobby: number;
  // Compare with this account's games only
  onlyPuuid?: string;
  showPlaystyle?: boolean;
  // In the rating window the summary is an outlined panel rather than a filled box
  plain?: boolean;
}) {
  const [openKey, setOpenKey] = useState<ScoreComponentKey | null>(null);
  // The 10 floor, the 100 cap or the idle limit: the rows then do not add up to the score
  const clamped = Math.round(breakdown.raw) !== breakdown.score;
  // Why the player was scored with these weights
  const weights = breakdown.cls
    ? `Scored as ${breakdown.cls}: ${breakdown.styleLabel}`
    : breakdown.styleLabel;
  const size = breakdown.lobbyRank?.size ?? lobby;
  const place = breakdown.lobbyRank?.place;
  const rows = breakdown.components
    .filter((c) => c.weight >= 0.5)
    .sort((a, b) => b.weight - a.weight);
  const uncounted = breakdown.components
    .filter((c) => c.weight < 0.5)
    .map((c) => COMPONENT_LABELS[c.key]);
  const best = rows.filter((c) => c.rank != null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))[0];
  const worst = [...rows].sort((a, b) => b.weight - b.points - (a.weight - a.points))[0];
  const lost = worst ? Math.round(worst.weight - worst.points) : 0;
  const costliest = lost > 0 ? worst : undefined;
  // Praise only a top 30% place
  const strongest = best?.rank != null && best.rank <= Math.ceil(size * 0.3) ? best : undefined;
  // Everything on top of the categories, listed as rows so the points add up to the score
  const bonuses: { label: string; points: number; note?: string }[] = [
    ...(breakdown.multikill ? [breakdown.multikill] : []),
    ...(breakdown.carry
      ? [
          {
            label: "Carry",
            points: breakdown.carry.points,
            note: `${breakdown.carry.lead.toFixed(2)}× the next best damage`,
          },
        ]
      : []),
  ].filter((b) => Math.round(Math.abs(b.points)) > 0);

  return (
    <>
      <div
        className={`min-w-0 px-4 py-3 ${plain ? "rounded-card border border-line" : "rounded-inner border border-line bg-bg-base/70"}`}
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <MatchRatingBadge score={breakdown.score} />
          {place != null && (
            <span className="font-display text-title font-semibold leading-tight text-lol-text-bright">
              {ordinal(place)} of {size} in this match
            </span>
          )}
          {breakdown.badge && <Badge badge={breakdown.badge} />}
        </div>
        <ScoreStanding
          queueId={queueId}
          championId={championId}
          championName={championName}
          score={breakdown.score}
          puuid={onlyPuuid}
        />
        <p className="text-[13px] text-lol-text">
          Grades how you played, not whether you won. From 10 to 100.{" "}
          <Link
            to="/tools/score"
            className="font-semibold text-lol-crimson-bright hover:text-lol-text-bright"
          >
            How is it calculated? →
          </Link>
        </p>
      </div>

      {showPlaystyle && weights && <p className="mt-4 text-[14px]">{weights}</p>}
      {plain && (
        <p className="mt-1.5 text-body">
          {place != null && breakdown.lobbyRank && (
            <span>
              Lobby rank: {ordinal(place)} of {breakdown.lobbyRank.size}.{" "}
            </span>
          )}
          {rows.length > 0 && (
            <span>
              Most category points:{" "}
              {[...rows]
                .sort((a, b) => b.points - a.points)
                .slice(0, 3)
                .map((row) => `${COMPONENT_LABELS[row.key]} (+${row.points.toFixed(1)})`)
                .join(", ")}
              .
            </span>
          )}
        </p>
      )}
      {(strongest || costliest) && (
        <p className="mt-1.5 text-[16px] text-lol-text-bright">
          {strongest && (
            <>
              Best: <b className="text-lol-win">{COMPONENT_LABELS[strongest.key]}</b> (
              {ordinal(strongest.rank ?? 1)}).{" "}
            </>
          )}
          {costliest && (
            <>
              Most points lost:{" "}
              <b className="text-lol-loss-text">{COMPONENT_LABELS[costliest.key]}</b> (−{lost}).
            </>
          )}
        </p>
      )}

      <div role="table" aria-label="Score categories" className="mt-5">
        <div role="row" className={`${COLUMNS} px-3 pb-2 ${LABEL}`}>
          <span role="columnheader">Category</span>
          <span role="columnheader" className="text-right">
            Value
          </span>
          <span role="columnheader">Place, worst to best</span>
          <span role="columnheader" className="text-right">
            Points
          </span>
        </div>
        <div className="divide-y divide-line overflow-hidden rounded-card border border-line">
          {rows.map((c) => {
            const tone = c.rank == null ? null : placeTone(c.rank, size);
            const open = openKey === c.key;
            const detail = [
              c.key === "obj"
                ? "Objective damage plus credit for epic monster takedowns."
                : c.key === "taken"
                  ? "Damage taken plus mitigated."
                  : "",
              `Full credit at ${componentValue(c, c.reference)}.`,
              `You earned ${c.points.toFixed(1)} of ${c.weight.toFixed(1)} points.`,
              c.rank == null
                ? "No place: not every player in this match is measured in this category."
                : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <div role="row" key={c.key}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenKey(open ? null : c.key)}
                  className={`${COLUMNS} w-full px-3 py-2.5 text-left text-body transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lol-crimson`}
                >
                  <span role="cell" className="flex items-center gap-2">
                    <ChevronRightIcon
                      aria-hidden="true"
                      className={`size-4 shrink-0 text-lol-text transition-transform ${open ? "rotate-90" : ""}`}
                    />
                    <span className="font-semibold text-lol-text-bright">
                      {COMPONENT_LABELS[c.key]}
                    </span>
                  </span>
                  <span role="cell" className="text-right font-display tabular-nums">
                    {componentValue(c, c.value)}
                  </span>
                  <span role="cell" className="flex items-center gap-2">
                    {c.rank != null && tone ? (
                      <>
                        <span aria-hidden="true" className="relative mx-1 h-1.5 flex-1">
                          <i className="absolute inset-y-0 left-0 w-1/2 rounded-l-full bg-lol-loss/45" />
                          <i className="absolute inset-y-0 right-0 w-1/2 rounded-r-full bg-lol-win/45" />
                          <i
                            className={`place-dot absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${tone.dot}`}
                            style={{
                              left: `${((size - c.rank) / Math.max(1, size - 1)) * 100}%`,
                            }}
                          />
                        </span>
                        <b className={`w-11 text-right font-display tabular-nums ${tone.text}`}>
                          {ordinal(c.rank)}
                        </b>
                      </>
                    ) : (
                      <span className="ml-auto text-lol-text">—</span>
                    )}
                  </span>
                  <span role="cell" className="text-right font-display tabular-nums">
                    <b className="text-lol-text-bright">{Math.round(c.points)}</b> /{" "}
                    {Math.round(c.weight)}
                  </span>
                </button>
                {open && (
                  <p className="border-t border-lol-border/50 bg-black/25 px-4 py-3 text-[14px] leading-relaxed">
                    {detail}
                  </p>
                )}
              </div>
            );
          })}
          {bonuses.map((b) => (
            <div
              role="row"
              key={b.label}
              className="flex items-center gap-3 py-2.5 pr-3 pl-9 text-body"
            >
              <span role="cell" className="font-semibold text-lol-text-bright">
                {b.label}
              </span>
              {b.note && (
                <span role="cell" className="text-[14px] text-lol-text">
                  {b.note}
                </span>
              )}
              <span
                role="cell"
                className="ml-auto font-display font-bold tabular-nums text-lol-gold-light"
              >
                {b.points > 0 ? "+" : "−"}
                {Math.round(Math.abs(b.points))}
              </span>
            </div>
          ))}
        </div>
      </div>

      {uncounted.length > 0 && (
        <p className="mt-3 text-[13px]">Not counted: {uncounted.join(", ")}</p>
      )}

      {breakdown.flags.afk && (
        <div className="mt-3 text-[13px] font-semibold text-warning">AFK: rating limited to 10</div>
      )}

      {clamped && (
        <div className="mt-3 text-[13px] text-lol-text">
          Raw total {breakdown.raw.toFixed(1)}, limited to {breakdown.score.toFixed(0)}
        </div>
      )}
    </>
  );
}

import { useState, type ReactNode, type SyntheticEvent } from "react";
import { scoreClass, scorePillClass } from "../lib/quality";
import { formatDuration, formatNumber } from "../lib/format";
import { useIpc } from "../hooks/useIpc";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import ChampionIcon from "./ChampionIcon";
import { queueLabel } from "./QueueSelect";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import type { MatchDetail, MatchParticipantRecord } from "../../shared/api";
import {
  readRating,
  type ScoreBreakdown,
  type ScoreComponent,
  type ScoreComponentKey,
} from "../../shared/opScore";
import type { PillarScore } from "../../shared/rift-rating";

const COMPONENT_LABELS: Record<ScoreComponentKey, string> = {
  kda: "KDA",
  kp: "Kill participation",
  dmg: "Damage dealt",
  taken: "Damage taken",
  heal: "Healing & shields",
  gold: "Gold earned",
  laneLead: "Lane advantage",
  cc: "Crowd control",
  cs: "CS per minute",
  vision: "Vision per minute",
  obj: "Objective damage",
  tower: "Turret participation",
  uptime: "Time alive",
  placement: "Placement",
  contrib: "Team kill share",
};

const LABEL = "text-label font-semibold uppercase tracking-wide text-lol-text";

const FLAG_LABELS = {
  afk: "AFK: rating limited to 10",
  lowSample: "Short game: score is less reliable",
} as const;

const small = (v: number) => (v >= 100 ? formatNumber(v) : Number(v.toFixed(1)).toString());

function componentValue(c: ScoreComponent, value: number): string {
  const unit =
    c.unit ??
    (c.key === "kp" || c.key === "contrib" || c.key === "placement"
      ? "%"
      : c.key === "cs" || c.key === "vision"
        ? "/min"
        : c.key === "cc"
          ? "s"
          : "");
  if (unit === "%") return `${Math.round(value * 100)}%`;
  return unit ? `${small(value)} ${unit.replaceAll(" / ", "/")}` : small(value);
}

export function ScoreBreakdownTrigger({
  score,
  badge,
  ...target
}: {
  score: number | null;
  badge?: ScoreBreakdown["badge"];
} & ScoreTarget) {
  const [open, setOpen] = useState(false);
  if (score == null) return <span className="text-center text-lol-text">—</span>;
  // The window is portalled, but React still bubbles its events to the clickable match card
  const stop = (event: SyntheticEvent) => event.stopPropagation();

  return (
    <span className="contents" onClick={stop} onKeyDown={stop} onContextMenu={stop}>
      <Dialog open={open} onOpenChange={setOpen}>
        <button
          type="button"
          className="flex cursor-pointer flex-col items-center gap-1 rounded-tile focus-visible:outline-2 focus-visible:outline-lol-crimson"
          aria-label={`Score ${score.toFixed(0)}${badge ? ` ${badge}` : ""}, show breakdown`}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span
            className={`w-14 rounded-tile py-1.5 text-center font-display text-section font-bold tabular-nums ${scorePillClass(score)}`}
          >
            {score.toFixed(0)}
          </span>
          {badge && <Badge badge={badge} />}
        </button>
        {open && (
          <DialogContent
            aria-describedby={undefined}
            className="z-[1000] flex max-h-[min(760px,calc(100vh-4rem))] min-h-[min(560px,calc(100vh-4rem))] gap-0 overflow-hidden bg-lol-card p-0 text-lol-text sm:max-w-[min(940px,calc(100%-2rem))]"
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
        badge === "MVP"
          ? "bg-lol-crimson text-on-accent"
          : "border border-lol-crimson text-lol-crimson-bright"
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
  const { data, loading, refetch } = useIpc<MatchDetail>(
    () => window.api.getMatchDetail(gameId, account),
    [gameId, account],
  );
  const champData = useChampionData();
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

  return (
    <>
      <nav
        aria-label="Players in this match"
        className="flex w-56 shrink-0 flex-col gap-3 overflow-y-auto border-r border-lol-border bg-lol-dark py-3"
      >
        {groups.map((group) => (
          <div key={group.label} className="flex flex-col" style={{ flexGrow: group.rows.length }}>
            <h3 className={`px-3 pb-1 ${LABEL}`}>{group.label}</h3>
            {group.rows.map((r) => (
              <button
                key={r.p.participantId}
                type="button"
                aria-pressed={r.p === player}
                autoFocus={r.p === player}
                onClick={() => setPicked(r.p.participantId)}
                className={`flex min-h-8 w-full flex-1 items-center gap-2 px-3 text-left text-caption hover:bg-lol-card-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lol-crimson ${
                  r.p === player ? "bg-lol-crimson/15 font-semibold text-lol-text-bright" : ""
                }`}
              >
                <ChampionIcon championId={r.p.championId} size={24} />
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
                  className={`font-mono font-semibold tabular-nums ${r.score == null ? "" : scoreClass(r.score)}`}
                >
                  {r.score?.toFixed(0) ?? "—"}
                </span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-3 px-6 pt-6 pb-4 pr-14">
          <ChampionIcon championId={player.championId} size={44} />
          <div className="min-w-0">
            <DialogTitle className="truncate font-display text-title text-lol-text-bright">
              {getChampionName(champData, player.championId)}
              {player.gameName && (
                <span className="ml-2 font-sans text-caption font-normal text-lol-text">
                  {player.gameName}
                </span>
              )}
            </DialogTitle>
            <p className="mt-1 flex flex-wrap gap-x-2 text-caption tabular-nums">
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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6">
          {rating.breakdown ? (
            <Breakdown
              key={player.participantId}
              breakdown={rating.breakdown}
              queueId={data.game.queue_id}
              championId={player.championId}
              championName={getChampionName(champData, player.championId)}
              lobby={data.participants.length}
            />
          ) : (
            <p className="mt-2 text-body">Rating breakdown unavailable.</p>
          )}
        </div>
      </div>
    </>
  );
}

function componentLabel(c: Pick<ScoreComponent, "key" | "unit">) {
  if (c.unit && c.key === "taken") return "Frontline pressure";
  if (c.unit && c.key === "obj") return "Objective control";
  if (c.key === "heal" && !c.unit) return "Healing";
  return COMPONENT_LABELS[c.key];
}

const ordinalRules = new Intl.PluralRules("en", { type: "ordinal" });
const ordinalSuffix = { one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" };

function ScoreHint({
  children,
  className,
  text,
}: {
  children: ReactNode;
  className: string;
  text: string;
}) {
  return (
    <Tooltip disableHoverableContent>
      <TooltipTrigger
        type="button"
        className={`cursor-help text-left focus-visible:outline-2 focus-visible:outline-lol-crimson ${className}`}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={8}
        collisionPadding={12}
        sticky="always"
        className="z-[1010] max-w-[min(18rem,calc(100vw-24px))] rounded-tile border-lol-border bg-lol-card-hover text-caption text-lol-text-bright"
      >
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

const pillarLabels = {
  combat: "Combat",
  survival: "Survival",
  support: "Support",
  objectives: "Economy",
  consistency: "Tempo",
} as const;

// One line saying what a pillar measures for this player.
function pillarSource(id: PillarScore["id"], { system, subclass }: ScoreBreakdown): string {
  const front = subclass === "Tank" || subclass === "Bruiser";
  if (system === "arena") {
    if (id === "survival") return "alive, front line";
    if (id === "objectives") return "final placement";
  }
  switch (id) {
    case "combat":
      return "damage, kills, KDA";
    case "survival":
      return front ? "damage taken, mitigated" : "time alive";
    case "support":
      return (
        (subclass === "Support" ? "heals, shields, CC" : "crowd control") +
        (system === "sr" ? ", vision" : "")
      );
    case "objectives":
      return system === "sr" ? "gold, towers, CS" : "gold, towers";
    case "consistency":
      return "gold, XP, CS vs opponents";
  }
}

// The number as a sum: what play earned in each pillar out of what the pillar could give,
// then bonuses and impact on top. Bar length is the pillar's weight, fill is what was earned.
function PillarBreakdown({ breakdown }: { breakdown: ScoreBreakdown }) {
  const pillars = (breakdown.pillars ?? []).filter((p) => p.score != null || p.note);
  const weight = pillars.reduce((sum, p) => sum + p.weight, 0);
  const average = pillars.reduce((sum, p) => sum + (p.score ?? 0) * p.weight, 0) / (weight || 1);
  const bonuses = breakdown.bonusesTotal ?? 0;
  const impact = breakdown.impactTotal ?? 0;
  const play = breakdown.raw - bonuses - impact;
  // Points a perfect average is worth: the mode's base, recovered from the stored total.
  const base = average > 0 ? Math.min(100, (play / average) * 100) : 90;
  const points = (p: PillarScore) => (weight ? (p.weight / weight) * base : 0);
  const widest = Math.max(...pillars.map(points), 1);
  const percent = (value: number) => `${Math.min(100, Math.max(0, value))}%`;
  const parts = [
    {
      label: "play",
      value: play + Math.min(0, impact),
      text: play.toFixed(1),
      tone: "bg-lol-crimson-bright",
    },
    {
      label: "bonuses",
      value: bonuses,
      text: `+${bonuses.toFixed(1)}`,
      tone: "bg-lol-crimson-bright/55",
    },
    {
      label: "impact",
      value: impact,
      text: `${impact < 0 ? "−" : "+"}${Math.abs(impact).toFixed(1)}`,
      tone: "bg-lol-crimson-bright/30",
    },
  ];
  return (
    <section aria-label="Rift Rating breakdown" className="space-y-2">
      {breakdown.roleLabel && <p className="text-caption">Scored as {breakdown.roleLabel}</p>}

      {breakdown.system !== "arena" && (
        <div>
          <div className="flex h-2 overflow-hidden rounded-tile bg-lol-border" aria-hidden="true">
            {parts.map((part) => (
              <div key={part.label} className={part.tone} style={{ width: percent(part.value) }} />
            ))}
          </div>
          <p className="mt-1 flex flex-wrap gap-x-3 text-caption tabular-nums text-lol-text">
            {parts.map((part) => (
              <span key={part.label} className="inline-flex items-center gap-1">
                <i className={`h-2 w-2 rounded-item ${part.tone}`} aria-hidden="true" />
                <b className="text-lol-text-bright">{part.text}</b> {part.label}
              </span>
            ))}
          </p>
        </div>
      )}

      <div className="space-y-1.5 border-t border-lol-border pt-2">
        {pillars.map((p) => (
          <div key={p.id}>
            <div className="flex items-baseline justify-between gap-2 text-caption">
              <span className="min-w-0">
                <span className="font-semibold text-lol-text-bright">
                  {breakdown.system === "arena" && p.id === "objectives"
                    ? "Placement"
                    : pillarLabels[p.id]}
                </span>{" "}
                <span className="text-lol-text">
                  {p.score == null || p.estimated ? "" : pillarSource(p.id, breakdown)}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-lol-text">
                {p.score == null ? (
                  "—"
                ) : (
                  <>
                    <b className="text-lol-text-bright">
                      {Math.round((points(p) * p.score) / 100)}
                    </b>
                    /{Math.round(points(p))}
                  </>
                )}
              </span>
            </div>
            {p.score != null && (
              <div
                className="mt-0.5 h-1.5 rounded-item bg-lol-border"
                style={{ width: percent((points(p) / widest) * 100) }}
              >
                <div
                  className="h-full rounded-item bg-lol-crimson-bright"
                  style={{ width: percent(p.score) }}
                />
              </div>
            )}
            {(p.score == null || p.estimated) && p.note && (
              <p className="text-caption text-lol-text">{p.note}</p>
            )}
          </div>
        ))}
      </div>

      {breakdown.system !== "arena" && (
        <p className="border-t border-lol-border pt-1.5 text-caption leading-snug text-lol-text">
          Bonuses: win, carry, multikills, saves.
          <br />
          Impact: gold efficiency, objectives, shutdowns.
        </p>
      )}
      {breakdown.raw > 100 && <p className="text-caption">Rating is capped at 100</p>}
      {breakdown.flags.afk && <p className="text-caption">AFK · Rating limited to 10</p>}
    </section>
  );
}

// Below this many scores of one champion a percentile says more about the sample than the game
const MIN_SCORES = 20;
const BINS = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const binOf = (score: number) => Math.min(BINS.length - 1, Math.max(0, Math.floor(score / 10) - 1));

const binRange = (i: number) => `${BINS[i]}–${i === BINS.length - 1 ? 100 : BINS[i] + 9}`;

function ScoreStanding({
  queueId,
  championId,
  championName,
  score,
}: {
  queueId: number;
  championId: number;
  championName: string;
  score: number;
}) {
  const { data, error } = useIpc(
    () => window.api.getScoreSpread(queueId, championId),
    [queueId, championId],
  );
  // The line keeps its height while loading, so the table below does not jump
  if (!data)
    return <p className="mt-1 min-h-7 text-caption">{error && "Comparison unavailable."}</p>;
  const scores = data.reduce((sum, row) => sum + row.n, 0);
  if (scores < MIN_SCORES) {
    return (
      <p className="mt-1 min-h-7 text-caption">
        Not enough {championName} scores in this mode to compare ({scores} of {MIN_SCORES})
      </p>
    );
  }
  const below = data.reduce((sum, row) => sum + (row.score < score ? row.n : 0), 0);
  const bins = BINS.map(() => 0);
  for (const row of data) bins[binOf(row.score)] += row.n;
  const tallest = Math.max(...bins);
  return (
    <div className="mt-1 flex min-h-7 items-center gap-4">
      <p className="text-caption">
        Better than <b className="text-lol-text-bright">{Math.round((below / scores) * 100)}%</b> of{" "}
        {formatNumber(scores)} {championName} scores in your {queueLabel(queueId)} matches
      </p>
      <div
        role="img"
        aria-label={`${championName} scores: ${bins.map((n, i) => `${binRange(i)}: ${n}`).join(", ")}`}
        className="flex shrink-0 items-end gap-1 text-label text-lol-text"
      >
        10
        <span className="flex h-7 items-end gap-px">
          {bins.map((n, i) => (
            <i
              key={BINS[i]}
              title={`${binRange(i)}: ${n}`}
              className={`block w-2 bg-current ${scoreClass(BINS[i] + 5)} ${i === binOf(score) ? "" : "opacity-40"}`}
              style={{ height: `${Math.max(i === binOf(score) ? 30 : 8, (n / tallest) * 100)}%` }}
            />
          ))}
        </span>
        100
      </div>
    </div>
  );
}

const ordinal = (place: number) => `${place}${ordinalSuffix[ordinalRules.select(place)]}`;

// Top and bottom 30% of the lobby carry colour; the middle stays neutral
function placeTone(place: number, lobby: number) {
  const edge = Math.ceil(lobby * 0.3);
  if (place <= edge) return { text: "text-lol-win", dot: "bg-lol-win" };
  if (place > lobby - edge) return { text: "text-lol-loss-text", dot: "bg-lol-loss" };
  return { text: "text-lol-text-bright", dot: "bg-lol-text-bright" };
}

const COLUMNS =
  "grid grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_4.5rem] items-center gap-x-3";

function Breakdown({
  breakdown,
  queueId,
  championId,
  championName,
  lobby,
}: {
  breakdown: ScoreBreakdown;
  queueId: number;
  championId: number;
  championName: string;
  lobby: number;
}) {
  const adjust = Math.abs(breakdown.adjust) >= 0.05;
  const capped = breakdown.raw > (breakdown.flags.afk ? 10 : 100);
  const floored = breakdown.system !== "generic" && breakdown.raw < 10;
  const clamped = breakdown.raw !== breakdown.score && (capped || floored);
  // Generic breakdowns name the profile the player was scored as, and why
  const weights =
    breakdown.system === "generic" && breakdown.cls && breakdown.styleLabel
      ? `Scored as ${breakdown.cls}: ${breakdown.styleLabel}`
      : (breakdown.styleLabel ?? (breakdown.cls ? `${breakdown.cls} weights` : null));
  const size = breakdown.lobbyRank?.size ?? lobby;
  const place = breakdown.lobbyRank?.place;
  const tone = scoreClass(breakdown.score);
  // The green and red ends of every place scale: the same top and bottom 30% the dots are coloured by
  const zone = `${((Math.ceil(size * 0.3) - 1) / Math.max(1, size - 1)) * 100}%`;

  const rows = breakdown.components
    .filter((c) => c.weight >= 0.5)
    .sort((a, b) => b.weight - a.weight);
  const uncounted = breakdown.components.filter((c) => c.weight < 0.5).map(componentLabel);
  const best = rows.filter((c) => c.rank != null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))[0];
  const worst = [...rows].sort((a, b) => b.weight - b.points - (a.weight - a.points))[0];
  const lost = worst ? Math.round(worst.weight - worst.points) : 0;
  const costliest = lost > 0 ? worst : undefined;
  // Praise only a place the dots would also paint green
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
    ...breakdown.extras,
    ...(breakdown.win > 0 ? [{ label: "Victory", points: breakdown.win }] : []),
    ...(breakdown.impact ?? []),
    ...(adjust
      ? [
          {
            label: "Calibration",
            points: breakdown.adjust,
            note: "Adjustment so a typical game scores about 60",
          },
        ]
      : []),
  ].filter((b) => Math.round(Math.abs(b.points)) > 0);

  return (
    <>
      <div className="-mx-6 flex items-center gap-5 border-y border-lol-border bg-lol-dark px-6 py-4">
        {/* The one solid block of the window. A perfect score keeps its gold shine on a plain tile. */}
        <div className="flex shrink-0 flex-col items-center gap-1">
          <strong
            className={`flex size-20 shrink-0 items-center justify-center rounded-card font-display text-display leading-none tabular-nums ${
              tone === "prestige-value" ? "border border-lol-border" : `${tone} bg-current`
            }`}
          >
            <span className={tone === "prestige-value" ? tone : "text-lol-dark"}>
              {breakdown.score.toFixed(0)}
            </span>
          </strong>
          <ScoreHint
            className={`${LABEL} underline decoration-fg-subtle decoration-dotted underline-offset-4`}
            text="Grades how you played, not whether you won. From 10 to 100."
          >
            Rift Rating
          </ScoreHint>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {place != null && (
              <span className="font-display text-headline font-bold text-lol-text-bright">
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
          />
        </div>
      </div>

      {breakdown.variant === "pillars" && breakdown.pillars ? (
        <div className="mt-4">
          <PillarBreakdown breakdown={breakdown} />
        </div>
      ) : (
        <>
          {weights && <p className="mt-3 text-caption">{weights}</p>}
          {(strongest || costliest) && (
            <p className="mt-1 text-body text-lol-text-bright">
              {strongest && (
                <>
                  Best: <b className="text-lol-win">{componentLabel(strongest)}</b> (
                  {ordinal(strongest.rank ?? 1)}).{" "}
                </>
              )}
              {costliest && (
                <>
                  Most points lost:{" "}
                  <b className="text-lol-loss-text">{componentLabel(costliest)}</b> (−{lost}).
                </>
              )}
            </p>
          )}

          <div role="table" aria-label="Score categories" className="mt-4">
            <div role="row" className={`${COLUMNS} border-b border-lol-border pb-1 ${LABEL}`}>
              <span role="columnheader">Category</span>
              <span role="columnheader" className="text-right">
                Value
              </span>
              <span role="columnheader">Place, best to worst</span>
              <span role="columnheader" className="text-right">
                Points
              </span>
            </div>
            {rows.map((c) => {
              const tone = c.rank == null ? null : placeTone(c.rank, size);
              const benchmark = componentValue(c, c.reference);
              const full = `${
                c.referenceRank === 2
                  ? "2nd best"
                  : c.referenceRank === 1
                    ? "Lobby best"
                    : "Full credit at"
              } ${benchmark}`;
              const note =
                c.key === "laneLead"
                  ? "Full credit at 15% more gold per minute or 1.8 more CS per minute than your lane opponent."
                  : c.key === "taken" && c.unit
                    ? `Damage taken per minute, reduced when takedowns are low relative to deaths. ${full}.`
                    : c.key === "obj" && c.unit
                      ? `Objective damage plus credit for epic monster takedowns and steals. ${full}.`
                      : c.key === "tower" && c.unit
                        ? `Share of your team's turret takedowns and plates. ${full}.`
                        : c.key === "taken" && breakdown.system === "generic"
                          ? `Damage taken plus mitigated. ${full}.`
                          : `${full}.`;
              return (
                <div
                  role="row"
                  key={c.key}
                  className={`${COLUMNS} border-b border-lol-border/50 py-2 text-body`}
                >
                  <span role="cell">
                    <ScoreHint
                      className="text-lol-text-bright underline decoration-fg-subtle decoration-dotted underline-offset-4"
                      text={`${note} ${c.points.toFixed(1)} of ${c.weight.toFixed(1)} points.`}
                    >
                      {componentLabel(c)}
                    </ScoreHint>
                  </span>
                  <span role="cell" className="text-right font-mono tabular-nums">
                    {componentValue(c, c.value)}
                  </span>
                  <span role="cell" className="flex items-center gap-2">
                    {c.rank != null && tone ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="relative mx-1 h-1 flex-1 rounded-full bg-lol-border"
                        >
                          <i
                            className="absolute inset-y-0 left-0 rounded-full bg-lol-win/45"
                            style={{ width: zone }}
                          />
                          <i
                            className="absolute inset-y-0 right-0 rounded-full bg-lol-loss/45"
                            style={{ width: zone }}
                          />
                          <i
                            className={`place-dot absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${tone.dot}`}
                            style={{ left: `${((c.rank - 1) / Math.max(1, size - 1)) * 100}%` }}
                          />
                        </span>
                        <b className={`w-8 text-right font-mono tabular-nums ${tone.text}`}>
                          #{c.rank}
                        </b>
                      </>
                    ) : (
                      <span className="w-full text-right">—</span>
                    )}
                  </span>
                  <span role="cell" className="text-right font-mono tabular-nums">
                    <b className="text-lol-text-bright">{Math.round(c.points)}</b> /{" "}
                    {Math.round(c.weight)}
                  </span>
                </div>
              );
            })}
            {bonuses.map((b) => (
              <div
                role="row"
                key={b.label}
                className={`${COLUMNS} border-b border-lol-border/50 py-2 text-body`}
              >
                <span role="cell" className="col-span-3">
                  {b.note ? (
                    <ScoreHint
                      className="underline decoration-fg-subtle decoration-dotted underline-offset-4"
                      text={b.note}
                    >
                      {b.label}
                    </ScoreHint>
                  ) : (
                    b.label
                  )}
                </span>
                <span role="cell" className="text-right font-mono tabular-nums">
                  {b.points > 0 ? "+" : "−"}
                  {Math.round(Math.abs(b.points))}
                </span>
              </div>
            ))}
          </div>

          {uncounted.length > 0 && (
            <p className="mt-2 text-caption">Not counted: {uncounted.join(", ")}</p>
          )}
        </>
      )}

      {breakdown.transfers && breakdown.transfers.length > 0 && (
        <div className="mt-3 border-t border-lol-border pt-2 text-caption">
          <h3 className="font-semibold text-lol-text-bright">Weight adjustments</h3>
          <ul className="mt-1 space-y-0.5">
            {breakdown.transfers.map(({ key, reason, weight }) => (
              <li key={key}>
                {componentLabel(breakdown.components.find((c) => c.key === key) ?? { key })} ·{" "}
                {reason === "profile"
                  ? weight > 0
                    ? "reassigned by the role or playstyle profile"
                    : "excluded by the profile"
                  : reason === "low-impact"
                    ? "little or no recorded contribution"
                    : "not recorded in this match"}
                {weight > 0 && ` · ${weight.toFixed(1)} points moved`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(["afk", "lowSample"] as const).map((flag) =>
        breakdown.flags[flag] ? (
          <div key={flag} className="mt-2 text-caption font-semibold text-warning">
            {FLAG_LABELS[flag]}
          </div>
        ) : null,
      )}

      {clamped && (
        <div className="mt-2 text-caption text-lol-text">
          Raw total {breakdown.raw.toFixed(1)}, {capped ? "capped" : "floored"} at{" "}
          {breakdown.score.toFixed(0)}
        </div>
      )}
    </>
  );
}

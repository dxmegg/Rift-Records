import { ScoreRing } from "./ScoreRing";
import { useState, type ReactNode, type SyntheticEvent } from "react";
import { scoreClass, scorePillClass } from "../lib/quality";
import { formatDuration, formatNumber } from "../lib/format";
import { useIpc } from "../hooks/useIpc";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import ChampionIcon from "./ChampionIcon";
import { queueLabel, scopeLabel } from "./QueueSelect";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import type { MatchDetail, MatchParticipantRecord } from "../../shared/api";
import { FilterSelect } from "./FilterSelect";
import {
  CARD_STYLES,
  isRiftQueue,
  readRating,
  SCORE_RULES,
  weightCard,
  type ScoreBreakdown,
  type ScoreComponent,
  type ScoreComponentKey,
} from "../../shared/opScore";

const COMPONENT_LABELS: Record<ScoreComponentKey, string> = {
  takedowns: "Kills and assists",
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

const LABEL = "text-label font-semibold uppercase tracking-wide text-lol-text";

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
          className="group flex cursor-pointer flex-col items-center gap-1 rounded-tile focus-visible:outline-2 focus-visible:outline-lol-crimson"
          title="Show score breakdown"
          aria-label={`Score ${score.toFixed(0)}${badge ? ` ${badge}` : ""}, show breakdown`}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span
            className={`w-14 rounded-tile py-1.5 text-center font-display text-section font-bold tabular-nums ring-1 ring-transparent transition group-hover:-translate-y-px group-hover:ring-lol-text-bright/70 group-hover:brightness-125 group-active:translate-y-0 ${scorePillClass(score)}`}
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
        badge === "MVP" ? "prestige-badge" : "border border-lol-crimson text-lol-crimson-bright"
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
    return <p className="mt-1 min-h-7 text-caption">{error && "Comparison unavailable."}</p>;
  const scores = data.rows.reduce((sum, row) => sum + row.n, 0);
  const mode = scopeLabel(data.queue);
  if (scores < MIN_SCORES) {
    return (
      <p className="mt-1 min-h-7 text-caption">
        Not enough {championName} scores in {mode} to compare ({scores} of {MIN_SCORES})
      </p>
    );
  }
  const below = data.rows.reduce((sum, row) => sum + (row.score < score ? row.n : 0), 0);
  return (
    <p className="mt-1 min-h-7 text-caption">
      Better than <b className="text-lol-text-bright">{Math.round((below / scores) * 100)}%</b> of{" "}
      {puuid ? "your " : ""}
      {formatNumber(scores)} {championName} scores {puuid ? "" : "from all players "}in {mode}
    </p>
  );
}

const ordinal = (place: number) => `${place}${ordinalSuffix[ordinalRules.select(place)]}`;

// Better half of the lobby is green, worse half red
function placeTone(place: number, lobby: number) {
  return place <= (lobby + 1) / 2
    ? { text: "text-lol-win", dot: "bg-lol-win" }
    : { text: "text-lol-loss-text", dot: "bg-lol-loss" };
}

const COLUMNS =
  "grid grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_minmax(0,1.4fr)_9rem] items-center gap-x-3";

// Points as a bar sized against the biggest row, green for what was earned, red for what was lost
function PointsBar({
  share,
  loss,
  children,
}: {
  share: number;
  loss?: boolean;
  children: ReactNode;
}) {
  return (
    <span role="cell" className="flex items-center justify-end gap-2 font-mono tabular-nums">
      <span aria-hidden="true" className="h-1.5 min-w-0 flex-1">
        <i
          className={`block h-full rounded-full ${loss ? "bg-lol-loss/60" : "bg-lol-win/60"}`}
          style={{ width: `${Math.max(4, Math.min(100, share * 100))}%` }}
        />
      </span>
      <span className="shrink-0">{children}</span>
    </span>
  );
}

// Where a row's full-credit value comes from
function sourceOf(c: ScoreComponent, b: ScoreBreakdown, championName: string): string {
  if (c.key === "vision" || c.key === "cs") return "Compared with the lobby average per minute.";
  if (c.key === "obj") return "Compared with the team's objective damage and epic takedowns.";
  const build = b.style?.build.filter((x) => x !== "Standard").join(" / ");
  const rows = b.cls ?? "";
  if (b.basis && b.basis.weight > 0) {
    return `Compared with ${championName}${build ? ` (${build} build)` : ""}: ${formatNumber(b.basis.games)} games, ${b.basis.weight >= 1 ? "all of the threshold." : `${Math.round(b.basis.weight * 100)}% of the threshold; the rest from the ${rows} class.`}`;
  }
  const games = b.basis ? `only ${b.basis.games}` : `fewer than ${SCORE_RULES.minGames}`;
  return `Compared with the ${rows} class threshold: ${championName} has ${games} games${build ? ` with a ${build} build` : ""} to learn from.`;
}

export function Breakdown({
  breakdown,
  queueId,
  championId,
  championName,
  lobby,
  onlyPuuid,
}: {
  breakdown: ScoreBreakdown;
  queueId: number;
  championId: number;
  championName: string;
  lobby: number;
  // Compare with this account's games only
  onlyPuuid?: string;
}) {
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
    .sort((a, b) => b.points - a.points);
  const uncounted = breakdown.components
    .filter((c) => c.weight < 0.5)
    .map((c) => COMPONENT_LABELS[c.key]);
  const best = rows.filter((c) => c.rank != null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))[0];
  const worst = [...rows].sort((a, b) => b.weight - b.points - (a.weight - a.points))[0];
  const lost = worst ? Math.round(worst.weight - worst.points) : 0;
  const costliest = lost > 0 ? worst : undefined;
  // Praise only a top 30% place
  const strongest = best?.rank != null && best.rank <= Math.ceil(size * 0.3) ? best : undefined;
  const { deaths, lowStats } = breakdown;
  const rules = SCORE_RULES;
  const tank = breakdown.style?.rows.includes("Tank");
  // Points taken off, as red rows
  const penalties: { label: string; value: string; points: number; note: string }[] = [
    ...(deaths && deaths.points >= 0.5
      ? [
          {
            label: "Deaths",
            value: `${deaths.count} (norm ${Number(deaths.norm.toFixed(1))})`,
            points: deaths.points,
            note: `${rules.perDeath} points per death above the norm, the milder of your team's and the match's average. At most ${tank ? rules.tankDeathLimit : rules.deathLimit}.${deaths.relief > 0 ? ` A strong game made up ${Math.round(deaths.relief * 100)}% of it.` : ""}`,
          },
        ]
      : []),
    ...(lowStats && lowStats.points >= 0.5
      ? [
          {
            label: "Low stats",
            value: lowStats.parts.map((l) => COMPONENT_LABELS[l.key]).join(", "),
            points: lowStats.points,
            note: `Parts below ${Math.round(rules.lowBelow * 100)}% of their full-credit value cost points, at most ${rules.lowCap}.`,
          },
        ]
      : []),
  ];
  // Everything on top of the categories, listed as rows so the points add up to the score
  const bonuses: { label: string; points: number; note?: string }[] = [
    ...(breakdown.multikill ? [breakdown.multikill] : []),
    ...(breakdown.snowballs && breakdown.snowballs.points >= 0.5
      ? [
          {
            label: "Snowballs",
            points: breakdown.snowballs.points,
            note: `${breakdown.snowballs.hits} hits; can only raise the rating, by at most ${rules.snowballCap}.`,
          },
        ]
      : []),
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
  // The longest bar is the row with the most points
  const biggest = Math.max(
    1,
    ...rows.map((c) => c.points),
    ...penalties.map((x) => x.points),
    ...bonuses.map((b) => b.points),
  );

  return (
    <>
      <div className="-mx-6 flex items-center gap-5 border-y border-lol-border bg-lol-dark px-6 py-4">
        <div className="flex shrink-0 flex-col items-center gap-1">
          <ScoreRing score={breakdown.score} />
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
            puuid={onlyPuuid}
          />
        </div>
      </div>

      {weights && (
        <p className="mt-3 text-caption">
          <ScoreHint
            className="underline decoration-fg-subtle decoration-dotted underline-offset-4"
            text={`Chosen from: ${breakdown.styleLabel || "the champion's class"}.${breakdown.cls ? ` Weights of the ${breakdown.cls} row.` : ""}`}
          >
            {weights}
          </ScoreHint>
        </p>
      )}
      {(strongest || costliest) && (
        <p className="mt-1 text-body text-lol-text-bright">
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

      <div role="table" aria-label="Score categories" className="mt-4">
        <div role="row" className={`${COLUMNS} border-b border-lol-border pb-1 ${LABEL}`}>
          <span role="columnheader">Category</span>
          <span role="columnheader" className="text-right">
            Value
          </span>
          <span role="columnheader">Place, worst to best</span>
          <span role="columnheader" className="text-right">
            Points
          </span>
        </div>
        {rows.map((c) => {
          const tone = c.rank == null ? null : placeTone(c.rank, size);
          const benchmark = componentValue(c, c.reference);
          const full = `Full credit at ${benchmark}.`;
          const what =
            c.key === "obj"
              ? "Objective damage plus credit for epic monster takedowns. "
              : c.key === "taken"
                ? "Damage taken plus mitigated. "
                : "";
          const note = `${what}${full} ${sourceOf(c, breakdown, championName)}`;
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
                  {COMPONENT_LABELS[c.key]}
                </ScoreHint>
              </span>
              <span role="cell" className="text-right font-mono tabular-nums">
                {componentValue(c, c.value)}
              </span>
              <span role="cell" className="flex items-center gap-2">
                {c.rank != null && tone ? (
                  <>
                    <span aria-hidden="true" className="relative mx-1 h-1 flex-1">
                      <i className="absolute inset-y-0 left-0 w-1/2 rounded-l-full bg-lol-loss/45" />
                      <i className="absolute inset-y-0 right-0 w-1/2 rounded-r-full bg-lol-win/45" />
                      <i
                        className={`place-dot absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${tone.dot}`}
                        style={{ left: `${((size - c.rank) / Math.max(1, size - 1)) * 100}%` }}
                      />
                    </span>
                    <b className={`w-10 text-right font-mono tabular-nums ${tone.text}`}>
                      {ordinal(c.rank)}
                    </b>
                  </>
                ) : (
                  <ScoreHint
                    className="ml-auto"
                    text="No place: not every player in this match is measured in this category."
                  >
                    —
                  </ScoreHint>
                )}
              </span>
              <PointsBar share={c.points / biggest}>
                <b className="text-lol-text-bright">{Math.round(c.points)}</b> /{" "}
                {Math.round(c.weight)}
              </PointsBar>
            </div>
          );
        })}
        {penalties.map((x) => (
          <div
            role="row"
            key={x.label}
            className={`${COLUMNS} border-b border-lol-border/50 py-2 text-body`}
          >
            <span role="cell">
              <ScoreHint
                className="text-lol-loss-text underline decoration-fg-subtle decoration-dotted underline-offset-4"
                text={x.note}
              >
                {x.label}
              </ScoreHint>
            </span>
            <span role="cell" className="col-span-2 truncate text-right font-mono tabular-nums">
              {x.value}
            </span>
            <PointsBar share={x.points / biggest} loss>
              <b className="text-lol-loss-text">−{Math.round(x.points)}</b>
            </PointsBar>
          </div>
        ))}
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
            <PointsBar share={Math.abs(b.points) / biggest} loss={b.points < 0}>
              <b className={b.points < 0 ? "text-lol-loss-text" : "text-lol-win"}>
                {b.points > 0 ? "+" : "−"}
                {Math.round(Math.abs(b.points))}
              </b>
            </PointsBar>
          </div>
        ))}
      </div>

      <WeightCard
        key={breakdown.style?.rows[0]}
        initial={breakdown.style?.rows[0]}
        rift={isRiftQueue(breakdown.queueId)}
      />

      {uncounted.length > 0 && (
        <p className="mt-2 text-caption">Not counted: {uncounted.join(", ")}</p>
      )}

      {breakdown.flags.afk && (
        <div className="mt-2 text-caption font-semibold text-warning">
          AFK: rating limited to 10
        </div>
      )}

      {clamped && (
        <div className="mt-2 text-caption text-lol-text">
          Raw total {breakdown.raw.toFixed(1)}, limited to {breakdown.score.toFixed(0)}
        </div>
      )}
    </>
  );
}

const CARD_OPTIONS = CARD_STYLES.map((s) => ({ value: s.label, label: s.label }));

function fullCredit(full: NonNullable<ReturnType<typeof weightCard>["parts"][number]["full"]>) {
  if (full.unit === "×") return `${Number(full.value.toFixed(2))}× the team average`;
  if (full.unit === "%") return `${Math.round(full.value)}% of team kills`;
  return `${Number(full.value.toFixed(1))} s/min`;
}

// What each category is worth for a class or subclass, from the same tables the formula reads
function WeightCard({ initial, rift }: { initial?: string; rift: boolean }) {
  const [open, setOpen] = useState(false);
  const start = CARD_STYLES.find((s) => s.row === initial)?.label;
  const [label, setLabel] = useState<string | undefined>(start);
  const style = CARD_STYLES.find((s) => s.label === label);
  const card = style && weightCard(style.row, rift);

  return (
    <section className="mt-4 rounded-tile border border-lol-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left hover:bg-lol-card-hover ${LABEL}`}
      >
        What each category is worth
        <span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="border-t border-lol-border px-3 py-3">
          <FilterSelect
            value={label}
            onChange={(value) => setLabel(value ?? start)}
            options={CARD_OPTIONS}
            placeholder="Pick a class or subclass"
          />
          {card && (
            <div role="table" aria-label="Category weights" className="mt-3">
              {card.parts
                .sort((a, b) => b.points - a.points)
                .map((part) => (
                  <div
                    role="row"
                    key={part.key}
                    className="flex items-baseline justify-between gap-3 border-b border-lol-border/50 py-1.5 text-body"
                  >
                    <span role="cell" className="text-lol-text-bright">
                      {COMPONENT_LABELS[part.key]}
                    </span>
                    <span role="cell" className="text-right">
                      <b className="font-mono tabular-nums text-lol-text-bright">
                        {Math.round(part.points)}
                      </b>{" "}
                      pts · full at {part.full ? fullCredit(part.full) : "the lobby average"}
                    </span>
                  </div>
                ))}
              <p className="mt-2 text-caption">
                Deaths above the norm cost up to {card.deathLimit} points. Full-credit values are
                the class threshold; a champion with enough games blends in its own.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

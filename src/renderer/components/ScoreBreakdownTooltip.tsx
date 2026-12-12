import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { scoreClass, scorePillClass } from "../lib/quality";
import { formatNumber } from "../lib/format";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import {
  CONTRIBUTION_PILLARS,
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

const SYSTEM_LABELS = { aram: "ARAM", sr: "Rift", arena: "Arena", generic: "Standard" } as const;

const FLAG_LABELS = {
  afk: "AFK: rating limited to 10",
  lowSample: "Short game: score is less reliable",
} as const;

const small = (v: number) => (v >= 100 ? formatNumber(v) : Number(v.toFixed(2)).toString());

function componentValue(c: ScoreComponent, value: number): string {
  const unit =
    c.unit ??
    (c.key === "kp" || c.key === "contrib" || c.key === "placement"
      ? "%"
      : c.key === "kda"
        ? "×"
        : c.key === "cs" || c.key === "vision"
          ? "/ min"
          : c.key === "cc"
            ? "s"
            : "");
  if (unit === "%") return `${small(value * 100)}%`;
  return unit ? `${small(value)} ${unit}` : small(value);
}

export function ScoreBreakdownTrigger({
  score,
  badge,
  children,
}: {
  score: number | null;
  badge?: ScoreBreakdown["badge"];
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const restoreFocus = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cancelClose = () => clearTimeout(leaveTimer.current);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  const closeAfterHover = (event: PointerEvent<HTMLElement>) => {
    cancelClose();
    if (event.relatedTarget instanceof Node && content.current?.contains(event.relatedTarget))
      return;
    if (!pinned.current) leaveTimer.current = setTimeout(() => setOpen(false), 180);
  };
  if (score == null) return <span className="text-center text-lol-text">—</span>;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        cancelClose();
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          ref={trigger}
          type="button"
          className="flex cursor-help flex-col items-center gap-1 rounded-tile focus-visible:outline-2 focus-visible:outline-lol-crimson"
          aria-label={`Score ${score.toFixed(0)}${badge ? ` ${badge}` : ""}, show breakdown`}
          onPointerEnter={(event) => {
            if (event.pointerType === "touch") return;
            cancelClose();
            setOpen(true);
          }}
          onPointerLeave={closeAfterHover}
          onKeyDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            cancelClose();
            if (open && pinned.current) {
              setOpen(false);
            } else {
              pinned.current = true;
              setOpen(true);
              content.current?.focus();
            }
          }}
        >
          <span
            className={`w-14 rounded-tile py-1.5 text-center font-display text-section font-bold tabular-nums ${scorePillClass(score)}`}
          >
            {score.toFixed(0)}
          </span>
          {badge && (
            <span
              className={`rounded-tile px-1.5 py-px font-display text-caption font-bold tracking-wide ${
                badge === "MVP"
                  ? "bg-lol-crimson text-on-accent"
                  : "border border-lol-crimson text-lol-crimson-bright"
              }`}
            >
              {badge}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        ref={content}
        aria-label="Score breakdown"
        align="center"
        side="right"
        collisionPadding={12}
        sticky="always"
        hideWhenDetached
        tabIndex={0}
        className="z-[1000] max-h-[var(--radix-popover-content-available-height)] w-[min(344px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-card border-lol-border bg-lol-card p-4 text-left text-lol-text data-[state=closed]:animate-none data-[state=open]:animate-none"
        onPointerEnter={cancelClose}
        onPointerLeave={closeAfterHover}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (pinned.current) content.current?.focus();
        }}
        onEscapeKeyDown={() => {
          restoreFocus.current = pinned.current;
        }}
        onCloseAutoFocus={(event) => {
          if (restoreFocus.current || !pinned.current) event.preventDefault();
          if (restoreFocus.current) trigger.current?.focus({ preventScroll: true });
          restoreFocus.current = false;
          pinned.current = false;
        }}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

function componentLabel(c: ScoreComponent) {
  if (c.unit && c.key === "taken") return "Frontline pressure";
  if (c.unit && c.key === "obj") return "Objective control";
  if (c.key === "heal" && !c.unit) return "Healing";
  return COMPONENT_LABELS[c.key];
}

function componentSection(c: ScoreComponent) {
  return c.key in CONTRIBUTION_PILLARS
    ? CONTRIBUTION_PILLARS[c.key as keyof typeof CONTRIBUTION_PILLARS]
    : "";
}

function barTone(ratio: number): string {
  if (ratio >= 0.85) return "bg-lol-win";
  if (ratio >= 0.45) return "bg-lol-crimson";
  return "bg-lol-loss";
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

function Chip({ label, hint, value }: { label: string; hint?: string; value: string }) {
  const className =
    "inline-flex items-baseline gap-1.5 rounded-tile border border-lol-border bg-lol-card-hover px-2 py-1 text-caption text-lol-text";
  const content = (
    <>
      {label}
      <b className="font-display text-caption font-semibold tabular-nums text-lol-text-bright">
        {value}
      </b>
    </>
  );
  return hint ? (
    <ScoreHint className={className} text={hint}>
      {content}
    </ScoreHint>
  ) : (
    <span className={className}>{content}</span>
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
      <header className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold leading-tight text-lol-text-bright">
            Rift Rating
          </h3>
          <p className="text-caption text-lol-text">
            {breakdown.roleLabel}
            {breakdown.lobbyRank &&
              ` · Rank ${breakdown.lobbyRank.place}/${breakdown.lobbyRank.size}`}
          </p>
        </div>
        <strong className={`font-display text-section ${scoreClass(breakdown.score)}`}>
          {breakdown.score}
        </strong>
      </header>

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

export function ScoreBreakdownTooltip({ breakdown }: { breakdown: ScoreBreakdown }) {
  if (breakdown.variant === "pillars" && breakdown.pillars) {
    return <PillarBreakdown breakdown={breakdown} />;
  }
  const adjust = Math.abs(breakdown.adjust) >= 0.05;
  const chips =
    (breakdown.multikill ? 1 : 0) +
    (breakdown.carry ? 1 : 0) +
    (breakdown.win > 0 ? 1 : 0) +
    breakdown.extras.length +
    (breakdown.impact?.length ?? 0) +
    (adjust ? 1 : 0);
  const capped = breakdown.raw > (breakdown.flags.afk ? 10 : 100);
  const floored = breakdown.system !== "generic" && breakdown.raw < 10;
  const clamped = breakdown.raw !== breakdown.score && (capped || floored);
  const weights =
    breakdown.styleLabel ?? (breakdown.cls ? `${breakdown.cls} weights` : "Standard weights");
  const sections = new Map<string, ScoreComponent[]>();
  const inactive = new Map<ScoreComponentKey, string>();
  const active = new Set<ScoreComponentKey>();
  for (const component of breakdown.components) {
    if (component.weight === 0) {
      inactive.set(component.key, componentLabel(component));
      continue;
    }
    active.add(component.key);
    const section = breakdown.transfers ? componentSection(component) : "";
    const rows = sections.get(section) ?? [];
    rows.push(component);
    sections.set(section, rows);
  }
  for (const { key } of breakdown.transfers ?? []) {
    if (!active.has(key) && !inactive.has(key)) inactive.set(key, COMPONENT_LABELS[key]);
  }
  const place = breakdown.lobbyRank?.place;
  const rank = place == null ? null : `${place}${ordinalSuffix[ordinalRules.select(place)]}`;

  return (
    <>
      <div className="mb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-display text-title font-semibold text-lol-text-bright">
            Score breakdown
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div
              className={`font-display text-display font-bold leading-none tabular-nums ${scoreClass(breakdown.score)}`}
            >
              {breakdown.score.toFixed(0)}
            </div>
            {(rank || breakdown.badge) && (
              <div className="flex flex-col items-start gap-0.5 whitespace-nowrap text-caption">
                {rank && breakdown.lobbyRank && (
                  <span className="rounded-tile border border-lol-border bg-lol-card-hover px-1.5 font-mono text-lol-text">
                    {rank} / {breakdown.lobbyRank.size}
                  </span>
                )}
                {breakdown.badge && (
                  <span className="rounded-tile border border-lol-crimson/40 bg-lol-crimson/10 px-1.5 font-semibold text-lol-crimson-bright">
                    {breakdown.badge}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5">
          <span className="text-caption font-semibold text-lol-crimson-bright">
            {SYSTEM_LABELS[breakdown.system]}
          </span>
          <span className="text-caption text-lol-text">{weights}</span>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        {[...sections].map(([section, rows]) => (
          <section key={section} className="flex flex-col gap-2">
            {section && (
              <h3 className="border-b border-lol-border pb-1 text-label font-semibold">
                {section}
              </h3>
            )}
            {rows.map((c) => {
              const share = c.points / c.weight;
              const benchmark = componentValue(c, c.reference);
              const benchmarkLabel =
                c.referenceRank === 2
                  ? "2nd best"
                  : c.referenceRank === 1
                    ? "lobby best"
                    : "full credit at";
              return (
                <div key={c.key}>
                  <div className="flex items-baseline justify-between gap-2">
                    <ScoreHint
                      className="text-caption font-semibold text-lol-text-bright underline-offset-2 hover:underline focus-visible:underline"
                      text={
                        c.key === "laneLead"
                          ? "Full credit at 15% more gold per minute or 1.8 more CS per minute than your lane opponent."
                          : c.key === "taken" && c.unit
                            ? `Damage taken per minute, reduced when takedowns are low relative to deaths. Full credit at ${benchmark}.`
                            : c.key === "obj" && c.unit
                              ? `Objective damage plus credit for epic monster takedowns and steals. Full credit at ${benchmark}.`
                              : c.key === "tower" && c.unit
                                ? `Share of your team's turret takedowns and plates. Full credit at ${benchmark}.`
                                : `Full credit at ${benchmark}.`
                      }
                    >
                      {componentLabel(c)}
                    </ScoreHint>
                    <span className="whitespace-nowrap font-mono text-caption tabular-nums text-lol-text-bright">
                      {c.points.toFixed(2)}
                      <span className="text-fg-subtle"> / {c.weight.toFixed(2)} pts</span>
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-1 text-caption text-lol-text">
                    {c.rank != null && (
                      <span className="font-mono text-lol-text-bright">#{c.rank} ·</span>
                    )}
                    <span className="whitespace-nowrap">{componentValue(c, c.value)}</span>
                    <span>
                      · {benchmarkLabel} <span className="whitespace-nowrap">{benchmark}</span>
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="mt-1 h-1 overflow-hidden rounded-tile bg-lol-border"
                  >
                    <i
                      className={`block h-full ${barTone(share)}`}
                      style={{ width: `${share * 100}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </section>
        ))}
        {inactive.size > 0 && (
          <ul className="space-y-1 border-t border-lol-border pt-2 text-caption text-lol-text-bright opacity-45">
            {[...inactive].map(([key, label]) => (
              <li key={key} className="flex justify-between gap-2">
                <span>{label}</span>
                <span>Redistributed</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {chips > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-lol-border/40 pt-3">
          {breakdown.multikill && (
            <Chip
              label={breakdown.multikill.label}
              value={`+${breakdown.multikill.points.toFixed(2)}`}
            />
          )}
          {breakdown.carry && (
            <Chip
              label="Carry"
              hint={`${breakdown.carry.lead.toFixed(2)}× the next best damage`}
              value={`+${breakdown.carry.points.toFixed(2)}`}
            />
          )}
          {breakdown.extras.map((e) => (
            <Chip key={e.label} label={e.label} value={`+${e.points.toFixed(2)}`} />
          ))}
          {breakdown.win > 0 && <Chip label="Victory" value={`+${breakdown.win.toFixed(2)}`} />}
          {breakdown.impact?.map(({ label, points }) => (
            <Chip
              key={label}
              label={label}
              value={`${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(2)}`}
            />
          ))}
          {adjust && (
            <Chip
              label="Calibration"
              hint="Keeps the median of all games near 60"
              value={`${breakdown.adjust > 0 ? "+" : "−"}${Math.abs(breakdown.adjust).toFixed(2)}`}
            />
          )}
        </div>
      )}
      {breakdown.transfers && breakdown.transfers.length > 0 && (
        <div className="mt-3 border-t border-lol-border pt-2 text-caption">
          <h3 className="font-semibold text-lol-text-bright">Weight adjustments</h3>
          <ul className="mt-1 space-y-0.5">
            {breakdown.transfers.map(({ key, reason, weight }) => (
              <li key={key}>
                {COMPONENT_LABELS[key]} ·{" "}
                {reason === "profile"
                  ? weight > 0
                    ? "reassigned by the role or playstyle profile"
                    : "excluded by the profile"
                  : reason === "low-impact"
                    ? "little or no recorded contribution"
                    : "lobby measurement unavailable"}
                {weight > 0 && ` · ${weight.toFixed(2)} pts reassigned`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(["afk", "lowSample"] as const).map((flag) =>
        breakdown.flags[flag] ? (
          <div key={flag} className="mt-2 text-caption font-semibold text-lol-gold">
            {FLAG_LABELS[flag]}
          </div>
        ) : null,
      )}

      {clamped && (
        <div className="mt-2 text-caption text-lol-text">
          Raw total {breakdown.raw.toFixed(2)}, {capped ? "capped" : "floored"} at{" "}
          {breakdown.score.toFixed(0)}
        </div>
      )}
    </>
  );
}

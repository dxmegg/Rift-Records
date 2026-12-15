import { useViewState } from "../hooks/useViewState";
import { useScopedIpc } from "../hooks/useIpc";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useScopedQueue } from "../lib/historyScope";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatCompact, formatNumber } from "../lib/format";
import { FilterChip } from "../components/FilterChip";
import { Button } from "../components/ui/button";
import { ACHIEVEMENTS, TIERS, UNITS, progressOf } from "../lib/achievements";
import { achievementTiers } from "../lib/gamePalettes";

const CATEGORIES = ["All", ...new Set(ACHIEVEMENTS.map((a) => a.category))];

function Emblem({ tier, size = 52 }: { tier: number; size?: number }) {
  const color = tier < 0 ? achievementTiers.none : TIERS[tier].color;
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0">
      <path
        d="M24 2 43 13v22L24 46 5 35V13Z"
        fill={color}
        fillOpacity={0.18}
        stroke={color}
        strokeWidth="2.5"
      />
      <path d="M24 11 34 24 24 37 14 24Z" fill={color} fillOpacity={tier < 0 ? 0.35 : 0.9} />
    </svg>
  );
}

export default function Achievements() {
  const [accountRaw] = useActiveAccount();
  const account = accountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : accountRaw;
  const queue = useScopedQueue(undefined);
  const { data, loading, error, refetch } = useScopedIpc(
    () => window.api.getAchievementTotals(queue, account),
    [queue, account],
  );
  const [category, setCategory] = useViewState("achievements.category", "All");

  const graded = data ? ACHIEVEMENTS.map((a) => ({ ...a, ...progressOf(a, data) })) : [];
  const points = graded.reduce((sum, a) => sum + a.points, 0);
  const maxPoints = ACHIEVEMENTS.length * TIERS.reduce((sum, t) => sum + t.points, 0);
  // Overall rank follows the average number of tiers reached per achievement
  const reached = graded.reduce((sum, a) => sum + a.tier + 1, 0);
  const overall = graded.length ? Math.floor(reached / graded.length) - 1 : -1;
  const shown = graded.filter((a) => category === "All" || a.category === category);
  const closest = graded
    .filter((a) => a.next !== undefined)
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, 3);

  return (
    <div className="flex min-h-full w-full flex-col gap-4">
      <div className="app-tile app-tile-featured flex flex-wrap items-center gap-5">
        <Emblem tier={overall} size={92} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-headline font-bold leading-none text-lol-text-bright">
            Achievements
          </h1>
          {data && (
            <>
              <p
                className="mt-2 font-display text-section font-bold"
                style={{ color: overall < 0 ? undefined : TIERS[overall].color }}
              >
                {overall < 0 ? "Unranked" : TIERS[overall].name}
              </p>
              <p className="text-body text-lol-text">
                {formatNumber(points)} of {formatNumber(maxPoints)} points · {formatNumber(reached)}{" "}
                of {ACHIEVEMENTS.length * TIERS.length} tiers unlocked
              </p>
            </>
          )}
        </div>
        {data && (
          <div className="flex w-full flex-wrap justify-between gap-3 border-t border-lol-border/50 pt-4">
            {TIERS.map((tier, index) => (
              <div key={tier.name} className="flex w-16 flex-col items-center" title={tier.name}>
                <Emblem tier={index} size={30} />
                <span className="font-display text-title font-bold tabular-nums text-lol-text-bright">
                  {graded.filter((a) => a.tier === index).length}
                </span>
                <span className="max-w-full text-center text-caption leading-tight text-lol-text">
                  {tier.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {loading && (
        <p role="status" className="text-body text-lol-text">
          Loading…
        </p>
      )}
      {!loading && error && (
        <div className="flex flex-wrap items-center gap-2 text-body text-lol-text">
          <p role="status">
            {data
              ? "Could not refresh achievements. Showing last loaded results."
              : "Could not load achievements."}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      )}
      {!loading && !error && data?.games === 0 && (
        <p role="status" className="text-body text-lol-text">
          No games recorded for this selection.
        </p>
      )}

      <p className="text-caption text-lol-text">
        A medal’s tier is the highest of ten thresholds reached by the number named under its title.
        The bar runs from the current threshold to the next one. The overall rank follows the
        average tier across all achievements.
      </p>

      {closest.length > 0 && (
        <p className="text-body text-lol-text">
          <span className="font-bold text-lol-text-bright">Almost there: </span>
          {closest
            .map(
              (a) =>
                `${a.name} ${TIERS[a.tier + 1].name} (${formatNumber(a.next! - a.value)} to go)`,
            )
            .join(" · ")}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((value) => (
          <FilterChip key={value} active={category === value} onClick={() => setCategory(value)}>
            {value}
          </FilterChip>
        ))}
      </div>

      {data && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3">
          {shown.map((a) => {
            const color = a.tier < 0 ? "var(--theme-slate)" : TIERS[a.tier].color;
            return (
              <div key={a.key} className="app-tile flex min-w-0 gap-3 !p-4">
                <Emblem tier={a.tier} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-display text-title font-bold text-lol-text-bright">
                      {a.name}
                    </span>
                    <span className="shrink-0 text-label font-bold uppercase" style={{ color }}>
                      {a.tier < 0 ? "Locked" : TIERS[a.tier].name}
                    </span>
                  </div>
                  <div className="text-caption text-lol-text">{a.description}</div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, a.fraction * 100)}%`,
                        backgroundColor: a.next === undefined ? color : TIERS[a.tier + 1].color,
                      }}
                    />
                  </div>
                  <div className="mt-1 flex justify-between text-caption font-mono tabular-nums text-lol-text">
                    <span title={formatNumber(a.value)}>
                      {formatCompact(a.value)} {UNITS[a.key]}
                    </span>
                    <span>
                      {a.next === undefined
                        ? "Maxed"
                        : `${TIERS[a.tier + 1].name} at ${formatCompact(a.next)}`}
                    </span>
                  </div>
                  <div className="mt-2 flex gap-1">
                    {a.steps.map((step, index) => (
                      <span
                        key={step}
                        title={`${TIERS[index].name}: ${formatNumber(step)}`}
                        className="h-1.5 flex-1 rounded-item"
                        style={{
                          backgroundColor: TIERS[index].color,
                          opacity: index <= a.tier ? 1 : 0.18,
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

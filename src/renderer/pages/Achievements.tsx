import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { StatHeader } from "../components/StatHeader";
import { useViewState } from "../hooks/useViewState";
import { useScopedIpc } from "../hooks/useIpc";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useScopedQueue } from "../lib/historyScope";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { formatCompact, formatNumber } from "../lib/format";
import { Medal } from "../components/Medal";
import { FilterChip } from "../components/FilterChip";
import { Panel } from "../components/Panel";
import { SectionTitle } from "../components/SectionTitle";
import { WeeklyMissions } from "../components/WeeklyMissions";
import { Button } from "../components/ui/button";
import { ACHIEVEMENTS, TIERS, UNITS, progressOf } from "../lib/achievements";
import { achievementTiers, onTheme } from "../lib/gamePalettes";

const CATEGORIES = ["All", ...new Set(ACHIEVEMENTS.map((a) => a.category))];

function Emblem({ tier, size }: { tier: number; size?: number }) {
  const color = tier < 0 ? achievementTiers.none : TIERS[tier].color;
  return <Medal color={color} earned={tier >= 0} size={size} />;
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
  const [sort, setSort] = useViewState("achievements.sort", "");

  const graded = data ? ACHIEVEMENTS.map((a) => ({ ...a, ...progressOf(a, data) })) : [];
  const points = graded.reduce((sum, a) => sum + a.points, 0);
  const maxPoints = ACHIEVEMENTS.length * TIERS.reduce((sum, t) => sum + t.points, 0);
  // Overall rank follows the average number of tiers reached per achievement
  const reached = graded.reduce((sum, a) => sum + a.tier + 1, 0);
  const overall = graded.length ? Math.floor(reached / graded.length) - 1 : -1;
  const shown = graded.filter((a) => category === "All" || a.category === category);
  // Same tier: the one closer to its next threshold goes first
  if (sort === "tier") shown.sort((a, b) => b.tier - a.tier || b.fraction - a.fraction);
  const closest = graded
    .filter((a) => a.next !== undefined)
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, 3);

  const milestones = [
    { key: "wins", label: "Victories", art: "Ashe" },
    { key: "champions", label: "Champions played", art: "Aatrox" },
    { key: "games", label: "Matches played", art: "Jhin" },
    { key: "greatScores", label: "90+ Rift Rating", art: "Senna" },
  ].flatMap((item) => graded.filter((a) => a.key === item.key).map((a) => ({ ...a, ...item })));
  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <StatHeader
        large
        title="Achievements"
        compactSubtitle
        artKey="Garen"
        stats={[]}
        subtitle={
          data
            ? `Personal milestones · ${milestones.filter((a) => a.tier >= 0).length} of ${milestones.length} reached`
            : undefined
        }
        aboveStats={
          data && (
            <div className="mt-5 grid gap-4 lg:grid-cols-[1.16fr_1fr] lg:grid-rows-3">
              {milestones.map(({ key, label, art, value, steps }, index) => {
                const next = steps.find((step) => value < step);
                const goal = next ?? steps[steps.length - 1];
                const done = next === undefined;
                const passed = steps.filter((step) => value >= step).length;
                return (
                  <div
                    key={key}
                    className={`on-art relative flex flex-col overflow-hidden rounded-panel bg-lol-card px-6 text-lol-text-bright ${index === 0 ? "min-h-[clamp(280px,calc(var(--cw,1200px)*0.205),420px)] justify-end py-6 lg:row-span-3" : "justify-center py-4"}`}
                  >
                    <img
                      src={CHAMPION_SPLASH_URL(art)}
                      alt=""
                      className={`absolute inset-0 h-full w-full object-cover object-[70%_23%] ${index === 0 ? "opacity-90 [mask-image:linear-gradient(black,transparent)]" : "opacity-45 [mask-image:linear-gradient(90deg,transparent,black)]"}`}
                    />
                    <div
                      className={`relative flex gap-2 ${index === 0 ? "flex-1 flex-col-reverse items-start" : "items-center justify-between"}`}
                    >
                      <div className="text-panel font-semibold">
                        {label}
                        <div
                          className={`text-caption ${done ? "text-lol-win" : "text-lavender"} ${index === 0 ? "absolute top-0 rounded-item bg-black/70 px-3 py-1" : ""}`}
                        >
                          {done
                            ? "• Completed"
                            : passed > 0
                              ? `• ${TIERS[passed - 1].name} reached`
                              : "• In progress"}
                        </div>
                      </div>
                      <strong
                        className={`tracking-tight ${index === 0 ? "text-[clamp(42px,4vw,70px)]" : "text-headline"}`}
                      >
                        {formatNumber(value)}{" "}
                        <span className="text-[0.55em] text-lol-text">/ {formatNumber(goal)}</span>
                      </strong>
                    </div>
                    <div className="relative mt-3 h-1 rounded-full bg-white/15">
                      <div
                        className={`h-full rounded-item ${done ? "bg-lol-win" : "bg-lavender"}`}
                        style={{ width: Math.min(100, (value / goal) * 100) + "%" }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )
        }
      />
      <Panel variant="tile">
        <SectionTitle aside={<span className="text-caption text-lol-text">Monday to Sunday</span>}>
          This week
        </SectionTitle>
        <WeeklyMissions account={account} queue={queue} />
      </Panel>
      {data && (
        <div
          className="flex flex-wrap items-center gap-7 rounded-panel bg-lol-card p-8"
          style={{
            backgroundImage: `linear-gradient(100deg,color-mix(in srgb,${TIERS[overall]?.color ?? "var(--theme-slate)"} 15%,transparent),transparent 40%)`,
          }}
        >
          <Emblem tier={overall} size={92} />
          <div className="flex-1">
            <p
              className="text-hero-stat font-bold tracking-tight"
              style={{
                color: TIERS[overall] && onTheme(TIERS[overall].color),
              }}
            >
              {TIERS[overall]?.name ?? "Unranked"}
            </p>
            <p className="text-body text-lol-text">
              {formatNumber(points)} of {formatNumber(maxPoints)} points · {formatNumber(reached)}{" "}
              of {ACHIEVEMENTS.length * TIERS.length} tiers unlocked
            </p>
          </div>
          <div className="grid w-full grid-cols-5 gap-7 lg:w-3/5">
            {TIERS.map((tier, index) => (
              <div
                key={tier.name}
                className="flex flex-wrap items-center justify-center gap-x-2"
                title={tier.name}
              >
                <Emblem tier={index} size={38} />
                <span className="font-display text-title font-bold tabular-nums text-lol-text-bright">
                  {graded.filter((a) => a.tier === index).length}
                </span>
                <span className="w-full text-center text-caption leading-tight text-lol-text">
                  {tier.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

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
        <p className="rounded-tile bg-lol-card p-3 text-body text-lol-text">
          <span className="font-bold text-lol-win">Almost there: </span>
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
        <div className="ml-auto">
          <FilterChip
            active={sort === "tier"}
            onClick={() => setSort(sort === "tier" ? "" : "tier")}
          >
            Highest tier first
          </FilterChip>
        </div>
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
                    <span className="font-display text-title font-bold text-lol-text-bright">
                      {a.name}
                    </span>
                    <span
                      className="shrink-0 text-label font-bold"
                      style={{ color: a.tier < 0 ? "var(--theme-text)" : onTheme(color) }}
                    >
                      {a.tier < 0 ? "Locked" : TIERS[a.tier].name}
                    </span>
                  </div>
                  <div className="text-caption text-lol-text">{a.description}</div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-item"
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

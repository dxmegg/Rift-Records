import { StatHeader } from "../components/StatHeader";
import { useViewState } from "../hooks/useViewState";
// The League client's own challenges. Read from the client; the last answer is kept so the page
// still works while the client is closed.
import { useEffect, useState } from "react";
import type { ChallengesData } from "../../shared/api";
import { useIpc } from "../hooks/useIpc";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { formatNumber, formatTimeAgo } from "../lib/format";
import { achievementTiers, onTheme } from "../lib/gamePalettes";
import { FilterChip } from "../components/FilterChip";
import { SearchInput } from "../components/SearchInput";
import ScrollMore, { SCROLL_PAGE } from "../components/ScrollMore";

const SORTS = ["Closest to next tier", "Highest tier", "Name"] as const;
const KINDS = ["Any tiers", "Single tier", "Tiered"] as const;

const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
// Challenges are League's own, so they keep League's tiers; Achievements use the ranking's
const TIERS = Object.entries(achievementTiers)
  .filter(([name]) => name !== "none")
  .map(([name, color]) => ({ name: title(name), color }));
const tierIndex = (level: string) => TIERS.findIndex((t) => t.name.toUpperCase() === level);
// The client can count past the next threshold before it awards the tier
const passed = (c: { value: number; nextThreshold: number | null; reverse: boolean }) =>
  c.nextThreshold != null && // For a reverse one 0 means no attempt yet
  (c.reverse ? c.value > 0 && c.value <= c.nextThreshold : c.value >= c.nextThreshold);

export default function Challenges() {
  const status = useLcuStatus();
  const { data, loading, error, refetch } = useIpc<ChallengesData>(
    () => window.api.getChallenges(),
    [status === "disconnected"],
  );
  const [category, setCategory] = useViewState("challenges.category", "All");
  const [sort, setSort] = useViewState<(typeof SORTS)[number]>(
    "challenges.sort",
    "Closest to next tier",
  );
  const [search, setSearch] = useViewState("challenges.search", "");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("Any tiers");
  const [visible, setVisible] = useState(SCROLL_PAGE);
  useEffect(() => setVisible(SCROLL_PAGE), [category, kind, sort, search]);

  const challenges = data?.challenges ?? [];
  const categories = ["All", ...[...new Set(challenges.map((c) => c.category))].sort()];
  // Negative for thresholds already passed and finished challenges: they sort after the rest
  const fraction = (c: (typeof challenges)[number]) => {
    if (c.nextThreshold == null) return -1;
    if (passed(c)) return -0.5;
    const [done, goal] = c.reverse ? [c.nextThreshold, c.value] : [c.value, c.nextThreshold];
    return goal > 0 ? Math.min(1, done / goal) : 0;
  };
  const query = search.trim().toLowerCase();
  const shown = challenges
    .filter(
      (c) =>
        (category === "All" || c.category === category) &&
        (kind === "Any tiers" || (c.tiers.length === 1) === (kind === "Single tier")) &&
        `${c.name} ${c.description}`.toLowerCase().includes(query),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Highest tier"
          ? tierIndex(b.level) - tierIndex(a.level) || a.name.localeCompare(b.name)
          : fraction(b) - fraction(a),
    );

  return (
    <div className="flex min-h-full w-full flex-col gap-6">
      <StatHeader
        large
        title="Challenges"
        artKey="Ezreal"
        stats={[]}
        aboveStats={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body text-lol-text-bright">
              {data?.totalLevel
                ? `${title(data.totalLevel)} crystal · ${formatNumber(data.totalPoints)} points · `
                : ""}
              {data?.fetchedAt
                ? `${data.live ? "read from the client" : "saved copy from"} ${formatTimeAgo(data.fetchedAt)}`
                : "League of Legends challenges, read from the client"}
            </p>
            <FilterChip onClick={refetch} className="h-9 px-4">
              Refresh
            </FilterChip>
          </div>
        }
      />
      {error && (
        <p role="alert" className="text-lol-loss-text">
          Could not refresh challenges. Try Refresh again.
        </p>
      )}
      {loading && !data ? (
        <div className="py-10 text-center text-body text-lol-text">Loading…</div>
      ) : error && !data ? null : challenges.length === 0 ? (
        <div className="app-tile py-10 text-center text-body text-lol-text">
          {data?.error ?? "Start the League of Legends client and sign in to load your challenges."}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {categories.map((value) => (
              <FilterChip
                className="text-stat-label!"
                key={value}
                active={category === value}
                onClick={() => setCategory(value)}
              >
                {title(value)}
              </FilterChip>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-panel bg-lol-card p-3">
            {KINDS.map((value) => (
              <FilterChip key={value} active={kind === value} onClick={() => setKind(value)}>
                {value}
              </FilterChip>
            ))}
            <span className="mx-2 h-5 w-px bg-lol-border" aria-hidden="true" />
            {SORTS.map((value) => (
              <FilterChip key={value} active={sort === value} onClick={() => setSort(value)}>
                {value}
              </FilterChip>
            ))}
            <span className="ml-auto text-caption text-lol-text">
              {formatNumber(shown.length)} challenges
            </span>
            <SearchInput
              className="w-64"
              placeholder="Search challenges"
              aria-label="Search challenges"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="divide-y divide-line rounded-panel bg-lol-card px-4">
            {shown.length === 0 && (
              <p role="status" className="py-6 text-lol-text">
                No challenges match these filters.
              </p>
            )}
            {shown.slice(0, visible).map((c) => {
              const tier = tierIndex(c.level);
              const single = c.tiers.length === 1;
              const complete = c.nextThreshold == null;
              // A one-tier challenge wears that tier's colour, earned or not
              const shownTier = single ? tierIndex(c.tiers[0].level) : tier;
              const color = shownTier < 0 ? "var(--theme-slate)" : TIERS[shownTier].color;
              return (
                <div
                  key={c.id}
                  className="grid items-center gap-4 py-5 lg:grid-cols-[1.3fr_1fr_minmax(130px,0.4fr)]"
                >
                  <div>
                    <h2 className="text-card font-semibold text-lol-text-bright">{c.name}</h2>
                    <p className="text-body text-lol-text">{c.description}</p>
                  </div>
                  <span
                    className="flex items-center justify-end gap-3 text-body font-semibold lg:col-start-3 lg:row-start-1"
                    style={{ color: onTheme(color) }}
                  >
                    {single && shownTier >= 0
                      ? `${TIERS[shownTier].name} only`
                      : tier < 0
                        ? "Unranked"
                        : TIERS[tier].name}
                    <i
                      className="relative size-9 rounded-full border-4 border-black/40 ring-1 ring-current after:absolute after:inset-[5px] after:rotate-45 after:bg-white/60"
                      style={{ backgroundColor: color }}
                    />
                  </span>
                  <div className="flex flex-col gap-1.5 lg:col-start-2 lg:row-start-1">
                    <div className="h-1 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-item"
                        style={{
                          width: `${complete || passed(c) ? 100 : fraction(c) * 100}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                    <div className="order-first flex flex-wrap items-baseline justify-between text-caption [&>span:first-child]:text-title [&>span:first-child]:font-semibold [&>span:first-child]:text-lol-text-bright tabular-nums text-lol-text">
                      <span>
                        {complete
                          ? single
                            ? "Earned"
                            : `${formatNumber(c.value)} · complete`
                          : passed(c)
                            ? `${formatNumber(c.value)} · ${formatNumber(c.nextThreshold!)} reached`
                            : c.reverse
                              ? `${formatNumber(c.value)} · next at ${formatNumber(c.nextThreshold!)} or lower`
                              : `${formatNumber(c.value)} / ${formatNumber(c.nextThreshold!)}`}
                      </span>
                      {c.percentile != null && (
                        <span>top {c.percentile.toFixed(1)}% of players</span>
                      )}
                    </div>
                    {!single && (
                      <div className="flex gap-1">
                        {c.tiers.map((step) => {
                          const index = tierIndex(step.level);
                          return (
                            <span
                              key={step.level}
                              title={`${title(step.level)}: ${formatNumber(step.value)}`}
                              className="h-1 flex-1 rounded-item"
                              style={{
                                backgroundColor: TIERS[index]?.color ?? "var(--theme-slate)",
                                opacity: index <= tier ? 1 : 0.2,
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {shown.length > visible && (
            <ScrollMore onMore={() => setVisible((n) => n + SCROLL_PAGE)} />
          )}
        </>
      )}
    </div>
  );
}

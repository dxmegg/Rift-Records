import { StatHeader } from "../components/StatHeader";
import { useViewState } from "../hooks/useViewState";
// The League client's own challenges. Read from the client; the last answer is kept so the page
// still works while the client is closed.
import { useEffect, useState } from "react";
import type { ChallengesData } from "../../shared/api";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useScopedIpc } from "../hooks/useIpc";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { formatNumber, formatTimeAgo } from "../lib/format";
import { achievementTiers, onTheme } from "../lib/gamePalettes";
import { Medal } from "../components/Medal";
import { FilterChip } from "../components/FilterChip";
import { SearchInput } from "../components/SearchInput";
import ScrollMore from "../components/ScrollMore";

// Tiles are small, so a page holds more than a list page
const PAGE = 90;
const SORTS = ["Closest to next tier", "Highest tier", "Name"] as const;
const KINDS = ["Any tiers", "Single tier", "Tiered"] as const;

const title = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
// Challenges are League's own, so they keep League's tiers; Achievements use the ranking's
const TIERS = Object.entries(achievementTiers)
  .filter(([name]) => name !== "none")
  .map(([name, color]) => ({ name: title(name), color }));
const tierIndex = (level: string) => TIERS.findIndex((t) => t.name.toUpperCase() === level);
const tierColor = (index: number) => TIERS[index]?.color ?? "var(--theme-slate)";
// The client can count past the next threshold before it awards the tier
const passed = (c: { value: number; nextThreshold: number | null; reverse: boolean }) =>
  c.nextThreshold != null && // For a reverse one 0 means no attempt yet
  (c.reverse ? c.value > 0 && c.value <= c.nextThreshold : c.value >= c.nextThreshold);

type Challenge = ChallengesData["challenges"][number];
// Negative for thresholds already passed and finished challenges: they sort after the rest
const fraction = (c: Challenge) => {
  if (c.nextThreshold == null) return -1;
  if (passed(c)) return -0.5;
  const [done, goal] = c.reverse ? [c.nextThreshold, c.value] : [c.value, c.nextThreshold];
  return goal > 0 ? Math.min(1, done / goal) : 0;
};
const filled = (c: Challenge) => (c.nextThreshold == null || passed(c) ? 1 : fraction(c));
// A one-tier challenge wears that tier's colour, earned or not
const shownTier = (c: Challenge) => tierIndex(c.tiers.length === 1 ? c.tiers[0].level : c.level);

function Details({ c }: { c: Challenge }) {
  const tier = tierIndex(c.level);
  const single = c.tiers.length === 1;
  const complete = c.nextThreshold == null;
  const color = tierColor(shownTier(c));
  return (
    <section className="flex flex-col gap-3 rounded-panel bg-lol-card p-5">
      <div className="flex items-center gap-4">
        <Medal color={color} earned={tier >= 0} size={72} />
        <div className="min-w-0">
          <div className="text-caption font-semibold text-lol-text">
            {title(c.category)} ·{" "}
            <span style={{ color: onTheme(color) }}>
              {single && shownTier(c) >= 0
                ? `${TIERS[shownTier(c)].name} only`
                : tier < 0
                  ? "Unranked"
                  : TIERS[tier].name}
            </span>
          </div>
          <h2 className="text-card font-semibold text-lol-text-bright">{c.name}</h2>
        </div>
      </div>
      <p className="text-body text-lol-text">{c.description}</p>
      <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
        <span className="text-title font-semibold text-lol-text-bright">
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
          <span className="text-caption text-lol-text">
            top {c.percentile.toFixed(1)}% of players
          </span>
        )}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
        <div className="h-full" style={{ width: `${filled(c) * 100}%`, backgroundColor: color }} />
      </div>
      {!single && (
        <ul className="flex flex-col">
          {[...c.tiers].reverse().map((step) => {
            const index = tierIndex(step.level);
            const done = index <= tier;
            const next = !complete && step.value === c.nextThreshold && !done;
            return (
              <li
                key={step.level}
                className={`flex items-center gap-3 rounded-item px-2 py-0.5 text-caption tabular-nums ${next ? "bg-white/[0.08] text-lol-text-bright" : done ? "text-lol-text-bright" : "text-lol-text"}`}
              >
                <i
                  className="size-2.5 rotate-45 border"
                  style={{
                    borderColor: tierColor(index),
                    backgroundColor: done ? tierColor(index) : "transparent",
                  }}
                />
                <span className="flex-1">{title(step.level)}</span>
                <span>{formatNumber(step.value)}</span>
                <span className="w-14 text-right">{done ? "earned" : next ? "next" : ""}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function Challenges() {
  const status = useLcuStatus();
  // With the client closed the main process answers with the chosen account's saved copy
  const [account] = useActiveAccount();
  const { data, loading, error, refetch } = useScopedIpc<ChallengesData>(
    () => window.api.getChallenges(),
    [status === "disconnected" ? "closed" : "open", account],
  );
  const [category, setCategory] = useViewState("challenges.category", "All");
  const [sort, setSort] = useViewState<(typeof SORTS)[number]>(
    "challenges.sort",
    "Closest to next tier",
  );
  const [search, setSearch] = useViewState("challenges.search", "");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("Any tiers");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [visible, setVisible] = useState(PAGE);
  useEffect(() => setVisible(PAGE), [category, kind, sort, search]);

  const challenges = data?.challenges ?? [];
  const categories = ["All", ...[...new Set(challenges.map((c) => c.category))].sort()];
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
  const selected = shown.find((c) => c.id === selectedId) ?? shown[0];
  const counts = TIERS.map((t) => ({
    ...t,
    count: challenges.filter((c) => c.level === t.name.toUpperCase()).length,
  }));
  const unranked = challenges.length - counts.reduce((sum, t) => sum + t.count, 0);
  const distribution = [
    ...counts.reverse(),
    { name: "Unranked", color: "var(--theme-slate)", count: unranked },
  ].filter((t) => t.count > 0);

  return (
    <div className="flex min-h-full w-full flex-col gap-6">
      <StatHeader large title="Challenges" artKey="Ezreal" stats={[]} />
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-lol-loss-text">
          {data ? "Could not refresh challenges." : "Could not load challenges."}
          <FilterChip onClick={refetch}>Retry</FilterChip>
        </div>
      )}
      {loading && !data ? (
        <div className="py-10 text-center text-body text-lol-text">Loading…</div>
      ) : error && !data ? null : challenges.length === 0 ? (
        <div className="app-tile py-10 text-center text-body text-lol-text">
          {data?.error ?? "Start the League of Legends client and sign in to load your challenges."}
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(300px,28vw,440px)]">
          <div className="flex min-w-0 flex-col gap-3">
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
            <div className="flex flex-wrap items-center gap-2">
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
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-caption text-lol-text">
                {formatNumber(shown.length)} challenges · bar shows progress to the next tier
              </span>
              <SearchInput
                className="w-64"
                placeholder="Search challenges"
                aria-label="Search challenges"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {shown.length === 0 && (
              <p role="status" className="py-6 text-lol-text">
                No challenges match these filters.
              </p>
            )}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(108px,1fr))] gap-2">
              {shown.slice(0, visible).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c === selected}
                  data-tip={`${c.name}: ${c.description}`}
                  onClick={() => setSelectedId(c.id)}
                  className={`flex h-[132px] flex-col items-center gap-1.5 rounded-card border px-2.5 py-2.5 ${c === selected ? "border-lavender bg-card-active text-lol-text-bright shadow-[inset_0_-2px_var(--theme-lavender)]" : "border-line bg-lol-card text-lol-text hover:border-line-hover hover:bg-lol-card-hover"}`}
                >
                  <Medal color={tierColor(shownTier(c))} earned={tierIndex(c.level) >= 0} />
                  <span className="line-clamp-2 text-center text-caption">{c.name}</span>
                  <span className="mt-auto h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <span
                      className="block h-full"
                      style={{
                        width: `${filled(c) * 100}%`,
                        backgroundColor: tierColor(shownTier(c)),
                      }}
                    />
                  </span>
                </button>
              ))}
            </div>
            {shown.length > visible && <ScrollMore onMore={() => setVisible((n) => n + PAGE)} />}
          </div>
          <aside className="flex flex-col gap-3 lg:sticky lg:top-3 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-panel bg-lol-card p-4">
                <div className="text-caption font-semibold text-lol-text">Crystal level</div>
                <div className="text-title font-semibold text-lol-text-bright">
                  {data?.totalLevel ? title(data.totalLevel) : "–"}
                </div>
                {data?.totalLevel && (
                  <div className="text-caption tabular-nums text-lol-text">
                    {formatNumber(data.totalPoints)} points
                  </div>
                )}
              </div>
              <div className="flex flex-col items-start gap-1.5 rounded-panel bg-lol-card p-4">
                <div className="text-caption text-lol-text">
                  {data?.fetchedAt
                    ? `${data.live ? "Read from the client" : "Saved copy from"} ${formatTimeAgo(data.fetchedAt)}`
                    : "Read from the client"}
                </div>
                <FilterChip onClick={refetch}>Refresh</FilterChip>
              </div>
            </div>
            {selected && <Details c={selected} />}
            <div className="rounded-panel bg-lol-card p-4">
              <div className="flex justify-between text-caption font-semibold text-lol-text">
                <span>Tier distribution</span>
                <span>{formatNumber(challenges.length)} challenges</span>
              </div>
              <div className="my-2 flex h-3 gap-0.5 overflow-hidden rounded-full">
                {distribution.map((t) => (
                  <span key={t.name} style={{ flexGrow: t.count, backgroundColor: t.color }} />
                ))}
              </div>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-caption xl:grid-cols-3">
                {distribution.map((t) => (
                  <li key={t.name} className="flex items-center gap-2 text-lol-text">
                    <i className="size-2.5 rotate-45" style={{ backgroundColor: t.color }} />
                    <span className="flex-1">{t.name}</span>
                    <b className="tabular-nums text-lol-text-bright">{t.count}</b>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

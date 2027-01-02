import { ACTIVE_ACCOUNT_EVENT } from "../lib/accountsEvent";
import { restoreScrollEnabled } from "../lib/restoreScroll";
import { StatsScope } from "../components/StatsScope";
import { HistoryPresets } from "../components/HistoryPresets";
import { MAX_MATCH_TAG_LENGTH } from "../../shared/match-annotations";
import type { HistoryPresetFilters } from "../lib/historyPresets";
import { useViewState } from "../hooks/useViewState";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { useNavigate, useNavigationType } from "react-router-dom";
import { toast } from "sonner";
import type { MatchListItem } from "../../shared/api";
import { DayHeader, SessionHeader } from "../components/MatchGroupHeaders";
import { MatchCalendar } from "../components/MatchCalendar";
import { groupDaysAndSessions, matchRange } from "../lib/matchSessions";
import { useSessionGrouping } from "../hooks/useSessionGrouping";
import { QUEUE_GROUP_ARENA } from "../../shared/queues";
import { ChampionCombobox } from "../components/ChampionCombobox";
import { ContextMenu } from "../components/ContextMenu";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { FilterSelect, ResultTabs, SORT_OPTIONS } from "../components/MatchFilters";
import { ArrowDownIcon, StarIcon } from "../components/icons";
import { MatchCard, MatchCardHeader } from "../components/MatchCard";
import { scopeLabel } from "../components/QueueSelect";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useActiveMode } from "../hooks/useActiveMode";
import { useScopedIpc } from "../hooks/useIpc";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { ReadError } from "../components/ReadError";
import { MATCH_HISTORY_PAGE_SIZE } from "../lib/navigationPrefetch";
import { useMatches } from "../hooks/useMatches";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { formatNumber, formatPatch, formatPlaytime } from "../lib/format";
import { StatHeader } from "../components/StatHeader";
import { useScopedQueue } from "../lib/historyScope";
import { qualityClass, qualityTier } from "../lib/quality";
import { qualityMode } from "../../shared/queues";
import type { MatchFilterOptions, MatchSort, MatchSortDir } from "../lib/types";

// Where the list was left, so Back from a match returns to the same card
let leftAt = 0;
let leftGame = "";
const gameKey = (match: MatchListItem) => `${match.game_id}:${match.puuid}`;
const markLeft = (match: MatchListItem) => {
  leftGame = gameKey(match);
};

function MenuItem({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-body text-lol-text-bright hover:bg-white/5"
    >
      {children}
    </button>
  );
}

// Every toolbar control is 38px tall with the same radius as the search box and tabs
const SELECT_CLASS = "h-[33px] rounded-item px-3.5";

const NO_OPTIONS: MatchFilterOptions = {
  patches: [],
  champions: [],
  queues: [],
  accounts: [],
  hasFavorites: false,
};

export default function MatchHistoryTab() {
  const champData = useChampionData();
  const [account] = useActiveAccount();
  const [dataMode] = useActiveMode();
  const [championFilter, setChampionFilter] = useViewState<number | undefined>(
    "historyTab.champion",
    undefined,
  );
  const [patchFilter, setPatchFilter] = useViewState<string | undefined>(
    "historyTab.patch",
    undefined,
  );
  const [localQueue, setQueueFilter] = useViewState<number | undefined>(
    "historyTab.queue",
    undefined,
  );
  const queueFilter = useScopedQueue(localQueue);
  const [resultFilter, setResultFilter] = useViewState<"win" | "loss" | undefined>(
    "historyTab.result",
    undefined,
  );
  const [turn, setTurn] = useViewState<"comeback" | "thrown" | undefined>(
    "historyTab.turn",
    undefined,
  );
  const [sort, setSort] = useViewState<MatchSort | undefined>("historyTab.sort", undefined);
  const [sortDir, setSortDir] = useViewState<MatchSortDir>("historyTab.sortDir", "desc");
  const [favoritesOnly, setFavoritesOnly] = useViewState("historyTab.favorites", false);
  const [tagFilter, setTagFilter] = useViewState<string | undefined>("historyTab.tag", undefined);
  const [presetReset, setPresetReset] = useState(0);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    match: MatchListItem;
  } | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const [selectedDay, setSelectedDay] = useViewState<number | undefined>(
    "historyTab.day",
    undefined,
  );
  const filters = {
    championId: championFilter,
    patch: patchFilter,
    queue: queueFilter,
    account,
    result: resultFilter,
    turn,
    favorites: favoritesOnly,
    tag: tagFilter,
  };
  const range = selectedDay == null ? undefined : matchRange(selectedDay);
  const { matches, loading, error, hasMore, loadMore, reload, isPlaceholderData } = useMatches(
    { ...filters, ...range, sort, sortDir },
    MATCH_HISTORY_PAGE_SIZE,
    presetReset,
    true,
  );
  const {
    data: summary,
    error: summaryError,
    refetch: retrySummary,
  } = useScopedIpc(
    () => window.api.getMatchSummary({ ...filters, ...range }),
    [
      championFilter,
      patchFilter,
      queueFilter,
      account,
      resultFilter,
      turn,
      Number(favoritesOnly),
      tagFilter,
      selectedDay,
    ],
    true,
    { resource: "match-history-summary", keepPreviousData: false },
  );
  const {
    data: tags,
    error: tagsError,
    refetch: retryTags,
  } = useScopedIpc(() => window.api.getMatchTags(), [], true, {
    resource: "match-history-tags",
  });

  const options = useScopedIpc(
    () =>
      window.api.getMatchFilterOptions({
        championId: championFilter,
        patch: patchFilter,
        queue: queueFilter,
        account: account === "all" ? undefined : account,
      }),
    [championFilter, patchFilter, queueFilter, account],
  );
  const filterOptions = options.data ?? NO_OPTIONS;

  const navigate = useNavigate();
  const lcuStatus = useLcuStatus();

  const copyId = async (gameId: number) => {
    setContextMenu(null);
    await window.api.copyText(String(gameId));
    toast("Match ID copied", { description: String(gameId) });
  };

  // One game through the Data Downloader: the client when it is on, which also reaches games
  // older than the last 1000, and Riot's servers when it is not
  const redownload = async (gameId: number) => {
    setContextMenu(null);
    const online = lcuStatus === "connected" || lcuStatus === "ingame";
    const result = await window.api.startDataDownload({
      source: online ? "sgp-single" : "match-v5",
      mode: "refresh",
      scope: "all",
      filter: { gameIds: [gameId] },
    });
    if (result.started) {
      toast("Downloading the game again", {
        action: {
          label: "Jobs",
          onClick: () => navigate("/tools/jobs"),
        },
      });
    } else if (result.reason !== "cancelled") {
      toast("The download did not start", {
        description: result.by ? `${result.by} is running` : String(result.reason),
      });
    }
  };

  const toggleFavorite = async (match: MatchListItem) => {
    setContextMenu(null);
    await window.api.toggleFavorite(match.game_id);
    const updated = await options.refetchData();
    if (updated && !updated.hasFavorites) setFavoritesOnly(false);
  };

  // A filter chosen for one account can match nothing for the next one. Listens for the switch
  // itself: the account value also changes while it loads, which must not clear saved filters.
  useEffect(() => {
    const reset = () => {
      setChampionFilter(undefined);
      setPatchFilter(undefined);
      setQueueFilter(undefined);
      setResultFilter(undefined);
      setTurn(undefined);
      setTagFilter(undefined);
      setSelectedDay(undefined);
    };
    window.addEventListener(ACTIVE_ACCOUNT_EVENT, reset);
    return () => window.removeEventListener(ACTIVE_ACCOUNT_EVENT, reset);
  }, [
    setChampionFilter,
    setPatchFilter,
    setQueueFilter,
    setResultFilter,
    setTurn,
    setTagFilter,
    setSelectedDay,
  ]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMore();
      },
      { root: rootRef.current?.closest("main"), rootMargin: "300px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
    // A background refresh can replace rows without changing the sentinel's position.
  }, [loadMore, matches]);

  // The column labels stick while the list scrolls. They are see-through at rest, so the panel's
  // pointer light reaches them, and solid only once cards pass behind them.
  const headerSentinelRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  const hasMatches = matches.length > 0;
  useEffect(() => {
    const el = headerSentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting), {
      threshold: 0,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMatches]);

  const [openKey, setOpenKey] = useState<string | null>(null);
  const toggleOpen = useCallback((match: MatchListItem) => {
    setOpenKey((current) => (current === gameKey(match) ? null : gameKey(match)));
  }, []);

  const rootRef = useRef<HTMLDivElement>(null);
  const goingBack = useNavigationType() === "POP";
  const [returnTop] = useState(() => (goingBack && restoreScrollEnabled() ? leftAt : 0));
  const restored = useRef(false);
  useLayoutEffect(() => {
    const scroller = rootRef.current?.closest("main");
    // Sample on exit so scrolling never has to flush layout just to remember its position.
    return () => {
      if (scroller) leftAt = scroller.scrollTop;
    };
  }, []);

  useLayoutEffect(() => {
    if (restored.current || matches.length === 0 || isPlaceholderData) return;
    const scroller = rootRef.current?.closest("main");
    if (scroller && returnTop > 0) {
      scroller.scrollTop = returnTop;
      if (scroller.scrollTop + 1 < returnTop && !error && (loading || hasMore)) {
        loadMore();
        return;
      }
    }
    restored.current = true;
  }, [matches.length, returnTop, isPlaceholderData, loading, hasMore, error, loadMore]);

  const filtered =
    selectedDay != null ||
    championFilter !== undefined ||
    patchFilter !== undefined ||
    (dataMode === "all" && localQueue !== undefined) ||
    resultFilter !== undefined ||
    turn !== undefined ||
    favoritesOnly ||
    tagFilter !== undefined;
  const clearFilters = () => {
    setChampionFilter(undefined);
    setPatchFilter(undefined);
    setQueueFilter(undefined);
    setResultFilter(undefined);
    setTurn(undefined);
    setSelectedDay(undefined);
    setFavoritesOnly(false);
    setTagFilter(undefined);
  };
  const applyPreset = (preset: HistoryPresetFilters) => {
    const restrictedQueue =
      dataMode !== "all" && preset.queue != null && preset.queue !== queueFilter;
    if (restrictedQueue || (dataMode === "arena" && preset.turn)) {
      toast("Some saved filters are unavailable in this mode", {
        description: "The view uses the active mode's queue and available filters.",
      });
    }
    setChampionFilter(preset.championId);
    setPatchFilter(preset.patch);
    setQueueFilter(dataMode === "all" ? preset.queue : undefined);
    setResultFilter(preset.result);
    setTurn(dataMode === "arena" ? undefined : preset.turn);
    setFavoritesOnly(preset.favorites === true);
    setTagFilter(preset.tag);
    setSort(preset.sort);
    setSortDir(preset.sortDir ?? "desc");
    setSelectedDay(undefined);
    setOpenKey(null);
    rootRef.current?.closest(".overflow-y-auto")?.scrollTo({ top: 0 });
    setPresetReset((token) => token + 1);
  };
  const failed = (what: string) => (err: unknown) => {
    toast(what, { description: err instanceof Error ? err.message : String(err) });
  };

  // Days and sessions only read right when the list is in time order
  const [grouping] = useSessionGrouping();
  const days = useMemo(
    () =>
      grouping !== "off" && (!sort || sort === "date")
        ? groupDaysAndSessions(matches, grouping)
        : null,
    [sort, matches, grouping],
  );
  // Stable, so opening the menu does not redraw every card
  const openMenu = useCallback((e: MouseEvent, match: MatchListItem) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, match });
  }, []);
  // Keep the first page fully laid out and preserve the saved pixel offset on Back.
  const skipOffscreenLayout = matches.length > MATCH_HISTORY_PAGE_SIZE && returnTop === 0;
  const renderCard = (match: MatchListItem, index: number) => (
    <MatchCard
      // The combined view can list one game once per tracked account
      key={`${match.game_id}-${index}`}
      match={match}
      championName={getChampionName(champData, match.champion_id)}
      onContextMenu={openMenu}
      onOpen={markLeft}
      onToggle={toggleOpen}
      open={openKey === gameKey(match)}
      returned={goingBack && gameKey(match) === leftGame}
      skipOffscreenLayout={skipOffscreenLayout}
    />
  );

  return (
    <div ref={rootRef} className="flex min-h-full w-full flex-col gap-3 [overflow-anchor:none]">
      <StatsScope
        account={account}
        queue={queueFilter}
        period={selectedDay == null ? "All dates" : new Date(selectedDay).toLocaleDateString()}
      />
      <StatHeader
        large
        title="Match History"
        artKey="Ashe"
        titleActions={
          <MatchCalendar filters={filters} selected={selectedDay} onChange={setSelectedDay} />
        }
        stats={
          summary && summary.games > 0
            ? [
                {
                  label: `${formatNumber(summary.games)} games`,
                  // Wins and losses leave remakes out, so say where the difference goes
                  sub:
                    summary.games > summary.wins + summary.losses
                      ? `${formatNumber(summary.games - summary.wins - summary.losses)} remakes`
                      : undefined,
                  value: `${formatNumber(summary.wins)} wins, ${formatNumber(summary.losses)} losses`,
                  display: (
                    <span className="flex items-center gap-2 text-[length:clamp(18px,1.6vw,22px)]">
                      <span className="text-lol-win">{formatNumber(summary.wins)}W</span>
                      <span className="text-lol-loss-text">{formatNumber(summary.losses)}L</span>
                      {summary.wins + summary.losses > 0 && (
                        <span
                          className="hidden h-1 w-14 overflow-hidden rounded-full bg-lol-loss xl:flex"
                          aria-hidden="true"
                        >
                          <span
                            className="bg-lol-win"
                            style={{
                              width: `${(summary.wins / (summary.wins + summary.losses)) * 100}%`,
                            }}
                          />
                        </span>
                      )}
                    </span>
                  ),
                },
                {
                  label: "Win rate",
                  value:
                    summary.wins + summary.losses > 0
                      ? `${Math.round((summary.wins / (summary.wins + summary.losses)) * 100)}%`
                      : "—",
                  display:
                    summary.wins + summary.losses > 0 ? (
                      <span
                        className={qualityClass(
                          qualityTier(
                            "winRate",
                            (summary.wins / (summary.wins + summary.losses)) * 100,
                            qualityMode(queueFilter),
                            summary.wins + summary.losses,
                          ),
                        )}
                      >
                        {Math.round((summary.wins / (summary.wins + summary.losses)) * 100)}%
                      </span>
                    ) : undefined,
                },
                {
                  label: "KDA",
                  value: ((summary.kills + summary.assists) / Math.max(summary.deaths, 1)).toFixed(
                    2,
                  ),
                },
                {
                  label: "Avg. rating",
                  value: summary.avgScore == null ? "—" : summary.avgScore.toFixed(0),
                },
                { label: "Time played", value: formatPlaytime(summary.playedSec) },
              ]
            : []
        }
      />

      <div className="flex flex-col">
        {(summaryError !== null || tagsError !== null) && (
          <ReadError
            text="Could not load the match summary or tags."
            onRetry={() => Promise.all([retrySummary(), retryTags()])}
          />
        )}
        <div
          data-surface="operate"
          className="mb-2 flex flex-wrap items-center gap-2 rounded-panel border border-line bg-lol-card p-3"
        >
          <ResultTabs value={resultFilter} onChange={setResultFilter} className="h-[33px]" />
          <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
          <ChampionCombobox
            value={championFilter ?? null}
            onChange={(value) => setChampionFilter(value ?? undefined)}
            placeholder="Champion"
            showControls
          />
          <FilterSelect
            className={SELECT_CLASS}
            value={patchFilter}
            onChange={setPatchFilter}
            placeholder="All patches"
            title="Patch"
            options={[
              ...new Set(
                patchFilter ? [patchFilter, ...filterOptions.patches] : filterOptions.patches,
              ),
            ].map((patch) => ({
              value: patch,
              label: `Patch ${formatPatch(patch)}`,
            }))}
          />
          {dataMode === "all" && (
            <FilterSelect
              className={SELECT_CLASS}
              title="Filter by queue type"
              value={queueFilter}
              onChange={(value) => setQueueFilter(value === undefined ? undefined : Number(value))}
              placeholder="Queue Type"
              options={[
                ...new Set(
                  queueFilter == null
                    ? filterOptions.queues
                    : [queueFilter, ...filterOptions.queues],
                ),
              ].map((q) => ({
                value: q,
                label: q === QUEUE_GROUP_ARENA ? "All Arena" : scopeLabel(q),
              }))}
            />
          )}
          {dataMode !== "arena" &&
            (
              [
                ["comeback", "Comebacks", "Won after being 4k gold or more behind"],
                ["thrown", "Thrown leads", "Lost after being 4k gold or more ahead"],
              ] as const
            ).map(([value, label, hint]) => (
              <FilterChip
                key={value}
                active={turn === value}
                title={hint}
                onClick={() => setTurn(turn === value ? undefined : value)}
                className="!h-[33px] !rounded-item !px-3.5"
              >
                {label}
              </FilterChip>
            ))}
          {(filterOptions.hasFavorites || favoritesOnly) && (
            <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
          )}
          {(filterOptions.hasFavorites || favoritesOnly) && (
            <FilterChip
              active={favoritesOnly}
              onClick={() => setFavoritesOnly((v) => !v)}
              title={favoritesOnly ? "Showing favorites only" : "Only show favorites"}
              icon={
                <StarIcon className="h-3.5 w-3.5" fill={favoritesOnly ? "currentColor" : "none"} />
              }
              className={`!h-[33px] !rounded-item !px-3.5 ${favoritesOnly ? "!text-amber-400" : ""}`}
            >
              Favorites
            </FilterChip>
          )}
          <form
            key={tagFilter ?? ""}
            className="flex flex-wrap items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get("match-tag");
              setTagFilter(typeof value === "string" ? value.trim() || undefined : undefined);
            }}
          >
            <input
              aria-label="Match tag"
              name="match-tag"
              list="match-history-tags"
              placeholder="Match tag"
              defaultValue={tagFilter}
              maxLength={MAX_MATCH_TAG_LENGTH}
              className="h-[33px] w-32 rounded-item border border-line bg-lol-card px-2 text-caption"
            />
            <datalist id="match-history-tags">
              {tags?.map(({ key, name }) => (
                <option key={key} value={name} />
              ))}
            </datalist>
            <button
              type="submit"
              className="h-[33px] rounded-item border border-line px-2 text-caption"
            >
              Filter by tag
            </button>
            {tagFilter && (
              <FilterChip onClick={() => setTagFilter(undefined)}>Clear tag</FilterChip>
            )}
          </form>
          <HistoryPresets
            current={{
              championId: championFilter,
              patch: patchFilter,
              queue: queueFilter,
              result: resultFilter,
              turn,
              favorites: favoritesOnly,
              tag: tagFilter,
              sort,
              sortDir,
            }}
            onApply={applyPreset}
          />
          <div className="ml-auto flex items-center gap-2">
            <FilterSelect
              className={SELECT_CLASS}
              value={sort}
              onChange={(value) => {
                setSort(value);
                setSortDir("desc");
              }}
              placeholder="Sort: Date"
              title="Sort by"
              options={SORT_OPTIONS}
            />
            <FilterChip
              onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
              title={sortDir === "desc" ? "Highest or newest first" : "Lowest or oldest first"}
              icon={
                <ArrowDownIcon
                  className={`h-3.5 w-3.5 transition-transform ${sortDir === "asc" ? "rotate-180" : ""}`}
                />
              }
              className="!h-[33px] !w-[33px] !rounded-item !p-0"
            />
          </div>
        </div>

        {options.error && (
          <div role="alert" className="flex items-center gap-2 text-body text-lol-text">
            Could not load the filter options.{" "}
            <FilterChip onClick={options.refetch}>Retry</FilterChip>
          </div>
        )}
        {loading && matches.length === 0 && <LoadingSkeleton />}
        {!loading && !error && matches.length === 0 && (
          <div className="flex flex-col items-center gap-3">
            <EmptyState
              variant="roomy"
              className="w-full"
              text={filtered ? "No games match the current filters." : "No games here yet."}
            />
            {filtered && <FilterChip onClick={clearFilters}>Clear filters</FilterChip>}
          </div>
        )}

        {/* On windows narrower than the columns, scroll the list without widening the page. */}
        <div
          className="pb-1 max-[1050px]:overflow-x-auto"
          data-stale-data={isPlaceholderData}
          aria-busy={isPlaceholderData}
          inert={isPlaceholderData}
        >
          <div className="history-list group @container min-w-[680px]">
            {matches.length > 0 && (
              <>
                <div ref={headerSentinelRef} aria-hidden="true" className="h-px" />
                <div
                  className={`z-10 pt-2 ${openKey === null ? "sticky top-0" : "relative"} ${stuck ? "bg-[var(--theme-bg)]" : ""}`}
                >
                  <MatchCardHeader sort={sort} />
                </div>
              </>
            )}
            {days ? (
              <div className="flex flex-col gap-4">
                {days.map((day, dayIndex) => {
                  // The oldest day on screen may still have games to load: no totals yet
                  const partial = hasMore && dayIndex === days.length - 1;
                  return (
                    <section key={day.key}>
                      <DayHeader day={day} partial={partial} />
                      <div className="flex flex-col gap-4">
                        {day.sessions.map((session, i) => (
                          <div key={session.key}>
                            {(partial || day.sessions.length > 1) && (
                              <SessionHeader
                                session={session}
                                total={day.sessions.length}
                                partialDay={partial}
                                cut={partial && i === day.sessions.length - 1}
                              />
                            )}
                            <div className="flex flex-col gap-1 compact:gap-0.5">
                              {session.matches.map(renderCard)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-1 compact:gap-0.5">{matches.map(renderCard)}</div>
            )}
          </div>
        </div>

        {hasMore && <div ref={sentinelRef} className="h-1" />}
        {loading && matches.length > 0 && !isPlaceholderData && (
          <div className="py-3 text-center text-body text-lol-text">Loading...</div>
        )}
        {!loading && error && (
          <div role="alert" className="flex flex-col items-center gap-3 py-6 text-body">
            <p className="text-lol-loss-text">Unable to load matches: {error.message}</p>
            <FilterChip onClick={() => void reload()}>Try again</FilterChip>
          </div>
        )}
      </div>

      {contextMenu && (
        <ContextMenu x={contextMenu.x} y={contextMenu.y} onClose={() => setContextMenu(null)}>
          <MenuItem
            onClick={() =>
              void toggleFavorite(contextMenu.match).catch(failed("Favorite not saved"))
            }
          >
            <StarIcon
              className={`h-3.5 w-3.5 ${contextMenu.match.favorite ? "text-amber-400" : "text-lol-text"}`}
              fill={contextMenu.match.favorite ? "currentColor" : "none"}
            />
            {contextMenu.match.favorite ? "Remove from Favorites" : "Add to Favorites"}
          </MenuItem>
          <MenuItem
            onClick={() =>
              void copyId(contextMenu.match.game_id).catch(failed("Match ID not copied"))
            }
          >
            Copy match ID
          </MenuItem>
          <MenuItem onClick={() => navigate(`/tools/game/${contextMenu.match.game_id}`)}>
            Open in Game Inspector
          </MenuItem>
          <MenuItem
            onClick={() =>
              void redownload(contextMenu.match.game_id).catch(failed("The download did not start"))
            }
          >
            Download this game again
          </MenuItem>
        </ContextMenu>
      )}
    </div>
  );
}

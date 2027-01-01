import { useState, useLayoutEffect, useCallback, useRef } from "react";
import type { GamesUpdate } from "../../shared/api";
import type { MatchFilters, MatchListItem, MultikillType } from "../lib/types";
import {
  batchRefresh,
  discardPrefetch,
  getPrefetchedIpc,
  invalidateIpcResource,
  ipcKey,
  lastAnswers,
  remember,
} from "./useIpc.ts";

type MatchPage = { matches: MatchListItem[]; total: number };
type QueuedRefresh = { revision: number; changed?: number[] };

export function queueMatchHistoryRefresh(
  queued: QueuedRefresh | undefined,
  loadedRevision: number,
  revision: number,
  { added, changed }: GamesUpdate,
): QueuedRefresh {
  const previous = queued?.revision ?? loadedRevision;
  // An unscoped or missed invalidation makes the loaded cards unsafe to reuse.
  if ((queued && !queued.changed) || previous + 1 !== revision || (!changed && !added.length)) {
    return { revision };
  }
  return {
    revision,
    changed: [...new Set([...(queued?.changed ?? []), ...added, ...(changed ?? [])])],
  };
}

export function mergeMatchHistory(
  previous: MatchListItem[],
  update: MatchPage & { order?: number[] },
) {
  if (!update.order) throw new Error("Missing match history order.");
  const rows = new Map(previous.map((match) => [match.game_id, match]));
  for (const match of update.matches) rows.set(match.game_id, match);
  const matches = update.order.map((id) => {
    const match = rows.get(id);
    if (!match) throw new Error("Missing match in the refreshed history.");
    return match;
  });
  return { matches, total: update.total };
}

const PAGE_SIZE = 20;
let matchPagesRevision = 0;

export function invalidateMatchPages() {
  matchPagesRevision++;
  invalidateIpcResource("matches");
}

// Keep the full visible range on refresh without sending more than four pages in one IPC.
export async function readMatchHistoryRange(
  read: (limit: number, offset: number) => Promise<MatchPage>,
  offset: number,
  limit: number,
  pageSize: number,
  isCurrent: () => boolean,
): Promise<MatchPage | undefined> {
  const chunkSize = Math.min(4 * pageSize, 500);
  const first = await read(Math.min(limit, chunkSize), offset);
  if (!isCurrent()) return;
  const { total } = first;
  if (!first.matches.length || first.matches.length >= Math.min(limit, total - offset)) {
    return first;
  }

  const matches = [...first.matches];
  const wanted = Math.min(limit, total - offset);
  while (matches.length < wanted) {
    const page = await read(Math.min(wanted - matches.length, chunkSize), offset + matches.length);
    if (!isCurrent()) return;
    if (page.total !== total || !page.matches.length) {
      throw new Error("The match list changed during refresh.");
    }
    matches.push(...page.matches);
  }
  if (new Set(matches.map((match) => match.game_id)).size !== matches.length) {
    throw new Error("The match list changed during refresh.");
  }
  return { matches, total };
}

export function matchPageKey(filters: MatchFilters, pageSize: number) {
  const {
    championId,
    patch,
    queue,
    account,
    sort,
    sortDir,
    multikills,
    favorites,
    tag,
    result,
    turn,
    fromMs,
    untilMs,
    timePeriod,
  } = filters;
  return ipcKey("matches", [
    championId,
    patch,
    queue,
    account,
    sort,
    sortDir,
    multikills?.join(",") ?? "",
    favorites,
    tag,
    result,
    turn,
    fromMs,
    untilMs,
    timePeriod,
    pageSize,
  ]);
}

export function useMatches(
  filters: MatchFilters = {},
  pageSize = PAGE_SIZE,
  resetToken = 0,
  reuseCachedPages = false,
) {
  const {
    championId,
    patch,
    queue,
    account,
    sort,
    sortDir,
    multikills,
    favorites,
    tag,
    result: resultFilter,
    turn,
    fromMs,
    untilMs,
    timePeriod,
  } = filters;
  // Arrays are recreated each render, so the joined string is what the hook
  // actually depends on. The list is rebuilt from it below rather than closing
  // over the array, which keeps every dependency here a primitive.
  const multikillsKey = multikills?.join(",") ?? "";
  const key = matchPageKey(filters, pageSize);
  const cached = lastAnswers.get(key) as MatchPage | undefined;
  const [matches, setMatches] = useState<MatchListItem[]>(() => cached?.matches ?? []);
  const [total, setTotal] = useState(() => cached?.total ?? 0);
  const [dataKey, setDataKey] = useState(cached ? key : "");
  const [loadKey, setLoadKey] = useState(key);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [hasMore, setHasMore] = useState(false);

  // How many rows are already loaded. Held in a ref rather than read from
  // matches.length so that appending a page doesn't change `load`'s identity —
  // if it did, the effect below would re-run on every page and reset the list.
  const offsetRef = useRef(0);
  const loaded = useRef(cached?.matches ?? []);
  const dataRevision = useRef(matchPagesRevision);
  // Only the newest request may write state: a slow response for an old filter
  // must not replace, or be appended to, the list for the current one
  const requestId = useRef(0);
  const invalidate = useCallback(() => {
    requestId.current++;
  }, []);
  // Observers can fire again before the loading state has reached the next render.
  const requestPending = useRef(false);
  const activeKey = useRef(key);

  const load = useCallback(
    // Quiet refreshes keep the list on screen while the reader reconciles it.
    async (reset = false, quiet = false, startOver = false, changed?: number[]) => {
      if (activeKey.current !== key) return;
      const id = ++requestId.current;
      const revision = matchPagesRevision;
      const isCurrent = () => id === requestId.current && revision === matchPagesRevision;
      const shown = offsetRef.current;
      const filtersChanged = dataKeyRef.current !== key;
      setLoadKey(key);
      // A filter change invalidates the offset even if its response never lands
      // A quiet reload keeps it: if that fails, the rows on screen are still the loaded ones
      if (reset && !quiet) offsetRef.current = 0;
      requestPending.current = true;
      if (startOver) {
        lastAnswers.delete(key);
        discardPrefetch(key);
        loaded.current = [];
        setMatches([]);
        setTotal(0);
        setHasMore(false);
      }
      // Remembered pages can draw immediately and keep their pagination offset.
      const known = reset && !quiet ? (lastAnswers.get(key) as MatchPage | undefined) : undefined;
      // Route prefetch covers one page; it cannot replace a longer list restored on Back.
      const pending =
        reset && !quiet && (known?.matches.length ?? 0) <= pageSize
          ? getPrefetchedIpc<MatchPage>(key)
          : undefined;
      if (quiet) discardPrefetch(key);
      if (known) {
        loaded.current = known.matches;
        setMatches(known.matches);
        setTotal(known.total);
        setHasMore(known.matches.length < known.total);
        offsetRef.current = known.matches.length;
        dataRevision.current = revision;
        dataKeyRef.current = key;
        setDataKey(key);
        if (reuseCachedPages) {
          setError(null);
          setLoading(false);
          requestPending.current = false;
          return true;
        }
      }
      // Stays on with a remembered page drawn: the list shows, and no next page is asked yet
      // With nothing on screen a quiet reload shows it too, not "no games"
      if (!quiet || shown === 0) setLoading(true);
      setError(null);
      const offset = reset ? 0 : offsetRef.current;
      // A refresh replaces the loaded range so inserts and deletions cannot shift the next offset.
      const limit = reset
        ? Math.max(pageSize, quiet ? shown : (known?.matches.length ?? 0))
        : pageSize;
      const readFilters: MatchFilters = {
        championId,
        patch,
        queue,
        account,
        sort,
        sortDir,
        favorites,
        tag,
        result: resultFilter,
        turn,
        fromMs,
        untilMs,
        timePeriod,
        // Safe to narrow: the key was joined from these same values.
        multikills: multikillsKey ? (multikillsKey.split(",") as MultikillType[]) : [],
      };
      try {
        const prefetched = pending ? await pending : null;
        if (!isCurrent()) return;
        let result: MatchPage | undefined;
        if (changed && quiet && !filtersChanged) {
          const previous = loaded.current;
          const update = await window.api.getMatchHistory(pageSize, 0, readFilters, {
            known: previous.map((match) => match.game_id),
            changed,
          });
          if (!isCurrent()) return;
          result = mergeMatchHistory(previous, update);
        } else {
          result =
            prefetched?.data ??
            (await readMatchHistoryRange(
              (take, start) => window.api.getMatchHistory(take, start, readFilters),
              offset,
              limit,
              pageSize,
              isCurrent,
            ));
        }
        if (!result || !isCurrent()) return;
        loaded.current = reset ? result.matches : [...loaded.current, ...result.matches];
        remember(key, { matches: loaded.current, total: result.total });
        setMatches(loaded.current);
        if (reset) {
          dataRevision.current = revision;
          dataKeyRef.current = key;
          setDataKey(key);
        }
        offsetRef.current = offset + result.matches.length;
        setTotal(result.total);
        setHasMore(offset + result.matches.length < result.total);
        return true;
      } catch (err) {
        if (!isCurrent()) return;
        if (filtersChanged && !known) {
          setMatches([]);
          setTotal(0);
          setHasMore(false);
        }
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        if (id === requestId.current) {
          requestPending.current = false;
          setLoading(false);
        }
      }
    },
    [
      championId,
      patch,
      queue,
      account,
      sort,
      sortDir,
      multikillsKey,
      favorites,
      tag,
      resultFilter,
      turn,
      fromMs,
      untilMs,
      timePeriod,
      pageSize,
      reuseCachedPages,
      key,
    ],
  );

  // `load` changes only when a filter changes, so this both loads the first
  // page and resets to it whenever the filters move.
  const dataKeyRef = useRef(dataKey);
  const appliedReset = useRef(resetToken);
  useLayoutEffect(() => {
    activeKey.current = key;
    const startOver = appliedReset.current !== resetToken;
    appliedReset.current = resetToken;
    let queued: QueuedRefresh | undefined;
    const updates = batchRefresh(
      async () => {
        const update = queued;
        const changed = update?.revision === matchPagesRevision ? update.changed : undefined;
        if ((await load(true, dataKeyRef.current === key, false, changed)) && queued === update) {
          queued = undefined;
        }
      },
      load(true, false, startOver),
    );
    const unsub = window.api.onGamesUpdated((update) => {
      queued = queueMatchHistoryRefresh(queued, dataRevision.current, matchPagesRevision, update);
      updates.enqueue();
    });
    return () => {
      activeKey.current = "";
      invalidate();
      updates.dispose();
      unsub();
    };
  }, [key, invalidate, load, resetToken]);

  const loadMore = useCallback(() => {
    // Not after a failure: the list's observer would ask again at once, forever
    if (
      !loading &&
      !error &&
      !requestPending.current &&
      hasMore &&
      dataRevision.current === matchPagesRevision
    )
      load(false);
  }, [loading, error, hasMore, load]);

  // After a change to the data: the list on screen stays until the new one is in
  const reload = useCallback(() => {
    if (activeKey.current !== key) return Promise.resolve();
    invalidateIpcResource("matches");
    return load(true, dataKeyRef.current === key);
  }, [key, load]);

  const isPlaceholderData = dataKey !== key && !cached && matches.length > 0;
  const pendingSelection = loadKey !== key;
  return {
    matches: dataKey !== key && cached ? cached.matches : matches,
    total: dataKey !== key && cached ? cached.total : total,
    loading: pendingSelection || loading,
    isPlaceholderData,
    error: pendingSelection ? null : error,
    hasMore: !pendingSelection && !isPlaceholderData && hasMore,
    loadMore,
    reload,
  };
}

import { useState, useLayoutEffect, useCallback, useRef } from "react";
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

type FirstPage = { matches: MatchListItem[]; total: number };

const PAGE_SIZE = 20;
let matchPagesRevision = 0;

export function invalidateMatchPages() {
  matchPagesRevision++;
  invalidateIpcResource("matches");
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
  const cached = lastAnswers.get(key) as FirstPage | undefined;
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
  const dataRevision = useRef(matchPagesRevision);
  // Only the newest request may write state: a slow response for an old filter
  // must not replace, or be appended to, the list for the current one
  const requestId = useRef(0);
  const invalidate = useCallback(() => {
    requestId.current++;
  }, []);
  // Observers can fire again before the loading state has reached the next render.
  const requestPending = useRef(false);

  const load = useCallback(
    // `quiet`: a new game reloads the list without the loading line
    async (reset = false, quiet = false, startOver = false) => {
      const id = ++requestId.current;
      const revision = matchPagesRevision;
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
        setMatches([]);
        setTotal(0);
        setHasMore(false);
      }
      // Remembered pages can draw immediately and keep their pagination offset.
      const known = reset && !quiet ? (lastAnswers.get(key) as FirstPage | undefined) : undefined;
      // Route prefetch covers one page; it cannot replace a longer list restored on Back.
      const pending =
        reset && !quiet && (known?.matches.length ?? 0) <= pageSize
          ? getPrefetchedIpc<FirstPage>(key)
          : undefined;
      if (quiet) discardPrefetch(key);
      if (known) {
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
          return;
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
      try {
        const prefetched = pending ? await pending : null;
        if (id !== requestId.current) return;
        const result = prefetched
          ? prefetched.data
          : await window.api.getMatchHistory(limit, offset, {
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
              // Safe to narrow: the key was joined from these same values
              multikills: multikillsKey ? (multikillsKey.split(",") as MultikillType[]) : [],
            });
        // An update can shift offsets before the queued refresh runs.
        if (id !== requestId.current || (!reset && revision !== matchPagesRevision)) return;
        if (reset) {
          if (revision === matchPagesRevision) remember(key, result);
          dataRevision.current = revision;
          setMatches(result.matches);
          dataKeyRef.current = key;
          setDataKey(key);
        } else {
          setMatches((prev) => {
            const all = [...prev, ...result.matches];
            if (revision === matchPagesRevision) {
              remember(key, { matches: all, total: result.total });
            }
            return all;
          });
        }
        offsetRef.current = offset + result.matches.length;
        setTotal(result.total);
        setHasMore(offset + result.matches.length < result.total);
      } catch (err) {
        if (id !== requestId.current) return;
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
    const startOver = appliedReset.current !== resetToken;
    appliedReset.current = resetToken;
    const updates = batchRefresh(
      () => load(true, dataKeyRef.current === key),
      load(true, false, startOver),
    );
    const unsub = window.api.onGamesUpdated(updates.enqueue);
    return () => {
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
    invalidateMatchPages();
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

import { useState, useEffect, useCallback, useRef } from "react";
import type { MatchFilters, MatchListItem, MultikillType } from "../lib/types";
import { lastAnswers, remember } from "./useIpc";

type FirstPage = { matches: MatchListItem[]; total: number };

const PAGE_SIZE = 20;

export function useMatches(filters: MatchFilters = {}, pageSize = PAGE_SIZE) {
  const {
    championId,
    patch,
    queue,
    account,
    sort,
    sortDir,
    multikills,
    favorites,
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
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [hasMore, setHasMore] = useState(false);

  // How many rows are already loaded. Held in a ref rather than read from
  // matches.length so that appending a page doesn't change `load`'s identity —
  // if it did, the effect below would re-run on every page and reset the list.
  const offsetRef = useRef(0);
  // Only the newest request may write state: a slow response for an old filter
  // must not replace, or be appended to, the list for the current one
  const requestId = useRef(0);
  // A first page is on its way: a next page asked for now would cancel it and keep the old list
  const resetting = useRef(false);

  const load = useCallback(
    // `quiet`: a new game reloads the list without the loading line
    async (reset = false, quiet = false) => {
      const id = ++requestId.current;
      const shown = offsetRef.current;
      // A filter change invalidates the offset even if its response never lands
      // A quiet reload keeps it: if that fails, the rows on screen are still the loaded ones
      if (reset && !quiet) offsetRef.current = 0;
      resetting.current = reset;
      // The first page seen for these filters draws at once and refreshes behind it
      const key = `matches|${JSON.stringify([championId, patch, queue, account, sort, sortDir, multikillsKey, favorites, resultFilter, turn, fromMs, untilMs, timePeriod, pageSize])}`;
      const known = reset && !quiet ? (lastAnswers.get(key) as FirstPage | undefined) : undefined;
      if (known) {
        setMatches(known.matches);
        setTotal(known.total);
        setHasMore(known.matches.length < known.total);
        offsetRef.current = known.matches.length;
      } else if (reset && !quiet) {
        // Rows of the previous filters must not stay under the new ones, loading or failed
        setMatches([]);
        setTotal(0);
        setHasMore(false);
      }
      // Stays on with a remembered page drawn: the list shows, and no next page is asked yet
      // With nothing on screen a quiet reload shows it too, not "no games"
      if (!quiet || shown === 0) setLoading(true);
      setError(null);
      const offset = reset ? 0 : offsetRef.current;
      // A reload or a return to the list asks again for every row that was already on screen
      const limit = reset
        ? Math.max(pageSize, quiet ? shown : (known?.matches.length ?? 0))
        : pageSize;
      try {
        const result = await window.api.getMatchHistory(limit, offset, {
          championId,
          patch,
          queue,
          account,
          sort,
          sortDir,
          favorites,
          result: resultFilter,
          turn,
          fromMs,
          untilMs,
          timePeriod,
          // Safe to narrow: the key was joined from these same values
          multikills: multikillsKey ? (multikillsKey.split(",") as MultikillType[]) : [],
        });
        if (id !== requestId.current) return;
        if (reset) {
          remember(key, result);
          setMatches(result.matches);
        } else {
          setMatches((prev) => {
            const all = [...prev, ...result.matches];
            remember(key, { matches: all, total: result.total });
            return all;
          });
        }
        offsetRef.current = offset + result.matches.length;
        setTotal(result.total);
        setHasMore(offset + result.matches.length < result.total);
      } catch (err) {
        if (id !== requestId.current) return;
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        if (id === requestId.current) {
          resetting.current = false;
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
      resultFilter,
      turn,
      fromMs,
      untilMs,
      timePeriod,
      pageSize,
    ],
  );

  // `load` changes only when a filter changes, so this both loads the first
  // page and resets to it whenever the filters move.
  useEffect(() => {
    load(true);

    const unsub = window.api.onGamesUpdated(() => load(true, true));
    return unsub;
  }, [load]);

  const loadMore = useCallback(() => {
    // Not after a failure: the list's observer would ask again at once, forever
    if (!loading && !error && !resetting.current && hasMore) load(false);
  }, [loading, error, hasMore, load]);

  // After a change to the data: the list on screen stays until the new one is in
  const reload = useCallback(() => load(true, true), [load]);

  return { matches, total, loading, error, hasMore, loadMore, reload };
}

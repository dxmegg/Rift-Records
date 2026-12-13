import { useState, useEffect, useCallback, useRef } from "react";

// Last answer to each query, so a page opened again draws at once and refreshes behind it.
// The key is the fetcher's source plus the deps: a value missing from deps would be shared.
export const lastAnswers = new Map<string, unknown>();
const MAX_ANSWERS = 100;

export function remember(key: string, data: unknown) {
  lastAnswers.delete(key);
  lastAnswers.set(key, data);
  if (lastAnswers.size > MAX_ANSWERS) lastAnswers.delete(lastAnswers.keys().next().value ?? "");
}

// `followGames` false: a heavy fetch that must not rerun on every new game
export function useIpc<T>(
  fetcher: () => Promise<T>,
  deps: any[] = [],
  followGames = true,
  scope?: string,
) {
  const key = `${fetcher}|${JSON.stringify(deps)}`;
  const [response, setResponse] = useState<{ data: T; key: string; scope?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<{ error: string; scope?: string } | null>(null);

  // Callers pass an inline arrow, which is a new function every render. Reading
  // it through a ref keeps refetch tied to the caller's deps instead — those
  // are the caller's statement of what actually changes the result.
  const fetcherRef = useRef(fetcher);
  const keyRef = useRef(key);
  useEffect(() => {
    fetcherRef.current = fetcher;
    keyRef.current = key;
  });

  // Only the newest request may write state. Two can be in flight at once
  // whenever a filter changes mid-fetch, and IPC gives no ordering guarantee —
  // without this the slower, older response lands last and leaves the view
  // showing data for a filter that is no longer selected.
  const requestId = useRef(0);

  // `quiet` keeps what is on screen while it reloads: a new game must not blank the view
  const load = useCallback(
    async (quiet: boolean) => {
      const id = ++requestId.current;
      const asked = keyRef.current;
      if (!quiet) setLoading(true);
      setFailure(null);
      try {
        const result = await fetcherRef.current();
        if (id !== requestId.current) return;
        remember(asked, result);
        setResponse({ data: result, key: asked, scope });
      } catch (err: any) {
        if (id !== requestId.current) return;
        setFailure({ error: err?.message || "Unknown error", scope });
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    // The dependency list belongs to the caller, so it cannot be a literal here
    // and cannot be statically checked. The ref above is what makes that safe:
    // nothing else from the enclosing scope is captured.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    deps,
  );

  const refetch = useCallback(() => load(false), [load]);

  // Every view fed by the database follows new games without a reload
  useEffect(() => {
    void load(false);
    return followGames ? window.api.onGamesUpdated(() => void load(true)) : undefined;
  }, [load, followGames]);

  // This query's own answer, else the remembered one. With no scope, the previous answer
  // stays up while a new filter loads, as before.
  const remembered = lastAnswers.has(key) ? { data: lastAnswers.get(key) as T, key, scope } : null;
  const fresh = response?.key === key ? response : null;
  const currentResponse =
    fresh ??
    remembered ??
    (scope === undefined ? response : response?.scope === scope ? response : null);
  const currentFailure = failure?.scope === scope ? failure : null;
  return {
    data: currentResponse ? currentResponse.data : null,
    // Nothing to wait for on screen once this query has an answer
    loading:
      !fresh &&
      !remembered &&
      (loading || (scope !== undefined && !currentResponse && !currentFailure)),
    error: currentFailure?.error ?? null,
    refetch,
  };
}

export function useScopedIpc<T>(
  fetcher: () => Promise<T>,
  filters: readonly (string | number | undefined)[],
  followGames = true,
) {
  // Cached values and failures only describe the selection that produced them.
  const scope = JSON.stringify(filters);
  return useIpc(fetcher, [scope], followGames, scope);
}

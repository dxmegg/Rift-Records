import { useState, useEffect, useLayoutEffect, useCallback, useRef } from "react";

// The most recent results are shared by navigation and mounted views.
export const lastAnswers = new Map<string, unknown>();
const MAX_ANSWERS = 100;
let prefetching: {
  key: string;
  pending: Promise<{ data: unknown } | null>;
  valid: boolean;
} | null = null;

export function getPrefetchedIpc<T>(key: string) {
  if (prefetching?.key === key && prefetching.valid)
    return prefetching.pending as Promise<{ data: T } | null>;
}

export function discardPrefetch(key: string) {
  if (prefetching?.key === key) prefetching.valid = false;
}

export function remember(key: string, data: unknown) {
  lastAnswers.delete(key);
  lastAnswers.set(key, data);
  if (lastAnswers.size > MAX_ANSWERS) lastAnswers.delete(lastAnswers.keys().next().value ?? "");
}

export function ipcKey(resource: string, deps: readonly unknown[]) {
  return JSON.stringify([resource, deps]);
}

export function prefetchIpc<T>(key: string, fetcher: () => Promise<T>) {
  // Hover is speculative. Keep at most one speculative IPC request in flight.
  if (lastAnswers.has(key) || prefetching) return;
  const pending = Promise.resolve()
    .then(fetcher)
    .then(
      (data) => {
        if (!prefetching?.valid) return null;
        remember(key, data);
        return { data };
      },
      // A speculative failure is a cache miss. The mounted view can try normally.
      () => null,
    )
    .finally(() => {
      prefetching = null;
    });
  prefetching = { key, pending, valid: true };
}

type IpcOptions = { resource?: string; keepPreviousData?: boolean };

// `followGames` false: a heavy fetch that must not rerun on every new game.
export function useIpc<T>(
  fetcher: () => Promise<T>,
  deps: readonly unknown[] = [],
  followGames = true,
  { resource, keepPreviousData = true }: IpcOptions = {},
) {
  const identity = resource ?? fetcher.toString();
  const key = ipcKey(identity, deps);
  const [response, setResponse] = useState<{ data: T; key: string; identity: string } | null>(null);
  const [request, setRequest] = useState<{
    key: string;
    fetching: boolean;
    error: string | null;
  }>();
  const fetcherRef = useRef({ key, fetcher });
  useLayoutEffect(() => {
    fetcherRef.current = { key, fetcher };
  });

  // Responses and failures from a departed selection must never update the live view.
  const requestId = useRef(0);
  const invalidate = useCallback(() => {
    requestId.current++;
  }, []);
  const load = useCallback(
    async (usePrefetch: boolean) => {
      const current = fetcherRef.current;
      if (current.key !== key) return;
      const id = ++requestId.current;
      setRequest({ key, fetching: true, error: null });
      try {
        const pending = usePrefetch ? getPrefetchedIpc<T>(key) : undefined;
        if (!usePrefetch) discardPrefetch(key);
        const prefetched = pending ? await pending : null;
        if (id !== requestId.current) return;
        const result = prefetched ? prefetched.data : await current.fetcher();
        if (id !== requestId.current) return;
        remember(key, result);
        setResponse({ data: result, key, identity });
        setRequest({ key, fetching: false, error: null });
      } catch (error) {
        if (id !== requestId.current) return;
        setRequest({
          key,
          fetching: false,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    },
    [identity, key],
  );

  const refetch = useCallback(() => load(false), [load]);

  useLayoutEffect(() => invalidate, [key, invalidate]);

  useEffect(() => {
    void load(true);
    const unsubscribe = followGames ? window.api.onGamesUpdated(refetch) : undefined;
    return () => {
      invalidate();
      unsubscribe?.();
    };
  }, [load, refetch, followGames, invalidate]);

  const matchingRequest = request?.key === key ? request : undefined;
  const isFetching = matchingRequest?.fetching ?? true;
  const cached =
    response?.key === key
      ? response
      : lastAnswers.has(key)
        ? { data: lastAnswers.get(key) as T }
        : null;
  const previous =
    keepPreviousData && response?.identity === identity && isFetching ? response : null;
  const isPlaceholderData = !cached && previous !== null;
  return {
    data: (cached ?? previous)?.data ?? null,
    loading: isFetching && !cached && !previous,
    isFetching,
    isPlaceholderData,
    error: matchingRequest?.error ?? null,
    refetch,
  };
}

export function useScopedIpc<T>(
  fetcher: () => Promise<T>,
  filters: readonly (string | number | undefined)[],
  followGames = true,
  options?: IpcOptions,
) {
  // Named resources opt in by default. Detail and action views without a resource
  // identity still require data for the exact selection.
  return useIpc(fetcher, filters, followGames, {
    keepPreviousData: options?.resource !== undefined,
    ...options,
  });
}

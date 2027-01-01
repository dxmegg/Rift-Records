import { useState, useEffect, useLayoutEffect, useCallback, useRef } from "react";

// Bulk updates can arrive while a view is still reading the previous batch.
export function batchRefresh(refresh: () => Promise<unknown>, initial: Promise<unknown>) {
  let running = true;
  let queued = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const schedule = () => {
    if (disposed || running || !queued || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      queued = false;
      running = true;
      void refresh().finally(settled);
    }, 150);
  };
  const settled = () => {
    running = false;
    schedule();
  };
  void initial.finally(settled);

  return {
    enqueue() {
      queued = true;
      schedule();
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}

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

export function invalidateIpcResource(resource: string) {
  const prefix = `[${JSON.stringify(resource)},`;
  for (const key of lastAnswers.keys()) {
    if (key.startsWith(prefix)) lastAnswers.delete(key);
  }
  if (prefetching?.key.startsWith(prefix)) prefetching.valid = false;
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

type IpcOptions = { resource?: string; keepPreviousData?: boolean; enabled?: boolean };

// `followGames` false: a heavy fetch that must not rerun on every new game.
export function useIpc<T>(
  fetcher: () => Promise<T>,
  deps: readonly unknown[] = [],
  followGames = true,
  { resource, keepPreviousData = true, enabled = true }: IpcOptions = {},
) {
  const identity = resource ?? fetcher.toString();
  const key = ipcKey(identity, deps);
  const [response, setResponse] = useState<{ data: T; key: string; identity: string } | null>(null);
  const [request, setRequest] = useState<{
    key: string;
    fetching: boolean;
    error: string | null;
  }>();
  const fetcherRef = useRef({ key, fetcher, enabled });
  useLayoutEffect(() => {
    fetcherRef.current = { key, fetcher, enabled };
  });

  // Responses and failures from a departed selection must never update the live view.
  const requestId = useRef(0);
  const invalidate = useCallback(() => {
    requestId.current++;
  }, []);
  const load = useCallback(
    async (usePrefetch: boolean) => {
      const current = fetcherRef.current;
      if (!current.enabled || current.key !== key) return;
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
        return result;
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

  const refetchData = useCallback(() => load(false), [load]);
  const refetch = useCallback(async () => {
    await refetchData();
  }, [refetchData]);

  useLayoutEffect(
    () => () => {
      fetcherRef.current.enabled = false;
      invalidate();
    },
    [key, enabled, invalidate],
  );

  useEffect(() => {
    if (!enabled) return;
    const initial = load(true);
    const updates = followGames ? batchRefresh(refetch, initial) : undefined;
    const unsubscribe = updates && window.api.onGamesUpdated(updates.enqueue);
    return () => {
      invalidate();
      updates?.dispose();
      unsubscribe?.();
    };
  }, [enabled, load, refetch, followGames, invalidate]);

  const matchingRequest = enabled && request?.key === key ? request : undefined;
  const isFetching = enabled && (matchingRequest?.fetching ?? true);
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
    data: enabled ? ((cached ?? previous)?.data ?? null) : null,
    loading: isFetching && !cached && !previous,
    isFetching,
    isPlaceholderData,
    error: matchingRequest?.error ?? null,
    refetch,
    refetchData,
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

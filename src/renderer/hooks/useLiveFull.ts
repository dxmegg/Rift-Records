import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveFull } from "../../shared/api";
import { makeDemoHistory, makeDemoSnapshot } from "../lib/liveDemo";
import {
  advanceLiveSession,
  initialLiveSession,
  LIVE_HISTORY_STEP_SEC,
  scoreboardPoint,
  type LiveHistoryPoint,
} from "../lib/liveSession";

const POLL_MS = 2_500;
const HISTORY_MAX = 720;

export function useLiveFull({ paused, demo }: { paused: boolean; demo: boolean }) {
  const [session, setSession] = useState(initialLiveSession);
  const [history, setHistory] = useState<LiveHistoryPoint[]>([]);
  const [peaks, setPeaks] = useState<Record<string, number>>({});
  const current = useRef(initialLiveSession);

  useEffect(() => {
    if (demo) return;
    let cancelled = false;
    let timer: number | undefined;

    const tick = async () => {
      let next: LiveFull;
      try {
        next = await window.api.getLiveFull();
      } catch {
        // IPC can fail during shutdown or reload. Preserve the last confirmed sample.
        next = {
          fetchedAt: Date.now(),
          state: "no-game",
          gameflowPhase: null,
          game: null,
          me: null,
          players: [],
          events: [],
          raw: null,
        };
      }
      if (cancelled) return;

      const before = current.current;
      const after = advanceLiveSession(before, next, paused);
      current.current = after;
      setSession(after);
      const fresh = before.generation !== after.generation;
      if (fresh) {
        setHistory([]);
        setPeaks({});
      }
      if (after.snapshot && before.snapshot !== after.snapshot) {
        const point = scoreboardPoint(after.snapshot);
        if (point)
          setHistory((prev) => {
            const last = prev.at(-1);
            if (last && point.t - last.t < LIVE_HISTORY_STEP_SEC) return prev;
            return [...prev, point].slice(-HISTORY_MAX);
          });
        const stats = after.snapshot.me?.stats;
        if (stats)
          setPeaks((prev) => {
            const values = { ...prev };
            for (const [key, value] of Object.entries(stats)) {
              if (typeof value === "number" && (values[key] === undefined || value > values[key])) {
                values[key] = value;
              }
            }
            return values;
          });
      }
      timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [demo, paused]);

  const demoSnapshot = useMemo(() => (demo ? makeDemoSnapshot() : null), [demo]);
  const demoHistory = useMemo(
    () => (demoSnapshot ? makeDemoHistory(demoSnapshot) : []),
    [demoSnapshot],
  );

  return demo
    ? {
        ...initialLiveSession,
        snapshot: demoSnapshot,
        status: "live" as const,
        history: demoHistory,
        peaks: {},
      }
    : { ...session, history, peaks };
}

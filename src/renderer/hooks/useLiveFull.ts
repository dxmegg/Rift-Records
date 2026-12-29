import { useEffect, useMemo, useRef, useState } from "react";
import type { LiveFull, LiveLog } from "../../shared/api";
import { useWindowVisible } from "./useWindowVisible";
import { DEMO_LOG, makeDemoHistory, makeDemoSnapshot } from "../lib/liveDemo";
import {
  advanceLiveSession,
  initialLiveSession,
  LIVE_HISTORY_STEP_SEC,
  maxValues,
  scoreboardPoint,
  withRecorded,
  type LiveHistoryPoint,
} from "../lib/liveSession";

const POLL_MS = 2_500;
const HISTORY_MAX = 720;

export function useLiveFull({ paused, demo }: { paused: boolean; demo: boolean }) {
  const visible = useWindowVisible();
  const [session, setSession] = useState(initialLiveSession);
  const [history, setHistory] = useState<LiveHistoryPoint[]>([]);
  const [peaks, setPeaks] = useState<Record<string, number>>({});
  const [log, setLog] = useState<LiveLog | null>(null);
  const current = useRef(initialLiveSession);
  const recordedFor = useRef<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (demo || !visible) return;
    let cancelled = false;
    let timer: number | undefined;

    const tick = async () => {
      let next: LiveFull;
      try {
        next = await window.api.getLiveFull();
      } catch {
        // IPC can fail during shutdown or reload. Preserve the last confirmed sample.
        next = {
          readFailed: true,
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
      setFailed(next.readFailed === true);

      const before = current.current;
      const after = advanceLiveSession(before, next, paused);
      current.current = after;
      setSession(after);
      const fresh = before.generation !== after.generation;
      if (fresh) {
        setHistory([]);
        setPeaks({});
        setLog(null);
        recordedFor.current = null;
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
        if (stats) setPeaks((prev) => maxValues(prev, stats));
      }
      // The log is read every time; the series and peaks once per game, as soon as the recorder has them
      const { gameId } = after;
      if (gameId !== null && after.snapshot) {
        const recorded = await window.api.getLiveHistory(recordedFor.current ?? undefined).catch(
          // A recording may finish while the request is in flight.
          () => null,
        );
        if (cancelled) return;
        // Paused means the whole screen stands still, the log included
        if (recorded?.gameId === gameId && !paused) setLog(recorded.log);
        if (
          recorded?.gameId === gameId &&
          recordedFor.current !== gameId &&
          recorded.series.length > 0
        ) {
          recordedFor.current = gameId;
          setHistory((prev) => withRecorded(prev, recorded.series).slice(-HISTORY_MAX));
          setPeaks((prev) => maxValues(prev, recorded.peaks));
        }
      }
      timer = window.setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [demo, paused, visible]);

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
        log: DEMO_LOG,
        failed: false,
      }
    : { ...session, history, peaks, log, failed };
}

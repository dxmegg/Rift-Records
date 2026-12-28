import { useEffect, useState } from "react";
import type { LiveSessionData } from "../../shared/api";
import { useLcuStatus } from "./useLcuStatus";
import { useWindowVisible } from "./useWindowVisible";

const POLL_MS = 2_000;

export function useLiveGame(enabled = true): { session: LiveSessionData | null } {
  const status = useLcuStatus();
  const visible = useWindowVisible();
  const [session, setSession] = useState<LiveSessionData | null>(null);

  useEffect(() => {
    if (!enabled || status === "disconnected" || status === "connecting") {
      setSession(null);
      return;
    }
    if (!visible) return;

    let cancelled = false;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const next = await window.api.getLiveSession();
        if (!cancelled) setSession(next);
      } catch {
        // The client can leave a phase while its endpoint is still in flight.
        if (!cancelled) setSession(null);
      } finally {
        if (!cancelled) timer = window.setTimeout(tick, POLL_MS);
      }
    };

    void tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [status, enabled, visible]);

  return { session };
}

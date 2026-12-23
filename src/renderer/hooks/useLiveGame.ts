import { useEffect, useState } from "react";
import type { LiveSessionData } from "../../shared/api";
import { useLcuStatus } from "./useLcuStatus";

const POLL_MS = 2_000;

export function useLiveGame(enabled = true): { session: LiveSessionData | null } {
  const status = useLcuStatus();
  const [session, setSession] = useState<LiveSessionData | null>(null);

  useEffect(() => {
    if (!enabled || status === "disconnected" || status === "connecting") {
      setSession(null);
      return;
    }

    let cancelled = false;
    const tick = async () => {
      try {
        const next = await window.api.getLiveSession();
        if (!cancelled) setSession(next);
      } catch {
        // The client can leave a phase while its endpoint is still in flight.
        if (!cancelled) setSession(null);
      }
    };

    void tick();
    const handle = window.setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
    };
  }, [status, enabled]);

  return { session };
}

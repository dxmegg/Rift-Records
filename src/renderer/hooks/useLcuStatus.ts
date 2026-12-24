import { useState, useEffect } from "react";
import type { LcuStatus } from "../lib/types";

// Last status seen in this window, so a page mounting later does not start as disconnected
let last: LcuStatus = "disconnected";

export function useLcuStatus() {
  const [status, setStatus] = useState<LcuStatus>(last);

  useEffect(() => {
    let changed = false;
    const apply = (next: LcuStatus) => {
      last = next;
      setStatus(next);
    };
    const unsub = window.api.onStatusChanged((next) => {
      changed = true;
      apply(next as LcuStatus);
    });
    // An answer older than a change must not undo it
    window.api.getLcuStatus().then((next) => {
      if (!changed) apply(next);
    });
    return unsub;
  }, []);

  return status;
}

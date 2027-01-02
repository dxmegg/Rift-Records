import { useSyncExternalStore } from "react";

const EVENT = "restore-scroll-changed";
export const RESTORE_SCROLL_KEY = "restore_scroll";
let enabled = true;

export const restoreScrollEnabled = () => enabled;
export function initRestoreScroll(value: string | null | undefined) {
  enabled = value !== "false";
}
export function setRestoreScroll(value: boolean) {
  enabled = value;
  window.dispatchEvent(new Event(EVENT));
  void window.api.setSetting(RESTORE_SCROLL_KEY, String(value));
}
export function useRestoreScroll() {
  return useSyncExternalStore((notify) => {
    window.addEventListener(EVENT, notify);
    return () => window.removeEventListener(EVENT, notify);
  }, restoreScrollEnabled);
}

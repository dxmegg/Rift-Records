import { useSyncExternalStore } from "react";
import {
  APPEARANCE_KEYS,
  applyAppearance,
  parseAppearance,
  toStored,
  type Appearance,
} from "../lib/appearance";

// The look switches, read once before the first render so the window does not flash the defaults
const EVENT = "appearance-changed";

let current: Appearance = parseAppearance([]);

export function initAppearance(stored: unknown[]) {
  current = parseAppearance(stored);
  applyAppearance(current);
  // Always: Chromium remembers the last zoom, which a restored setting would not undo
  window.api?.setZoom(current.scale / 100);
  // "System" follows Windows while the app is open
  window
    .matchMedia("(prefers-color-scheme: light)")
    .addEventListener("change", () => applyAppearance(current));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

const read = () => current;
const readArt = () => current.art;

export function useSplashArtEnabled() {
  return useSyncExternalStore(subscribe, readArt);
}

function setAppearance(change: Partial<Appearance>) {
  const before = toStored(current);
  current = { ...current, ...change };
  applyAppearance(current);
  if (change.scale) window.api.setZoom(change.scale / 100);
  // Only what changed: the brightness slider fires continuously
  toStored(current).forEach((value, i) => {
    if (value !== before[i]) void window.api.setSetting(APPEARANCE_KEYS[i], value);
  });
  window.dispatchEvent(new Event(EVENT));
}

export function useAppearance(): [Appearance, (change: Partial<Appearance>) => void] {
  return [useSyncExternalStore(subscribe, read), setAppearance];
}

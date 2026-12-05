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
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

const read = () => current;

function setAppearance(change: Partial<Appearance>) {
  current = { ...current, ...change };
  applyAppearance(current);
  const values = toStored(current);
  APPEARANCE_KEYS.forEach((key, i) => void window.api.setSetting(key, values[i]));
  window.dispatchEvent(new Event(EVENT));
}

export function useAppearance(): [Appearance, (change: Partial<Appearance>) => void] {
  return [useSyncExternalStore(subscribe, read), setAppearance];
}

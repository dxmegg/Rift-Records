import { useSyncExternalStore } from "react";

export type AppNotification = {
  id: number;
  title: string;
  icon?: "transfer" | "update" | "release";
  championId?: number;
  description?: string;
  // Where a click on it leads
  path?: string;
  at: number;
};

// The newest 50, newest first, kept over a restart
const MAX = 50;
const KEY = "notifications";

function load(): AppNotification[] {
  try {
    const saved: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.slice(0, MAX).filter((item) => item?.title) : [];
  } catch {
    // A damaged entry only costs old notes
    return [];
  }
}

let list: AppNotification[] = load();
let unread = 0;
let nextId = Math.max(0, ...list.map((item) => item.id)) + 1;
const listeners = new Set<() => void>();
const addedListeners = new Set<(item: AppNotification) => void>();

function changed() {
  globalThis.localStorage?.setItem(KEY, JSON.stringify(list));
  listeners.forEach((listener) => listener());
}

// toast: false for a source that shows its own corner note
export function notify(item: Omit<AppNotification, "id" | "at">, toast = true): void {
  const added = { ...item, id: nextId++, at: Date.now() };
  list = [added, ...list].slice(0, MAX);
  unread++;
  changed();
  if (toast) addedListeners.forEach((listener) => listener(added));
}

export function hasNotification(title: string): boolean {
  return list.some((item) => item.title === title);
}

export function removeNotification(id: number): void {
  list = list.filter((item) => item.id !== id);
  unread = Math.min(unread, list.length);
  changed();
}

export function clearNotifications(): void {
  list = [];
  unread = 0;
  changed();
}

export function markNotificationsRead(): void {
  if (unread === 0) return;
  unread = 0;
  changed();
}

export function onNotificationAdded(listener: (item: AppNotification) => void): () => void {
  addedListeners.add(listener);
  return () => {
    addedListeners.delete(listener);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let snapshot = { list, unread };
function getSnapshot() {
  if (snapshot.list !== list || snapshot.unread !== unread) snapshot = { list, unread };
  return snapshot;
}

export function useNotifications(): { list: AppNotification[]; unread: number } {
  return useSyncExternalStore(subscribe, getSnapshot);
}

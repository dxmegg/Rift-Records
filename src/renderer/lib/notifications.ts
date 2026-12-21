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

// Kept until the program closes, newest first
const MAX = 50;
let list: AppNotification[] = [];
let unread = 0;
let nextId = 1;
const listeners = new Set<() => void>();
const addedListeners = new Set<(item: AppNotification) => void>();

function changed() {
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

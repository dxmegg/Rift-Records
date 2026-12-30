import { useState, useEffect } from "react";
import type {
  ChampionData,
  AugmentData,
  ItemData,
  SummonerSpellData,
  RuneData,
} from "../lib/types";
import type { AccountListItem, RuneTreeLayout } from "../../shared/api";

type StaticCatalog<T> = {
  data?: T;
  pending?: Promise<T>;
};

let champCatalog: StaticCatalog<ChampionData> = {};
let championDataVersionPromise: Promise<string> | null = null;
let accountsWithDataPromise: Promise<AccountListItem[]> | null = null;
let spellCache: SummonerSpellData | null = null;
let runeCatalog: StaticCatalog<RuneData> = {};
let runeTreeCache: RuneTreeLayout | null = null;
const augCaches = new Map<string, AugmentData>();
const augPromises = new Map<string, Promise<AugmentData>>();
const itemCaches = new Map<string, ItemData>();
const itemPromises = new Map<string, Promise<ItemData>>();

function hasData<T extends object>(obj: T | null): obj is T {
  return obj !== null && Object.keys(obj).length > 0;
}

// After "Refresh static data" ends: the next view asks for the new names and icons
export function invalidateStaticCaches(): void {
  champCatalog = {};
  championDataVersionPromise = null;
  spellCache = null;
  runeCatalog = {};
  runeTreeCache = null;
  for (const cache of [augCaches, augPromises, itemCaches, itemPromises]) cache.clear();
}

export function getChampionDataVersion(): Promise<string> {
  championDataVersionPromise ??= window.api.getChampionDataVersion().catch((err) => {
    championDataVersionPromise = null;
    throw err;
  });
  return championDataVersionPromise;
}

export function getAccountsWithData(): Promise<AccountListItem[]> {
  if (accountsWithDataPromise) return accountsWithDataPromise;
  const pending = window.api.listAccountsWithData();
  accountsWithDataPromise = pending;
  void pending.catch(() => {
    if (accountsWithDataPromise === pending) accountsWithDataPromise = null;
  });
  return pending;
}

export function invalidateAccountsCache(): void {
  accountsWithDataPromise = null;
}

const EMPTY_CATALOG = {};
const fetchChampions = () => window.api.getChampionData();
const fetchRunes = () => window.api.getRuneData();

function useStaticCatalog<T extends object>(
  catalog: StaticCatalog<T>,
  fetchData: () => Promise<T>,
) {
  const [data, setData] = useState(catalog.data);
  useEffect(() => {
    if (catalog.data) {
      setData(catalog.data);
      return;
    }
    // Components mounted together share one IPC reply while the catalog is cold.
    // Refresh swaps the catalog object, so an older reply can't fill the new cache.
    catalog.pending ??= fetchData()
      .then((d) => {
        if (hasData(d)) catalog.data = d;
        return d;
      })
      .finally(() => {
        catalog.pending = undefined;
      });
    let active = true;
    catalog.pending
      .then((d) => {
        if (active && hasData(d)) setData(d);
      })
      .catch(() => {
        // Keep placeholders, or the last data. A later mount can retry the failed fetch.
      });
    return () => {
      active = false;
    };
  }, [catalog, fetchData]);

  return data ?? EMPTY_CATALOG;
}

export function useChampionData(): ChampionData {
  return useStaticCatalog(champCatalog, fetchChampions);
}

// Augment data is keyed by patch so a historical game reports the name, rarity
// and art it was played with — Riot reworks augments under the same id, so the
// live export is only correct for the current patch. Aggregate views that span
// patches pass nothing and get "latest", which is what they want anyway.
export function useAugmentData(patch?: string | null): AugmentData {
  const key = patch || "latest";
  const [data, setData] = useState<AugmentData>(() => augCaches.get(key) ?? EMPTY_CATALOG);

  useEffect(() => {
    const cached = augCaches.get(key);
    if (cached && Object.keys(cached).length > 0) {
      setData(cached);
      return;
    }
    setData(EMPTY_CATALOG);
    let promise = augPromises.get(key);
    if (!promise) {
      // Derived from key rather than patch so the effect depends on one value.
      // "latest" is exactly what the main process substitutes for no patch.
      promise = window.api.getAugmentData(key === "latest" ? undefined : key);
      augPromises.set(key, promise);
    }
    let active = true;
    promise
      .then((d) => {
        if (hasData(d)) {
          augCaches.set(key, d);
          if (active) setData(d);
        } else {
          augPromises.delete(key);
        }
      })
      .catch(() => {
        // A rejected promise left in the map would never be asked for again
        augPromises.delete(key);
      });
    return () => {
      active = false;
    };
  }, [key]);

  return data;
}

export function useSummonerSpellData() {
  const [data, setData] = useState<SummonerSpellData>(spellCache || {});

  useEffect(() => {
    // Another instance may have filled the cache between this render and its effect
    if (hasData(spellCache)) {
      setData(spellCache);
      return;
    }
    window.api
      .getSummonerSpellData()
      .then((d) => {
        if (Object.keys(d).length > 0) spellCache = d;
        setData(d);
      })
      .catch(() => {
        // Placeholders stay on screen; the empty cache makes the next mount retry
      });
  }, []);

  return data;
}

// Item data is keyed by patch so icons come from the same patch as the game.
// A patch still being fetched yields an empty record, which renders as the same
// placeholder as an item CommunityDragon has no entry for.
export function useItemData(patch?: string | null): ItemData {
  const key = patch || "latest";
  const [items, setItems] = useState<ItemData>(() => itemCaches.get(key) ?? EMPTY_CATALOG);

  useEffect(() => {
    const cached = itemCaches.get(key);
    if (cached && Object.keys(cached).length > 0) {
      setItems(cached);
      return;
    }
    setItems(EMPTY_CATALOG);
    let promise = itemPromises.get(key);
    if (!promise) {
      // Derived from key rather than patch so the effect depends on one value.
      // "latest" is exactly what the main process substitutes for no patch.
      promise = window.api.getItemData(key === "latest" ? undefined : key);
      itemPromises.set(key, promise);
    }
    let active = true;
    promise
      .then((d) => {
        if (hasData(d)) {
          itemCaches.set(key, d);
          if (active) setItems(d);
        } else {
          itemPromises.delete(key);
        }
      })
      .catch(() => {
        // A rejected promise left in the map would never be asked for again
        itemPromises.delete(key);
      });
    return () => {
      active = false;
    };
  }, [key]);

  return items;
}

export function useRuneData(): RuneData {
  return useStaticCatalog(runeCatalog, fetchRunes);
}

// Full per-tree slot layout (all rune options per row), used by the rune
// tooltip to grey out everything the player didn't pick.
export function useRuneTreeData(): RuneTreeLayout {
  const [data, setData] = useState<RuneTreeLayout>(runeTreeCache || {});

  useEffect(() => {
    // Another instance may have filled the cache between this render and its effect
    if (hasData(runeTreeCache)) {
      setData(runeTreeCache);
      return;
    }
    window.api
      .getRuneTrees()
      .then((d) => {
        if (Object.keys(d).length > 0) runeTreeCache = d;
        setData(d);
      })
      .catch(() => {
        // Data Dragon is unreachable; leave the cache empty and let the next
        // mount try again rather than looping on a rejected promise.
        setData({});
      });
  }, []);

  return data;
}

export function getChampionName(data: ChampionData, id: number): string {
  return data[id]?.name || `Champion ${id}`;
}

// Reverse lookup: given a display name (case-insensitive), return the numeric
// champion id. Built once per champion-data object; used by LiveGameTile
// where the Live Client Data API returns names, not ids.
export function findChampionIdByName(data: ChampionData, name: string): number | null {
  if (!name) return null;
  const target = name.toLowerCase().trim();
  for (const [id, entry] of Object.entries(data)) {
    if (entry.name?.toLowerCase() === target) return Number(id);
  }
  return null;
}

export function getAugmentName(data: AugmentData, id: number): string {
  return data[id]?.name?.trim() || `Augment ${id}`;
}

export function getItemName(data: ItemData, id: number): string {
  return data[id]?.name || `Item ${id}`;
}

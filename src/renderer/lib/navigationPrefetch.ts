import { ipcKey, prefetchIpc } from "../hooks/useIpc";
import { matchPageKey } from "../hooks/useMatches";
import { QUEUE_SCOPE_ARAM, QUEUE_SCOPE_MAYHEM } from "../../shared/queues";
import { TRENDS_RANGE_DAYS } from "../../shared/trendsRange";
import type { HomeTimePeriod, MatchFilters, TrendsRange } from "../../shared/api";
import { matchRange } from "./matchSessions";
import { readViewState } from "./viewState";

export const MATCH_HISTORY_PAGE_SIZE = 25;

export function prefetchNavigation(path: string, account: string, modeQueue?: number) {
  const activeAccount = account || "all";
  const localQueue = (key: string) =>
    modeQueue ?? readViewState<number | undefined>(key, undefined);
  const api = window.api;
  const patch = readViewState<string | undefined>("tiers.patch", undefined);
  const tierQueue = modeQueue ?? (path.endsWith("/runes") ? QUEUE_SCOPE_ARAM : QUEUE_SCOPE_MAYHEM);

  switch (path) {
    case "/home": {
      const period = readViewState<HomeTimePeriod>("home.timePeriod", "30d");
      const queue = localQueue("home.queue");
      return prefetchIpc(ipcKey("home", [activeAccount, queue, period]), () =>
        api.getHomeDashboard(activeAccount, period, queue),
      );
    }
    case "/champions": {
      const championPatch = readViewState<string | undefined>("champions.patch", undefined);
      const queue = localQueue("champions.queue");
      const period = readViewState<HomeTimePeriod>("champions.timePeriod", "full");
      return prefetchIpc(ipcKey("champions", [championPatch, queue, activeAccount, period]), () =>
        api.getChampionStats(championPatch, queue, activeAccount, period),
      );
    }
    case "/trends": {
      const tab = readViewState<string>("trends.tab", "");
      if (tab === "patches" || tab === "accounts") return;
      const saved = readViewState<TrendsRange>("trends.timeRange", "90d");
      const range = Object.hasOwn(TRENDS_RANGE_DAYS, saved) ? saved : "90d";
      return prefetchIpc(ipcKey("trends", [modeQueue, activeAccount, range]), () =>
        api.getTrends(modeQueue, activeAccount, range, undefined),
      );
    }
    case "/records": {
      const params = new URLSearchParams(readViewState("records.params", ""));
      const raw = params.get("queue");
      const queue =
        modeQueue ?? (raw !== null && Number.isFinite(Number(raw)) ? Number(raw) : undefined);
      const scopeAccount = params.get("account") || "all";
      return prefetchIpc(ipcKey("records", [queue, scopeAccount]), () =>
        api.getRecords(queue, scopeAccount),
      );
    }
    case "/tier-list/champions":
      return prefetchIpc(ipcKey(path, [tierQueue, patch]), () => api.getTierList(tierQueue, patch));
    case "/tier-list/items":
      return prefetchIpc(ipcKey(path, [tierQueue, patch]), () =>
        api.getItemTierList(tierQueue, patch),
      );
    case "/tier-list/augments":
      return prefetchIpc(ipcKey(path, [tierQueue, patch]), () =>
        api.getAugmentTierList(tierQueue, patch),
      );
    case "/tier-list/runes":
      return prefetchIpc(ipcKey(path, [tierQueue, patch]), () =>
        api.getRuneTierList(tierQueue, patch),
      );
    case "/match-history": {
      const day = readViewState<number | undefined>("historyTab.day", undefined);
      const filters: MatchFilters = {
        championId: readViewState("historyTab.champion", undefined),
        patch: readViewState("historyTab.patch", undefined),
        queue: localQueue("historyTab.queue"),
        account: activeAccount,
        sort: readViewState("historyTab.sort", undefined),
        sortDir: readViewState("historyTab.sortDir", "desc"),
        favorites: readViewState("historyTab.favorites", false),
        tag: readViewState("historyTab.tag", undefined),
        result: readViewState("historyTab.result", undefined),
        turn: readViewState("historyTab.turn", undefined),
        ...(day == null ? undefined : matchRange(day)),
      };
      return prefetchIpc(matchPageKey(filters, MATCH_HISTORY_PAGE_SIZE), () =>
        api.getMatchHistory(MATCH_HISTORY_PAGE_SIZE, 0, filters),
      );
    }
  }
}

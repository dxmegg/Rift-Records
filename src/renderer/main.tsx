import "@fontsource-variable/geist";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import * as React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { initAppearance } from "./hooks/useAppearance";
import { invalidateAccountsCache } from "./hooks/useChampions";
import { invalidateMatchPages } from "./hooks/useMatches";
import { initShowAllMode } from "./hooks/useShowAllMode";
import {
  ACTIVE_ACCOUNT_KEY,
  ALL_ACCOUNTS_SENTINEL,
  applyAccount,
  broadcastActiveAccount,
  getLastAccount,
} from "./lib/accountsEvent";
import { APPEARANCE_KEYS } from "./lib/appearance";
import { ACTIVE_MODE_KEY, applyMode, MODES, parseMode } from "./lib/dataMode";
import { prefetchNavigation } from "./lib/navigationPrefetch";
import { initViewState } from "./lib/viewState";
import { fadeInImages } from "./lib/motion";
import { dbg } from "../shared/debug";
import { addQueueLabels } from "../shared/queues";
import { fillPlaceholders } from "../shared/log-format";
import "./global.css";
import "./theme-experiment.css";

// So the log names what React complained about, not "%s", and which components rendered it
// (React has the component list in development only)
const printError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const owners = React.captureOwnerStack?.();
  printError(...fillPlaceholders(args), ...(owners ? [owners] : []));
};

// Decode the preloaded face while startup settings are read.
void document.fonts.load('14px "Geist Variable"').catch(() => {
  // The stylesheet's fallback fonts still cover the interface.
});

const root = createRoot(document.getElementById("root")!);
fadeInImages();
const syncWindowVisibility = () => {
  document.documentElement.toggleAttribute("data-window-hidden", document.hidden);
};
document.addEventListener("visibilitychange", syncWindowVisibility);
syncWindowVisibility();

// Not awaited: a slow download must not hold up the window
window.api
  ?.getQueueNames?.()
  .then(addQueueLabels)
  .catch(() => {});

// Before any page listens, so the reload that follows asks for the accounts again
window.api?.onGamesUpdated?.(invalidateAccountsCache);
window.api?.onGamesUpdated?.(invalidateMatchPages);

// A merge, import or restore can change the selected account behind the window's back
window.api?.onGamesUpdated?.(async () => {
  const before = getLastAccount();
  const saved = await window.api.getSetting(ACTIVE_ACCOUNT_KEY).catch(() => before);
  // Another account picked while waiting wins
  const account = saved ?? ALL_ACCOUNTS_SENTINEL;
  if (getLastAccount() === before && account !== before) broadcastActiveAccount(account);
});

// Pages read their remembered filters as they mount, so whether to remember at
// all has to be settled before the first render.
Promise.resolve(window.api?.getDebugEnabled?.())
  .catch(() => undefined)
  .then((debugEnabled) => {
    if (debugEnabled !== undefined) dbg.setEnabled(debugEnabled);
    return Promise.all([
      window.api?.getSetting?.("remember_filters"),
      window.api?.getSetting?.("show_all_mode"),
      window.api?.getSetting?.(ACTIVE_MODE_KEY),
      window.api?.getSetting?.(ACTIVE_ACCOUNT_KEY),
      ...APPEARANCE_KEYS.map((key) => window.api?.getSetting?.(key)),
    ]);
  })
  .catch(() => null)
  .then((settings) => {
    const [remember, showAll, mode, account, ...appearance] = settings ?? [];
    initViewState(remember !== "false");
    initShowAllMode(showAll);
    initAppearance(appearance);
    const activeMode = parseMode(mode);
    const activeAccount = account ?? ALL_ACCOUNTS_SENTINEL;
    applyMode(activeMode);
    applyAccount(activeAccount);
    if (window.location.hash.split("?")[0] === "#/match-history") {
      prefetchNavigation("/match-history", activeAccount, MODES[activeMode].queue);
    }
    root.render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
    );
  });

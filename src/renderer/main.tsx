import "@fontsource/chakra-petch/500.css";
import "@fontsource/chakra-petch/600.css";
import "@fontsource/chakra-petch/700.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import * as React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { initAppearance } from "./hooks/useAppearance";
import { initShowAllMode } from "./hooks/useShowAllMode";
import { APPEARANCE_KEYS } from "./lib/appearance";
import { initViewState } from "./lib/viewState";
import { dbg } from "../shared/debug";
import { addQueueLabels } from "../shared/queues";
import { fillPlaceholders } from "../shared/log-format";
import "./global.css";

// Pointer position for the card light in global.css
document.addEventListener("pointermove", (event) => {
  const card = (event.target as Element).closest<HTMLElement>(".glass-card, .app-tile");
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${event.clientX - box.left}px`);
  card.style.setProperty("--my", `${event.clientY - box.top}px`);
});

// So the log names what React complained about, not "%s", and which components rendered it
// (React has the component list in development only)
const printError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const owners = React.captureOwnerStack?.();
  printError(...fillPlaceholders(args), ...(owners ? [owners] : []));
};

const root = createRoot(document.getElementById("root")!);

// Not awaited: a slow download must not hold up the window
window.api
  ?.getQueueNames?.()
  .then(addQueueLabels)
  .catch(() => {});

// Pages read their remembered filters as they mount, so whether to remember at
// all has to be settled before the first render.
Promise.resolve(window.api?.getDebugEnabled?.())
  .catch(() => undefined)
  .then((debugEnabled) => {
    if (debugEnabled !== undefined) dbg.setEnabled(debugEnabled);
    return Promise.all([
      window.api?.getSetting?.("remember_filters"),
      window.api?.getSetting?.("show_all_mode"),
      ...APPEARANCE_KEYS.map((key) => window.api?.getSetting?.(key)),
    ]);
  })
  .catch(() => null)
  .then((settings) => {
    const [remember, showAll, ...appearance] = settings ?? [];
    initViewState(remember !== "false");
    initShowAllMode(showAll);
    initAppearance(appearance);
    root.render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>,
    );
  });

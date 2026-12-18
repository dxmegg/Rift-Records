import { useCallback, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { AccountMenu } from "./AccountMenu";
import { UpdateButton } from "./UpdateButton";
import { NotificationCenter } from "./NotificationCenter";
import { useActiveMode } from "../hooks/useActiveMode";
import { useBackfill } from "../hooks/useBackfill";
import { useAppBusy } from "../hooks/useAppBusy";
import { useLcuStatus } from "../hooks/useLcuStatus";
import type { LcuStatus } from "../lib/types";
import { ChevronLeftIcon, RefreshIcon, SettingsIcon, SparklesIcon } from "./icons";
import { WindowControls } from "./WindowControls";

const STATUS_DOT: Record<LcuStatus, string> = {
  connected: "bg-lol-win",
  ingame: "bg-sky-400",
  connecting: "bg-amber-500",
  disconnected: "bg-lol-loss",
};

const STATUS_LABEL: Record<LcuStatus, string> = {
  connected: "Connected",
  ingame: "In game",
  connecting: "Connecting...",
  disconnected: "Disconnected",
};

// First path segment to a readable page name; unknown routes fall back to the segment itself.
const PAGE_TITLES: Record<string, string> = {
  home: "Home",
  profile: "Your profile",
  champions: "Champions",
  items: "Items",
  augments: "Augments",
  runes: "Runes",
  friends: "Friends & Foes",
  trends: "Trends",
  records: "Records",
  achievements: "Achievements",
  challenges: "Challenges",
  misc: "Other Players’ Picks",
  data: "Storage",
  settings: "Settings",
  "whats-new": "What's new",
  wip: "Dev tab",
  debug: "Your Profile Redesign",
  "season-recap": "Season recap",
  history: "History",
  match: "Match",
  test: "Live game",
  "last-game": "Last game",
  "match-history": "Match history",
  masteries: "Masteries",
  tools: "Tools",
};

export function TopBar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // The router keeps its position in history.state.idx; 0 means this is the window's first page
  const canGoBack = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
  const segment = pathname.split("/")[1] ?? "";
  // The Database Manager lives under /wip but belongs to Settings
  const inDatabaseManager =
    pathname === "/wip/database-manager" || pathname.startsWith("/wip/database-manager/");
  const title = inDatabaseManager ? "Settings" : (PAGE_TITLES[segment] ?? segment);
  const status = useLcuStatus();
  const { running: backfilling } = useBackfill();
  const [mode] = useActiveMode();
  const [checking, setChecking] = useState(false);
  // The check button doubles as the app's spinner while anything is being worked on
  const working = useAppBusy() || checking || backfilling;
  const [checkError, setCheckError] = useState<string | null>(null);

  // Check: the client's 20 newest games, downloading the ones not stored yet
  const handleCheck = useCallback(async () => {
    setChecking(true);
    try {
      const result = await window.api.refreshGames();
      setCheckError("error" in result ? result.error : null);
    } finally {
      setChecking(false);
    }
  }, []);

  return (
    <header className="titlebar-drag relative z-30 flex h-12 w-full shrink-0 items-center gap-3 pl-4">
      <button
        type="button"
        onClick={() => navigate(-1)}
        disabled={!canGoBack}
        title="Back"
        aria-label="Back"
        className="titlebar-no-drag flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-lol-border/60 bg-lol-card/60 text-lol-text transition-colors hover:border-lol-crimson/40 hover:text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson disabled:pointer-events-none disabled:opacity-40"
      >
        <ChevronLeftIcon className="h-4 w-4" />
      </button>
      <div className="titlebar-no-drag flex items-center gap-1.5 rounded-full border border-lol-border/60 bg-lol-card/60 p-1 pr-1.5">
        <div className="flex items-center gap-2 px-2.5 text-caption text-lol-text">
          <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} />
          {STATUS_LABEL[status]}
        </div>
        {backfilling && (
          <button
            type="button"
            onClick={() => window.api.cancelBackfill()}
            className="rounded-tile bg-button px-3 py-1 text-caption font-semibold text-on-button hover:bg-lol-text-bright"
          >
            Cancel
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 rounded-full border border-lol-crimson/40 bg-lol-crimson/10 px-3 py-1 text-label font-bold uppercase tracking-wider text-lol-text-bright">
        <span className="h-1.5 w-1.5 rounded-full bg-lol-crimson" />
        {mode === "mayhem" ? "ARAM Mayhem" : "All matches"}
      </div>

      {title && (
        <div className="hidden items-center gap-2 text-body font-semibold text-lol-text-bright md:flex">
          <span className="text-fg-subtle">/</span>
          <span className="font-display tracking-wide">{title}</span>
        </div>
      )}

      <div className="titlebar-no-drag ml-auto flex items-center gap-2 pr-2">
        <AccountMenu />
        <NotificationCenter />
        <UpdateButton />
        <NavLink
          to="/whats-new"
          title="What's new"
          aria-label="What's new"
          className={({ isActive }) =>
            `group flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
              isActive
                ? "border-lol-crimson/60 bg-lol-crimson/20 text-lol-text-bright"
                : "border-lol-border/60 bg-lol-card/60 text-lol-text hover:border-lol-crimson/40 hover:text-lol-text-bright"
            }`
          }
        >
          <SparklesIcon className="h-4 w-4" />
        </NavLink>
        <NavLink
          to="/settings"
          title="Settings"
          aria-label="Settings"
          className={({ isActive }) =>
            `group flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
              isActive || inDatabaseManager
                ? "border-lol-crimson/60 bg-lol-crimson/20 text-lol-text-bright"
                : "border-lol-border/60 bg-lol-card/60 text-lol-text hover:border-lol-crimson/40 hover:text-lol-text-bright"
            }`
          }
        >
          <SettingsIcon className="h-4 w-4" />
        </NavLink>
        <button
          type="button"
          onClick={handleCheck}
          disabled={checking || backfilling}
          title={
            checkError
              ? `Check failed: ${checkError}`
              : checking
                ? "Checking the League client…"
                : working
                  ? "Working in the background… Click to check for new games"
                  : "Check: download the newest games missing from the League client"
          }
          aria-label="Check for new games"
          className={`titlebar-no-drag group mr-1 flex h-8 w-8 items-center justify-center rounded-full border bg-lol-card/60 transition-colors hover:border-lol-crimson/40 hover:text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson disabled:opacity-50 ${
            checkError
              ? "border-lol-loss/60 text-lol-loss-text"
              : "border-lol-border/60 text-lol-text"
          }`}
        >
          <RefreshIcon className={`h-4 w-4 ${working ? "animate-spin" : ""}`} />
        </button>
        <WindowControls />
      </div>
    </header>
  );
}

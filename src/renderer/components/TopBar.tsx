import { ChevronDown, Ellipsis, FlaskConical } from "lucide-react";
import { ModeTiles } from "./Rail";
import { WIP_PATHS, isPathActive } from "./Sidebar";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";
import { useChampionData } from "../hooks/useChampions";
import { useCallback, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { AccountMenu } from "./AccountMenu";
import { UpdateButton } from "./UpdateButton";
import { NotificationCenter } from "./NotificationCenter";
import { RunningJobs } from "./jobs/RunningJobs";
import { useActiveMode } from "../hooks/useActiveMode";
import { MODES } from "../lib/dataMode";
import { useBackfill } from "../hooks/useBackfill";
import { useAppBusy } from "../hooks/useAppBusy";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { useDevMode } from "../hooks/useDevMode";
import type { LcuStatus } from "../lib/types";
import { ChevronLeftIcon, PanelLeftIcon, RefreshIcon, SettingsIcon, SparklesIcon } from "./icons";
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
  ranking: "Ranking",
  "online-records": "Records",
  "tier-list": "Tier List",
  records: "Personal Best",
  achievements: "Achievements",
  challenges: "Challenges",
  misc: "Others’ picks",
  data: "Storage",
  help: "Help",
  settings: "Settings",
  "whats-new": "What's new",
  wip: "Dev tab",
  debug: "Your Profile Redesign",
  "season-recap": "Season recap",
  history: "History",
  match: "Match details",
  test: "Live Game",
  "last-game": "Last Game",
  "match-history": "Match History",
  masteries: "Masteries",
  tools: "Tools",
};

// Square 33px controls: quiet at rest, accent bar under the open page
const ICON_BUTTON =
  "titlebar-no-drag group flex h-[33px] w-[33px] shrink-0 items-center justify-center rounded-item border text-lol-text outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender";
const iconButtonClass = (active: boolean, error = false) =>
  `${ICON_BUTTON} ${
    error
      ? "border-lol-loss/60 bg-lol-card text-lol-loss-text"
      : active
        ? "relative border-line bg-card-active text-lol-text-bright after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:bg-brand"
        : "border-transparent bg-transparent hover:bg-card-active hover:text-lol-text-bright"
  }`;
const MENU_ITEM =
  "flex items-center gap-2 rounded-item px-2.5 py-2 text-caption font-semibold text-lol-text-bright outline-none hover:bg-card-active focus-visible:ring-2 focus-visible:ring-lavender";
const PILL =
  "titlebar-no-drag flex h-[33px] items-center gap-2 whitespace-nowrap rounded-item border px-3 text-caption font-semibold text-lol-text-bright transition-colors duration-200";
// The status pill takes a soft tint of its dot
const STATUS_TINT: Record<LcuStatus, string> = {
  connected: "border-lol-win/30 bg-lol-win/10",
  ingame: "border-sky-400/30 bg-sky-400/10",
  connecting: "border-amber-500/30 bg-amber-500/10",
  disconnected: "border-lol-loss/30 bg-lol-loss/10",
};

export function TopBar({
  collapsed,
  onToggleSidebar,
}: {
  collapsed: boolean;
  onToggleSidebar: () => void;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // The router keeps its position in history.state.idx; 0 means this is the window's first page
  const canGoBack = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
  const segment = pathname.split("/")[1] ?? "";
  const [devMode] = useDevMode();
  const onDev = WIP_PATHS.some((to) => isPathActive(pathname, to));
  const champions = useChampionData();
  const champion =
    segment === "champions" ? champions[Number(pathname.split("/")[2])]?.name : undefined;
  const title = PAGE_TITLES[segment] ?? segment;
  const status = useLcuStatus();
  const { running: backfilling } = useBackfill();
  const [mode] = useActiveMode();
  const [scopeOpen, setScopeOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  // The check button doubles as the app's spinner while anything is being worked on
  const working = useAppBusy() || checking || backfilling;
  const [moreOpen, setMoreOpen] = useState(false);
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
    <header className="titlebar-drag relative z-30 flex h-[var(--rr-titlebar)] w-full shrink-0 items-center gap-2 border-b border-line bg-topbar pl-3">
      <button
        type="button"
        onClick={onToggleSidebar}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-pressed={collapsed}
        className={iconButtonClass(false)}
      >
        <PanelLeftIcon className="h-[19px] w-[19px]" />
      </button>
      <button
        type="button"
        onClick={() => navigate(-1)}
        disabled={!canGoBack}
        title="Back"
        aria-label="Back"
        className={`${iconButtonClass(false)} disabled:opacity-40 disabled:hover:bg-lol-card`}
      >
        <ChevronLeftIcon className="h-[19px] w-[19px]" />
      </button>
      <div className={`${PILL} ${STATUS_TINT[status]} ${backfilling ? "pr-1.5" : ""}`}>
        <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} />
        {STATUS_LABEL[status]}
        {backfilling && (
          <button
            type="button"
            onClick={() => window.api.cancelBackfill()}
            className="ml-1 rounded-item bg-button px-3 py-0.5 text-caption font-semibold text-on-button hover:opacity-90"
          >
            Cancel
          </button>
        )}
      </div>

      <Popover open={scopeOpen} onOpenChange={setScopeOpen}>
        <PopoverTrigger
          className={`${PILL} border-lavender/30 bg-lavender/10 outline-none hover:border-lavender/55 hover:bg-lavender/20 focus-visible:ring-2 focus-visible:ring-lavender`}
          aria-label="Match scope"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-lavender" />
          {MODES[mode].label}
          <ChevronDown
            aria-hidden
            className={`size-3.5 text-lol-text transition-transform duration-200 ${scopeOpen ? "rotate-180" : ""}`}
          />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[336px] rounded-panel border-line bg-lol-card p-4 text-lol-text-bright"
        >
          <h2 className="mb-4 text-title font-semibold">Match scope</h2>
          <ModeTiles onPick={() => setScopeOpen(false)} />
          <p className="mt-4 border-t border-line pt-3 text-caption text-lol-text">
            Applies across Rift Records.
          </p>
        </PopoverContent>
      </Popover>

      {title && (
        <div className="hidden min-w-0 items-center gap-2 text-caption font-bold uppercase tracking-wider text-lol-text-bright min-[1200px]:flex">
          <span aria-hidden className="ml-1 h-4 w-[3px] shrink-0 bg-brand" />
          <span className="truncate" title={champion ?? title}>
            {champion ?? title}
          </span>
        </div>
      )}

      <div className="titlebar-no-drag ml-auto flex items-center gap-2 pr-2">
        <AccountMenu />
        <RunningJobs />
        <NotificationCenter />
        <UpdateButton />
        <Popover open={moreOpen} onOpenChange={setMoreOpen}>
          <PopoverTrigger
            title="More"
            aria-label="More"
            className={iconButtonClass(pathname === "/whats-new" || onDev)}
          >
            <Ellipsis className="h-[19px] w-[19px]" />
          </PopoverTrigger>
          <PopoverContent align="end" className="flex w-44 flex-col gap-0.5 p-1">
            <NavLink to="/whats-new" onClick={() => setMoreOpen(false)} className={MENU_ITEM}>
              <SparklesIcon className="h-[17px] w-[17px]" />
              What's new
            </NavLink>
            {devMode && (
              <NavLink to="/wip" onClick={() => setMoreOpen(false)} className={MENU_ITEM}>
                <FlaskConical className="h-[17px] w-[17px]" />
                Dev tab
              </NavLink>
            )}
          </PopoverContent>
        </Popover>
        <NavLink
          to="/settings"
          title="Settings"
          aria-label="Settings"
          className={({ isActive }) => iconButtonClass(isActive)}
        >
          <SettingsIcon className="h-[19px] w-[19px]" />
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
          className={`${iconButtonClass(false, Boolean(checkError))} mr-1`}
        >
          <RefreshIcon className={`h-[19px] w-[19px] ${working ? "animate-spin" : ""}`} />
        </button>
        <WindowControls />
      </div>
    </header>
  );
}

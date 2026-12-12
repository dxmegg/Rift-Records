import { useState, type SVGProps } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useDevMode } from "../hooks/useDevMode";
import { useIpc } from "../hooks/useIpc";
import { useLcuStatus } from "../hooks/useLcuStatus";
import {
  CoinsIcon,
  GlobeIcon,
  HomeIcon,
  HourglassIcon,
  LayersIcon,
  MedalIcon,
  PanelLeftIcon,
  ShieldIcon,
  SparklesIcon,
  TimerIcon,
  TrendingUpIcon,
  TrophyIcon,
  StarIcon,
  UserIcon,
  UsersIcon,
  ZapIcon,
} from "./icons";

type NavIcon = (props: SVGProps<SVGSVGElement>) => React.JSX.Element;

const NAV_ICONS: Record<string, NavIcon> = {
  "/test": ZapIcon,
  "/last-game": TimerIcon,
  "/home": HomeIcon,
  "/profile": UserIcon,
  "/match-history": MedalIcon,
  "/champions": ShieldIcon,
  "/items": CoinsIcon,
  "/augments": SparklesIcon,
  "/friends": UsersIcon,
  "/trends": TrendingUpIcon,
  "/records": TrophyIcon,
  "/achievements": StarIcon,
  "/misc": LayersIcon,
  "/data": GlobeIcon,
};

const TABS = [
  { to: "/test", label: "LIVE GAME" },
  { to: "/last-game", label: "LAST GAME" },
  { to: "/home", label: "HOME" },
  { to: "/profile", label: "YOUR PROFILE" },
  { to: "/match-history", label: "MATCH HISTORY" },
  { to: "/champions", label: "CHAMPIONS" },
  { to: "/items", label: "ITEMS" },
  { to: "/augments", label: "AUGMENTS" },
  { to: "/friends", label: "FRIENDS & FOES" },
  { to: "/trends", label: "TRENDS" },
  { to: "/records", label: "RECORDS" },
  { to: "/achievements", label: "ACHIEVEMENTS" },
  { to: "/misc", label: "OTHERS’ PICKS" },
  { to: "/data", label: "STORAGE" },
];

// Each tab appears in exactly one group, or in the tools zone at the bottom
const NAV_GROUPS = [
  { title: "Play", paths: ["/test", "/last-game", "/home", "/profile", "/match-history"] },
  { title: "Analytics", paths: ["/champions", "/items", "/augments", "/trends", "/records"] },
  { title: "Social & progress", paths: ["/friends", "/achievements", "/misc"] },
];
const TOOL_PATHS = ["/data"];
const LIVE_PATH = "/test";

// The pages reached through the Dev tab keep its link lit
const WIP_PATHS = ["/wip", "/debug", "/challenges", "/runes", "/season-recap"];
// Still under /wip, but reached from Settings, which lights the top bar's gear instead
const SETTINGS_PATH_UNDER_WIP = "/wip/database-manager";
const COLLAPSED_KEY = "sidebar_collapsed";

export function Sidebar() {
  const { pathname } = useLocation();
  const [devMode] = useDevMode();
  const { data: version } = useIpc(() => window.api.getVersion(), []);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === "true");
  const toggleCollapsed = () => {
    localStorage.setItem(COLLAPSED_KEY, String(!collapsed));
    setCollapsed(!collapsed);
  };

  const inGame = useLcuStatus() === "ingame";

  const isLinkActive = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

  const renderLink = ({ to, label }: { to: string; label: string }) => {
    const Icon = NAV_ICONS[to];
    const showLiveDot = to === LIVE_PATH && inGame;
    const name = showLiveDot ? `${label} (in game)` : label;
    return (
      <NavLink
        key={to}
        to={to}
        title={collapsed ? name : undefined}
        aria-label={collapsed || showLiveDot ? name : undefined}
        className={`group relative flex items-center gap-2.5 rounded-card py-2 ${collapsed ? "justify-center px-0" : "px-2.5"} text-body font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
          isLinkActive(to)
            ? "bg-card-active text-lol-crimson-bright ring-1 ring-inset ring-line-hover"
            : "text-lol-text hover:bg-white/[0.05] hover:text-lol-text-bright"
        }`}
      >
        {Icon && (
          <Icon
            className={`h-[15px] w-[15px] shrink-0 transition-colors ${
              isLinkActive(to) ? "text-lol-crimson" : "opacity-70 group-hover:opacity-100"
            }`}
          />
        )}
        {!collapsed && <span className="truncate">{label}</span>}
        {showLiveDot && (
          // The one pulsing element besides the prestige shine (DESIGN.md, Motion)
          <span
            aria-hidden
            className={`h-1.5 w-1.5 shrink-0 rounded-full bg-lol-crimson motion-safe:animate-pulse ${
              collapsed ? "absolute right-2.5 top-1.5" : "ml-auto"
            }`}
          />
        )}
      </NavLink>
    );
  };

  return (
    <aside
      className={`relative flex h-full shrink-0 flex-col gap-4 overflow-y-auto overflow-x-hidden border-r border-lol-border/40 bg-sidebar transition-[width] duration-200 ${
        collapsed ? "w-[60px] px-2 py-4" : "w-[196px] px-3 py-4"
      }`}
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-lol-crimson/[0.08] to-transparent" />
      <div className="relative z-10 flex h-full flex-col gap-4">
        <div className={`flex items-start gap-1 ${collapsed ? "justify-center" : "pl-2.5"}`}>
          {!collapsed && (
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-display text-section font-bold leading-tight text-lol-text-bright">
                Rift Records
              </span>
              {version && (
                <span className="text-caption font-semibold text-fg-subtle">v{version}</span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-tile text-lol-text transition-colors hover:bg-white/[0.06] hover:text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson"
          >
            <PanelLeftIcon className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex flex-col gap-4">
          {NAV_GROUPS.map(({ title, paths }) => (
            <div key={title} className="flex flex-col gap-1">
              {collapsed ? (
                <div className="mx-2 mb-1 border-t border-lol-border/40" aria-hidden />
              ) : (
                <h2 className="truncate px-2.5 text-label font-semibold uppercase tracking-[0.12em] text-fg-subtle">
                  {title}
                </h2>
              )}
              {TABS.filter((tab) => paths.includes(tab.to)).map(renderLink)}
            </div>
          ))}
        </nav>

        <nav aria-label="Tools" className="mt-auto flex flex-col gap-1">
          <div className="mx-2 mb-1 border-t border-lol-border/40" aria-hidden />
          {TABS.filter((tab) => TOOL_PATHS.includes(tab.to)).map(renderLink)}
          {devMode && (
            <NavLink
              to="/wip"
              title={collapsed ? "DEV TAB" : undefined}
              aria-label={collapsed ? "DEV TAB" : undefined}
              className={`flex shrink-0 items-center gap-2.5 rounded-card border border-dashed py-2 ${collapsed ? "justify-center px-0" : "px-2.5"} text-body font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
                WIP_PATHS.some(isLinkActive) && !isLinkActive(SETTINGS_PATH_UNDER_WIP)
                  ? "border-lol-crimson/60 bg-lol-crimson/15 text-lol-text-bright"
                  : "border-lol-border/60 text-lol-text hover:border-lol-crimson/40 hover:text-lol-text-bright"
              }`}
            >
              <HourglassIcon className="h-[15px] w-[15px] shrink-0" />
              {!collapsed && <span>DEV TAB</span>}
            </NavLink>
          )}
        </nav>
      </div>
    </aside>
  );
}

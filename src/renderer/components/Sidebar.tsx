import { useState, type SVGProps } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useDevMode } from "../hooks/useDevMode";
import { useIpc } from "../hooks/useIpc";
import {
  CoinsIcon,
  GlobeIcon,
  HomeIcon,
  HourglassIcon,
  LayersIcon,
  MedalIcon,
  PanelLeftIcon,
  SettingsIcon,
  ShieldIcon,
  SparklesIcon,
  TrendingUpIcon,
  TrophyIcon,
  StarIcon,
  UserIcon,
  UsersIcon,
} from "./icons";

type NavIcon = (props: SVGProps<SVGSVGElement>) => React.JSX.Element;

const NAV_ICONS: Record<string, NavIcon> = {
  "/test": SettingsIcon,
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
  { to: "/misc", label: "MISC. DATA" },
  { to: "/data", label: "STORAGE" },
];

// Each tab appears in exactly one group
const NAV_GROUPS = [
  { title: "Main", paths: ["/test", "/home", "/profile", "/match-history"] },
  { title: "Analytics", paths: ["/champions", "/items", "/augments"] },
  {
    title: "Community & progress",
    paths: ["/friends", "/trends", "/records", "/achievements", "/misc", "/data"],
  },
];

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

  const isLinkActive = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

  return (
    <aside
      className={`relative flex h-full shrink-0 flex-col gap-4 overflow-y-auto overflow-x-hidden border-r border-lol-border/40 bg-lol-card/40 transition-[width] duration-200 ${
        collapsed ? "w-[60px] px-2 py-4" : "w-[196px] px-3 py-4"
      }`}
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-lol-crimson/[0.08] to-transparent" />
      <div className="relative z-10 flex h-full flex-col gap-4">
        <div className={`flex items-start gap-1 ${collapsed ? "justify-center" : "pl-2.5"}`}>
          {!collapsed && (
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-display text-[17px] font-bold leading-tight text-lol-text-bright">
                Rift Records
              </span>
              {version && (
                <span className="text-[11px] font-semibold text-lol-text/60">v{version}</span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-lol-text transition-colors hover:bg-white/[0.06] hover:text-lol-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson/60"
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
                <h2 className="truncate px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-lol-text/60">
                  {title}
                </h2>
              )}
              {TABS.filter((tab) => paths.includes(tab.to)).map(({ to, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={collapsed ? label : undefined}
                  aria-label={collapsed ? label : undefined}
                  className={`group flex items-center gap-2.5 rounded-xl py-2 ${collapsed ? "justify-center px-0" : "px-2.5"} text-[13px] font-medium transition-all duration-150 ${
                    isLinkActive(to)
                      ? "bg-gradient-to-r from-lol-crimson/25 via-lol-crimson/10 to-transparent text-lol-text-bright shadow-[inset_2px_0_0_var(--theme-crimson)]"
                      : "text-lol-text hover:bg-white/[0.05] hover:text-lol-text-bright"
                  }`}
                >
                  {(() => {
                    const Icon = NAV_ICONS[to];
                    return Icon ? (
                      <Icon
                        className={`h-[15px] w-[15px] shrink-0 transition-colors ${
                          isLinkActive(to)
                            ? "text-lol-crimson drop-shadow-[0_0_6px_var(--theme-crimson-glow)]"
                            : "opacity-70 group-hover:opacity-100"
                        }`}
                      />
                    ) : null;
                  })()}
                  {!collapsed && <span className="truncate">{label}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {devMode && (
          <NavLink
            to="/wip"
            title={collapsed ? "DEV TAB" : undefined}
            aria-label={collapsed ? "DEV TAB" : undefined}
            className={`mt-auto flex shrink-0 items-center gap-2.5 rounded-xl border border-dashed py-2 ${collapsed ? "justify-center px-0" : "px-2.5"} text-[13px] font-medium transition-colors ${
              WIP_PATHS.some(isLinkActive) && !isLinkActive(SETTINGS_PATH_UNDER_WIP)
                ? "border-lol-crimson/60 bg-lol-crimson/15 text-lol-text-bright"
                : "border-lol-border/60 text-lol-text hover:border-lol-crimson/40 hover:text-lol-text-bright"
            }`}
          >
            <HourglassIcon className="h-[15px] w-[15px] shrink-0" />
            {!collapsed && <span>DEV TAB</span>}
          </NavLink>
        )}
      </div>
    </aside>
  );
}

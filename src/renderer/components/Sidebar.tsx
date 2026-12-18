import { useEffect, useRef, type SVGProps } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useActiveMode } from "../hooks/useActiveMode";
import { useDevMode } from "../hooks/useDevMode";
import { useIpc } from "../hooks/useIpc";
import { useLcuStatus } from "../hooks/useLcuStatus";
import {
  CoinsIcon,
  CrosshairIcon,
  FlameIcon,
  MedalIcon,
  ShieldIcon,
  SwordsIcon,
  SparklesIcon,
  TimerIcon,
  TrendingUpIcon,
  TrophyIcon,
  StarIcon,
  UserIcon,
  UsersIcon,
  LayersIcon,
  ZapIcon,
} from "./icons";

type NavIcon = (props: SVGProps<SVGSVGElement>) => React.JSX.Element;

const NAV_ICONS: Record<string, NavIcon> = {
  "/test": ZapIcon,
  "/last-game": TimerIcon,
  "/profile": UserIcon,
  "/match-history": MedalIcon,
  "/champions": ShieldIcon,
  "/items": CoinsIcon,
  "/augments": SparklesIcon,
  "/runes": FlameIcon,
  "/masteries": SwordsIcon,
  "/friends": UsersIcon,
  "/trends": TrendingUpIcon,
  "/misc": LayersIcon,
  "/achievements": StarIcon,
  "/records": TrophyIcon,
  "/challenges": CrosshairIcon,
};

const TABS: Record<string, string> = {
  "/test": "LIVE GAME",
  "/last-game": "LAST GAME",
  "/profile": "YOUR PROFILE",
  "/match-history": "MATCH HISTORY",
  "/champions": "CHAMPIONS",
  "/items": "ITEMS",
  "/augments": "AUGMENTS",
  "/runes": "RUNES",
  "/masteries": "MASTERIES",
  "/friends": "FRIENDS & FOES",
  "/trends": "TRENDS",
  "/misc": "OTHERS’ PICKS",
  "/achievements": "ACHIEVEMENTS",
  "/records": "RECORDS",
  "/challenges": "CHALLENGES",
};

// Each tab appears in exactly one group. Home, Storage and the Dev tab sit on the rail itself.
export const NAV_GROUPS = [
  {
    id: "live",
    railLabel: "LIVE",
    title: "Live",
    Icon: ZapIcon,
    paths: ["/test", "/last-game"],
  },
  {
    id: "account",
    railLabel: "ACCOUNT",
    title: "Account",
    Icon: UserIcon,
    paths: [
      "/profile",
      "/match-history",
      "/champions",
      "/items",
      "/augments",
      "/runes",
      "/masteries",
      "/friends",
    ],
  },
  {
    id: "analytics",
    railLabel: "ANALYTICS",
    title: "Analytics",
    Icon: TrendingUpIcon,
    paths: ["/trends", "/misc"],
  },
  {
    id: "collectibles",
    railLabel: "COLLECT",
    title: "Collectibles",
    Icon: TrophyIcon,
    paths: ["/achievements", "/records", "/challenges"],
  },
] as const;

export type NavGroupId = (typeof NAV_GROUPS)[number]["id"];

const LIVE_PATH = "/test";

// Pages that exist only in the dev build; Runes also has no meaning in Mayhem (see App.tsx)
const DEV_ONLY_PATHS = ["/runes", "/challenges"];

// The pages reached through the Dev tab keep its link lit
export const WIP_PATHS = ["/wip", "/debug", "/season-recap"];
// Still under /wip, but reached from Settings, which lights the top bar's gear instead
export const SETTINGS_PATH_UNDER_WIP = "/wip/database-manager";

export const isPathActive = (pathname: string, to: string) =>
  pathname === to || pathname.startsWith(`${to}/`);

export const groupOfPath = (pathname: string): NavGroupId | null =>
  NAV_GROUPS.find((group) => group.paths.some((to) => isPathActive(pathname, to)))?.id ?? null;

// The menu that slides out of the rail: the tabs of one category
export function Sidebar({
  groupId,
  onNavigate,
}: {
  groupId: NavGroupId;
  // Called after a tab is picked, so the menu can close
  onNavigate: () => void;
}) {
  const { pathname } = useLocation();
  const { data: version } = useIpc(() => window.api.getVersion(), []);
  const inGame = useLcuStatus() === "ingame";
  const group = NAV_GROUPS.find((g) => g.id === groupId) ?? NAV_GROUPS[0];
  const [devMode] = useDevMode();
  const [mode] = useActiveMode();
  // The menu is mounted after the whole rail in tab order, so opening it moves focus to its first
  // page
  const listRef = useRef<HTMLElement>(null);
  useEffect(() => {
    listRef.current?.querySelector("a")?.focus({ preventScroll: true });
  }, []);
  const paths = group.paths.filter(
    (to) => (devMode || !DEV_ONLY_PATHS.includes(to)) && !(to === "/runes" && mode === "mayhem"),
  );

  return (
    <aside
      aria-label={group.title}
      className="relative w-[216px] overflow-hidden rounded-card border border-lol-border bg-sidebar p-3 shadow-[0_16px_32px_-16px_rgba(0,0,0,0.8)]"
    >
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-lol-crimson/[0.08] to-transparent" />
      <div className="relative z-10 flex flex-col gap-3">
        <h2 className="truncate pl-2.5 font-display text-section font-bold leading-tight text-lol-text-bright">
          {group.title}
        </h2>

        <nav ref={listRef} aria-label={group.title} className="flex flex-col gap-1">
          {paths.map((to) => {
            const Icon = NAV_ICONS[to];
            const active = isPathActive(pathname, to);
            const showLiveDot = to === LIVE_PATH && inGame;
            const label = TABS[to];
            return (
              <NavLink
                key={to}
                to={to}
                onClick={onNavigate}
                aria-label={showLiveDot ? `${label} (in game)` : undefined}
                className={`group relative flex items-center gap-2.5 rounded-card px-2.5 py-2 text-body font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
                  active
                    ? "bg-card-active text-lol-crimson-bright ring-1 ring-inset ring-line-hover"
                    : "text-lol-text hover:bg-white/[0.05] hover:text-lol-text-bright"
                }`}
              >
                {Icon && (
                  <Icon
                    className={`h-[15px] w-[15px] shrink-0 transition-colors ${
                      active ? "text-lol-crimson" : "opacity-70 group-hover:opacity-100"
                    }`}
                  />
                )}
                <span className="truncate">{label}</span>
                {showLiveDot && (
                  // The one pulsing element besides the prestige shine (DESIGN.md, Motion)
                  <span
                    aria-hidden
                    className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-lol-crimson motion-safe:animate-pulse"
                  />
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="pl-2.5">
          <span className="block font-display text-caption font-bold text-lol-text">
            Rift Records
          </span>
          {version && <span className="text-caption font-semibold text-fg-subtle">v{version}</span>}
        </div>
      </div>
    </aside>
  );
}

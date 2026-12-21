import { useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useActiveMode } from "../hooks/useActiveMode";
import { useDevMode } from "../hooks/useDevMode";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { useShowAllMode } from "../hooks/useShowAllMode";
import type { DataMode } from "../lib/dataMode";
import {
  GlobeIcon,
  HomeIcon,
  LayersIcon,
  TrendingUpIcon,
  TrophyIcon,
  UserIcon,
  WrenchIcon,
  ZapIcon,
} from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import {
  DEV_ONLY_PATHS,
  LIVE_PATH,
  NAV_GROUPS,
  NAV_ICONS,
  SETTINGS_PATH_UNDER_WIP,
  TABS,
  WIP_PATHS,
  isPathActive,
} from "./Sidebar";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { Check, FlaskConical } from "lucide-react";
import icon from "../../../assets/icon.png";

const COLLAPSED_KEY = "rr-sidebar-collapsed";

export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === "1");
  const toggle = () =>
    setCollapsed((on) => {
      localStorage.setItem(COLLAPSED_KEY, on ? "0" : "1");
      return !on;
    });
  return [collapsed, toggle];
}

const ROW =
  "group relative flex h-[41px] shrink-0 [@media(max-height:1000px)]:h-[33px] items-center gap-3 rounded-nav px-3 text-nav font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender";

// The collapsed rail: an icon over its label
const COMPACT =
  "group relative flex h-[60px] w-full shrink-0 flex-col items-center justify-center gap-[5px] rounded-[15px] text-[11.5px] font-[540] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender [@media(max-height:745px)]:h-[52px] [&>svg]:size-5 [&>svg]:shrink-0";

const rowClass = (active: boolean, compact: boolean) =>
  `${compact ? COMPACT : ROW} ${
    active
      ? `bg-card-active text-lol-text-bright ${compact ? "[&>svg]:text-lavender" : ""}`
      : "text-lol-text hover:bg-white/[0.05] hover:text-lol-text-bright"
  }`;

const GROUP_ICONS = {
  live: ZapIcon,
  account: UserIcon,
  analytics: TrendingUpIcon,
  collectibles: TrophyIcon,
};

const MODES: Array<{ id: DataMode; label: string; title: string }> = [
  { id: "all", label: "All matches", title: "All matches: every saved queue" },
  { id: "mayhem", label: "Mayhem", title: "ARAM Mayhem only" },
];

export function ModeTiles({ onPick }: { onPick?: () => void }) {
  const [mode, setMode] = useActiveMode();
  const [showAll] = useShowAllMode();
  const modes = MODES.filter((m) => showAll || m.id === "mayhem");
  if (onPick) modes.reverse();
  return (
    <div
      className={`grid gap-2 ${onPick || modes.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}
      role="group"
      aria-label="Match scope"
    >
      {modes.map(({ id, label, title }) => {
        const active = mode === id;
        return (
          <button
            key={id}
            type="button"
            title={title}
            aria-pressed={active}
            onClick={() => {
              setMode(id);
              onPick?.();
            }}
            className={`relative flex overflow-hidden flex-col items-start justify-end gap-1 rounded-inner border px-2.5 pb-2 text-left text-caption font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lavender ${
              active
                ? "border-white/40 bg-card-active text-lol-text-bright"
                : "border-line bg-lol-card text-lol-text hover:text-lol-text-bright"
            } ${onPick ? "h-[98px] justify-center px-4 pb-0" : "h-[66px] [@media(max-height:900px)]:h-[54px]"}`}
          >
            <img
              src={CHAMPION_SPLASH_URL(id === "mayhem" ? "Jinx" : "Ashe")}
              alt=""
              className={`absolute inset-0 size-full object-cover object-[70%_18%] ${active ? "opacity-85" : "opacity-55"}`}
            />
            <span
              className={`absolute inset-0 ${onPick ? "bg-gradient-to-r" : "bg-gradient-to-t"} from-black/90 to-black/10`}
            />
            <span
              className={`relative text-lol-text-bright ${onPick ? "text-title" : "text-caption"}`}
            >
              {onPick && id === "mayhem" ? "ARAM Mayhem" : label}
            </span>
            {onPick && (
              <span className="relative font-normal text-lol-text-bright">
                {id === "mayhem" ? "Mayhem games only" : "Every queue in your history"}
              </span>
            )}
            {onPick && !active && (
              <span
                aria-hidden
                className="absolute right-4 top-1/2 size-5 -translate-y-1/2 rounded-full border border-white/40"
              />
            )}
            {active && (
              <Check
                aria-hidden
                className={`absolute rounded-full bg-lavender p-0.5 text-on-button ${onPick ? "right-4 top-1/2 size-5 -translate-y-1/2" : "right-2 top-2 size-4"}`}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

function Item({
  to,
  label,
  Icon,
  active,
  compact,
  dot,
  dashed,
}: {
  to: string;
  label: string;
  Icon: (props: { className?: string }) => ReactNode;
  active: boolean;
  compact: boolean;
  dot?: boolean;
  dashed?: boolean;
}) {
  return (
    <NavLink
      to={to}
      aria-label={dot ? `${label} (in game)` : undefined}
      className={`${rowClass(active, compact)} ${dashed && !compact ? "border border-dashed border-line" : ""}`}
    >
      <Icon className="h-[21px] w-[21px] shrink-0 opacity-80 group-hover:opacity-100" />
      <span className="max-w-full truncate">{label}</span>
      {dot && (
        <span
          aria-hidden
          className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-lavender motion-safe:animate-pulse"
        />
      )}
    </NavLink>
  );
}

// One group of the collapsed rail; its pages open in a flyout beside it
function GroupFlyout({
  label,
  Icon,
  paths,
  isActive,
  dot,
}: {
  label: string;
  Icon: (props: { className?: string }) => ReactNode;
  paths: string[];
  isActive: (to: string) => boolean;
  dot: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={dot ? `${label} (in game)` : undefined}
        className={rowClass(paths.some(isActive), true)}
      >
        <Icon />
        <span>{label}</span>
        {dot && (
          <span
            aria-hidden
            className="absolute right-3 top-2 h-1.5 w-1.5 rounded-full bg-lavender motion-safe:animate-pulse"
          />
        )}
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={15}
        className="w-[244px] data-[side=right]:slide-in-from-left-2 rounded-[20px] border-line bg-lol-card p-[11px] text-lol-text-bright shadow-[0_18px_55px_rgba(0,0,0,0.6)]"
      >
        <h2 className="mx-2.5 mb-[13px] mt-[7px] text-[18px] font-bold tracking-[-0.04em]">
          {label}
        </h2>
        {paths.map((to) => {
          const PageIcon = NAV_ICONS[to] ?? LayersIcon;
          const active = isActive(to);
          return (
            <NavLink
              key={to}
              to={to}
              onClick={() => setOpen(false)}
              className={`flex min-h-[39px] items-center gap-[11px] rounded-[11px] px-[11px] text-nav font-medium outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-lavender ${active ? "bg-white/[0.06]" : ""}`}
            >
              <PageIcon
                className={`size-[21px] shrink-0 ${active ? "text-lavender" : "text-lol-text"}`}
              />
              <span className="truncate">{TABS[to] ?? to}</span>
            </NavLink>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

// The permanent left column: brand, scope, every page in four groups, and the utilities at the bottom
export function Rail({ collapsed }: { collapsed: boolean }) {
  const { pathname } = useLocation();
  const [devMode] = useDevMode();
  const [mode] = useActiveMode();
  const inGame = useLcuStatus() === "ingame";
  const compact = collapsed;
  const isPageActive = (to: string) =>
    isPathActive(pathname, to) || (to === "/match-history" && pathname.startsWith("/match/"));
  const onDev =
    WIP_PATHS.some((to) => isPathActive(pathname, to)) &&
    !isPathActive(pathname, SETTINGS_PATH_UNDER_WIP);

  return (
    <aside
      style={{ width: compact ? "var(--rr-rail-compact)" : "var(--rr-rail)" }}
      className="relative z-20 flex shrink-0 flex-col border-r border-line bg-sidebar"
    >
      <div
        className={`titlebar-drag flex shrink-0 items-center ${
          compact
            ? "h-[76px] justify-center pb-1 [@media(max-height:745px)]:h-[56px]"
            : "h-[var(--rr-titlebar)] gap-2.5 px-4"
        }`}
      >
        <img
          src={icon}
          alt=""
          className={`shrink-0 ${compact ? "size-12 [@media(max-height:745px)]:size-10" : "size-8"}`}
        />
        {!compact && (
          <span className="truncate text-[19px] font-semibold tracking-[-0.05em]">
            Rift <span className="text-lavender">Records</span>
          </span>
        )}
      </div>

      {!compact && (
        <div className="shrink-0 px-3 py-3 [@media(max-height:900px)]:pt-1">
          <ModeTiles />
        </div>
      )}

      <nav
        aria-label="Main navigation"
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto pb-2 ${
          compact ? "gap-1.5 px-2 [@media(max-height:745px)]:gap-[3px]" : "gap-0.5 px-3"
        }`}
      >
        <Item
          to="/home"
          label="Home"
          Icon={HomeIcon}
          active={isPathActive(pathname, "/home")}
          compact={compact}
        />
        {NAV_GROUPS.map(({ id, railLabel, paths }) => {
          const live = inGame && (paths as readonly string[]).includes(LIVE_PATH);
          const visible = paths.filter(
            (to) =>
              (devMode || !DEV_ONLY_PATHS.includes(to)) && !(to === "/runes" && mode === "mayhem"),
          );
          if (compact)
            return (
              <GroupFlyout
                key={id}
                label={railLabel}
                Icon={GROUP_ICONS[id]}
                paths={visible}
                isActive={isPageActive}
                dot={live}
              />
            );
          return (
            <div key={id} className="mt-3 flex flex-col gap-0.5 [@media(max-height:1000px)]:mt-2">
              <h2 className="px-3 pb-1 text-caption font-medium text-fg-subtle">{railLabel}</h2>
              {visible.map((to) => (
                <Item
                  key={to}
                  to={to}
                  label={TABS[to] ?? to}
                  Icon={NAV_ICONS[to] ?? LayersIcon}
                  active={isPageActive(to)}
                  compact={compact}
                  dot={to === LIVE_PATH && inGame}
                />
              ))}
            </div>
          );
        })}
      </nav>

      <nav
        aria-label="Tools"
        className={`flex shrink-0 flex-col ${
          compact
            ? "gap-1.5 px-2 pb-[13px] [@media(max-height:745px)]:gap-[3px]"
            : "gap-0.5 border-t border-line px-3 py-3"
        }`}
      >
        <Item
          to="/tools"
          label="Tools"
          Icon={WrenchIcon}
          active={isPathActive(pathname, "/tools")}
          compact={compact}
        />
        <Item
          to="/data"
          label="Storage"
          Icon={GlobeIcon}
          active={isPathActive(pathname, "/data")}
          compact={compact}
        />
        {devMode && (
          <Item
            to="/wip"
            label="Dev Tab"
            Icon={FlaskConical}
            active={onDev}
            compact={compact}
            dashed
          />
        )}
      </nav>
    </aside>
  );
}

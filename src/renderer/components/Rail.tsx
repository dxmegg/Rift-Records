import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useDevMode } from "../hooks/useDevMode";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { GlobeIcon, HomeIcon, HourglassIcon, WrenchIcon } from "./icons";
import {
  NAV_GROUPS,
  SETTINGS_PATH_UNDER_WIP,
  WIP_PATHS,
  groupOfPath,
  isPathActive,
  type NavGroupId,
} from "./Sidebar";
import icon from "../../../assets/icon.png";

// Width of the rail; the menu opens just to its right (see AppShell)
export const RAIL_WIDTH = 88;

const BUTTON =
  "group relative flex h-[62px] w-[72px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-tile border px-1 transition-[background-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar";
// Flat, Windows style: no fill at rest, a soft fill on hover
const IDLE =
  "border-transparent bg-transparent text-lol-text-bright hover:bg-white/[0.07] active:bg-white/[0.04]";
// Menu open: a stronger flat fill
const OPEN = "border-transparent bg-white/[0.12] text-lol-text-bright";
// The page you are on: one flat accent block
const CURRENT =
  "border-transparent bg-[color-mix(in_oklab,var(--theme-crimson)_72%,black)] text-on-accent hover:bg-[color-mix(in_oklab,var(--theme-crimson)_82%,black)]";

const tileClass = (current: boolean, open: boolean) =>
  `${BUTTON} ${current ? CURRENT : open ? OPEN : IDLE}`;

function Label({ children }: { children: ReactNode }) {
  return <span className="text-label font-extrabold leading-none tracking-tight">{children}</span>;
}

const iconClass = (current: boolean) =>
  `h-[21px] w-[21px] transition-transform duration-150 group-hover:scale-110 ${
    current ? "" : "text-lol-crimson-bright"
  }`;

// The black bar: Home, the categories that slide a menu out, and the tools at the bottom
export function Rail({
  openGroup,
  onSelect,
  onPointerEnter,
  onPointerLeave,
}: {
  openGroup: NavGroupId | null;
  // `button`: the tile that was used; the menu opens level with it
  onSelect: (id: NavGroupId, button: HTMLElement) => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}) {
  const { pathname } = useLocation();
  const [devMode] = useDevMode();
  const inGame = useLcuStatus() === "ingame";
  const current = groupOfPath(pathname);
  const onHome = isPathActive(pathname, "/home");
  const onStorage = isPathActive(pathname, "/data");
  const onTools = isPathActive(pathname, "/tools");
  const onDev =
    WIP_PATHS.some((to) => isPathActive(pathname, to)) &&
    !isPathActive(pathname, SETTINGS_PATH_UNDER_WIP);

  return (
    <aside
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      style={{ width: RAIL_WIDTH }}
      className="relative z-20 flex shrink-0 flex-col items-center gap-3 py-4"
    >
      <img src={icon} alt="" className="h-14 w-14 shrink-0" />

      <nav aria-label="Main navigation" className="mt-2 flex flex-col items-center gap-2.5">
        <NavLink to="/home" title="Home" className={tileClass(onHome, false)}>
          <HomeIcon className={iconClass(onHome)} />
          <Label>HOME</Label>
        </NavLink>

        {NAV_GROUPS.map(({ id, railLabel, title, Icon }) => {
          const open = openGroup === id;
          const isCurrent = current === id;
          const showLiveDot = id === "live" && inGame;
          return (
            <button
              key={id}
              type="button"
              title={title}
              aria-expanded={open}
              aria-haspopup="true"
              aria-label={showLiveDot ? `${title} (in game)` : title}
              onClick={(e) => onSelect(id, e.currentTarget)}
              className={tileClass(isCurrent, open)}
            >
              <Icon className={iconClass(isCurrent)} />
              <Label>{railLabel}</Label>
              {showLiveDot && (
                <span
                  aria-hidden
                  // White on the solid current tile, where an accent dot would vanish
                  className={`absolute right-2 top-2 h-2 w-2 rounded-full motion-safe:animate-pulse ${
                    isCurrent ? "bg-white" : "bg-lol-crimson-bright"
                  }`}
                />
              )}
            </button>
          );
        })}
      </nav>

      <nav aria-label="Tools" className="mt-auto flex flex-col items-center gap-2.5">
        <NavLink to="/tools" title="Tools" className={tileClass(onTools, false)}>
          <WrenchIcon className={iconClass(onTools)} />
          <Label>TOOLS</Label>
        </NavLink>
        <NavLink to="/data" title="Storage" className={tileClass(onStorage, false)}>
          <GlobeIcon className={iconClass(onStorage)} />
          <Label>STORAGE</Label>
        </NavLink>
        {devMode && (
          <NavLink
            to="/wip"
            title="Dev tab"
            className={`${tileClass(onDev, false)} !border-lol-border/70 border-dashed`}
          >
            <HourglassIcon className={iconClass(onDev)} />
            <Label>DEV TAB</Label>
          </NavLink>
        )}
      </nav>
    </aside>
  );
}

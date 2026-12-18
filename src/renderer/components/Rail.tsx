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
  "group relative flex h-[62px] w-[72px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-card border px-1 transition-[background,border-color,box-shadow,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar";
// Resting: a tinted slab with bright ink, so the tiles read against the black
const IDLE =
  "border-lol-crimson/30 bg-[linear-gradient(160deg,color-mix(in_srgb,var(--theme-crimson)_18%,var(--theme-card)),var(--theme-card))] text-lol-text-bright hover:border-lol-crimson/70 hover:bg-[linear-gradient(160deg,color-mix(in_srgb,var(--theme-crimson)_34%,var(--theme-card)),color-mix(in_srgb,var(--theme-crimson)_10%,var(--theme-card)))] hover:shadow-[0_8px_24px_-14px_color-mix(in_srgb,var(--theme-crimson)_70%,transparent)]";
// Menu open: the active card tone with a full accent ring
const OPEN =
  "border-lol-crimson bg-card-active text-lol-text-bright ring-1 ring-inset ring-lol-crimson/60";
// The page you are on lives here: the one solid accent block, like the old mode switch
const CURRENT =
  "border-white/15 bg-gradient-to-br from-[color-mix(in_oklab,var(--theme-crimson)_80%,black)] to-[color-mix(in_oklab,var(--theme-crimson)_50%,black)] text-on-accent hover:brightness-110";

const tileClass = (current: boolean, open: boolean) =>
  `${BUTTON} ${current ? CURRENT : open ? OPEN : IDLE}${current && open ? " ring-2 ring-white/40" : ""}`;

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
          <NavLink to="/wip" title="Dev tab" className={`${tileClass(onDev, false)} border-dashed`}>
            <HourglassIcon className={iconClass(onDev)} />
            <Label>DEV TAB</Label>
          </NavLink>
        )}
      </nav>
    </aside>
  );
}

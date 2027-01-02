import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useActiveMode } from "../hooks/useActiveMode";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { getLastAccount } from "../lib/accountsEvent";
import { MODES, modeHasAugments, modeHasRunes } from "../lib/dataMode";
import { prefetchNavigation } from "../lib/navigationPrefetch";
import { isPathActive, NAV_GROUPS, TABS } from "./Sidebar";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const direct = [
  ["/home", "Home"],
  ["/test", "Live Game"],
  ["/profile", "Profile"],
  ["/match-history", "Matches"],
  ["/trends", "Trends"],
  ["/ranking", "Ranking"],
] as const;

const isDirect = (path: string) => direct.some(([to]) => to === path);

const navLink = (isActive: boolean) =>
  `rounded-item px-3 py-2 text-caption font-semibold outline-none focus-visible:ring-2 focus-visible:ring-lavender ${
    isActive
      ? "bg-card-active text-lol-text-bright"
      : "text-lol-text hover:bg-card-hover hover:text-lol-text-bright"
  }`;

export function NavigationBar() {
  const { pathname } = useLocation();
  const [mode] = useActiveMode();
  const inGame = useLcuStatus() === "ingame";
  const [open, setOpen] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activeContent = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // A hover-opened popover can already be mounted when the trigger is activated.
    if (pinned) activeContent.current?.querySelector<HTMLAnchorElement>("a[href]")?.focus();
  }, [open, pinned]);
  useEffect(() => () => clearTimeout(timer.current), [pathname]);
  useEffect(() => () => clearTimeout(prefetchTimer.current), [pathname, mode, inGame]);
  useEffect(() => {
    setOpen(null);
    setPinned(false);
  }, [pathname]);

  const show = (name: string) => {
    clearTimeout(timer.current);
    if (open === name && pinned) return;
    timer.current = setTimeout(() => {
      setOpen(name);
      setPinned(false);
    }, 120);
  };
  const leave = () => {
    clearTimeout(timer.current);
    if (!pinned) timer.current = setTimeout(() => setOpen(null), 180);
  };
  const visible = (path: string) =>
    !(path.endsWith("/runes") && !modeHasRunes(mode)) &&
    !(path.endsWith("/augments") && !modeHasAugments(mode));
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    paths: group.paths.filter((to) => !isDirect(to) && visible(to)),
  }));
  const additionalLinks = [
    ["/tools", "Tools"],
    ["/data", "Storage"],
    ["/help", "Help"],
  ] as const;
  const cancelPrefetch = () => clearTimeout(prefetchTimer.current);
  const schedulePrefetch = (to: string) => {
    cancelPrefetch();
    if (to === pathname || inGame) return;
    prefetchTimer.current = setTimeout(() => {
      if (!document.hidden) prefetchNavigation(to, getLastAccount(), MODES[mode].queue);
    }, 80);
  };
  const isActive = (to: string) =>
    isPathActive(pathname, to) || (to === "/match-history" && pathname.startsWith("/match/"));
  const link = (to: string, label: string) => {
    const active = isActive(to);
    return (
      <Link
        key={to}
        to={to}
        aria-current={pathname === to ? "page" : active ? "location" : undefined}
        onClick={() => setOpen(null)}
        onPointerEnter={() => schedulePrefetch(to)}
        onPointerLeave={cancelPrefetch}
        onFocus={() => schedulePrefetch(to)}
        onBlur={cancelPrefetch}
        className={navLink(active)}
      >
        {label}
        {to === "/test" && inGame && (
          <span className="ml-1.5 inline-flex items-center gap-1">
            <span aria-hidden className="size-2 rounded-full bg-lol-win" />
            <span className="sr-only">Game in progress</span>
          </span>
        )}
      </Link>
    );
  };
  const menu = (name: string, content: React.ReactNode, className = "", active = false) => (
    <Popover
      key={name}
      open={open === name}
      onOpenChange={(next) => {
        if (!next && open !== name) return;
        setOpen(next ? name : null);
        if (!next) setPinned(false);
      }}
    >
      <PopoverTrigger
        aria-current={active ? "location" : undefined}
        aria-label={name === "More" && inGame ? "More, game in progress" : undefined}
        className={`flex shrink-0 items-center gap-1 ${navLink(active)} ${className}`}
        onPointerEnter={() => show(name)}
        onPointerLeave={leave}
        onClick={(event) => {
          event.preventDefault();
          clearTimeout(timer.current);
          if (open === name && pinned) {
            setOpen(null);
            setPinned(false);
          } else {
            setOpen(name);
            setPinned(true);
          }
        }}
      >
        {name}
        <ChevronDown className="size-3.5" aria-hidden />
      </PopoverTrigger>
      {open === name && (
        <PopoverContent
          ref={activeContent}
          align="start"
          className="flex max-h-[min(70vh,600px)] w-60 flex-col overflow-y-auto"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (pinned) activeContent.current?.querySelector<HTMLAnchorElement>("a[href]")?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (!pinned) event.preventDefault();
          }}
          onPointerEnter={() => clearTimeout(timer.current)}
          onPointerLeave={leave}
        >
          {content}
        </PopoverContent>
      )}
    </Popover>
  );

  return (
    <nav
      aria-label="Main navigation"
      className="relative z-20 flex min-h-11 flex-wrap items-center gap-1 border-b border-line bg-topbar px-3"
    >
      {direct.map(([to, label]) => link(to, label))}
      {groups.map(({ railLabel, paths }) =>
        menu(
          railLabel,
          paths.map((to) => link(to, TABS[to] ?? to)),
          "hidden min-[1500px]:flex",
        ),
      )}
      {menu(
        "More",
        <>
          {groups.map(({ id, railLabel, paths }) => (
            <div key={id} className="flex flex-col border-t border-line pt-1">
              <span className="px-3 py-1 text-label font-semibold text-fg-subtle">{railLabel}</span>
              {paths.map((to) => link(to, TABS[to] ?? to))}
            </div>
          ))}
          {additionalLinks.map(([to, label]) => link(to, label))}
        </>,
        inGame
          ? "relative after:absolute after:right-1 after:top-1 after:size-2 after:rounded-full after:bg-lol-win"
          : "",
        additionalLinks.some(([to]) => isActive(to)) ||
          groups.some(({ paths }) => paths.some(isActive)),
      )}
    </nav>
  );
}

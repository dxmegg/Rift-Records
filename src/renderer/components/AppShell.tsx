import { Suspense, useEffect, useRef } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import RecoveryBanner from "./RecoveryBanner";
import { Rail, useSidebarCollapsed } from "./Rail";
import { TopBar } from "./TopBar";
import { NewGameToasts } from "./NewGameToasts";
import { ConfirmHost } from "./ConfirmHost";
import { ErrorBoundary } from "./ErrorBoundary";
import { NativeUiReplacements } from "./NativeUiReplacements";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { startUpdater } from "../hooks/useUpdater";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useActiveMode } from "../hooks/useActiveMode";
import { MODES } from "../lib/dataMode";

export function AppShell() {
  const { pathname } = useLocation();
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  // The page area's width drives the reference's proportional sizes (--cw, see global.css)
  const areaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      // Derived tokens are computed on :root, before descendants inherit them.
      if (entry) document.documentElement.style.setProperty("--cw", `${entry.contentRect.width}px`);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--cw");
    };
  }, []);
  useEffect(() => {
    void startUpdater();
  }, []);

  // Opens Live Game when a game starts. Once per game: a tab picked afterwards stays open
  const inGame = useLcuStatus() === "ingame";
  const navigate = useNavigate();
  useEffect(() => {
    if (inGame) void navigate("/test");
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- navigate changes on every route
  }, [inGame]);

  // Once that game is stored, Live Game gives way to Last Game. Another tab picked meanwhile stays
  const awaitingGame = useRef(false);
  useEffect(() => {
    if (inGame) awaitingGame.current = true;
  }, [inGame]);
  const [mode] = useActiveMode();
  const [account] = useActiveAccount();
  useEffect(
    () =>
      window.api.onGamesUpdated(({ added }) => {
        if (!awaitingGame.current || added.length === 0 || pathname !== "/test") return;
        window.api
          .getLastGame(account || "all", MODES[mode].queue)
          .then((last) => {
            // Not when the game just played is outside the picked mode or account
            if (!last || !added.includes(last.gameId)) return;
            awaitingGame.current = false;
            void navigate("/last-game");
          })
          // Staying on Live Game is the safe answer; Last Game is one click away
          .catch(() => {});
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- navigate changes on every route
    [pathname, mode, account],
  );

  return (
    <div className="relative flex h-full w-full min-h-0 bg-bg-base">
      <Rail collapsed={collapsed} />
      <div ref={areaRef} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar collapsed={collapsed} onToggleSidebar={toggleCollapsed} />
        <RecoveryBanner />
        {/* keyed by path so every page change starts scrolled to the top */}
        <main
          key={pathname}
          className="isolate flex min-h-0 flex-1 flex-col overflow-y-auto px-[var(--rr-gutter)] pb-6 pt-4 [scrollbar-gutter:stable]"
        >
          {/* inside the keyed main: a broken page keeps the navigation, and leaving it recovers */}
          <ErrorBoundary>
            <div className="flex shrink-0 grow flex-col animate-in fade-in-0 slide-in-from-bottom-2 duration-300 ease-out">
              <Suspense
                fallback={
                  <p role="status" className="text-body text-lol-text">
                    Loading…
                  </p>
                }
              >
                <Outlet />
              </Suspense>
            </div>
          </ErrorBoundary>
        </main>
      </div>
      <NewGameToasts />
      <ConfirmHost />
      <NativeUiReplacements />
    </div>
  );
}

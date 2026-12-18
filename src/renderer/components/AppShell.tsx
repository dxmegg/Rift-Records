import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Sidebar, type NavGroupId } from "./Sidebar";
import RecoveryBanner from "./RecoveryBanner";
import { RAIL_WIDTH, Rail } from "./Rail";
import { TopBar } from "./TopBar";
import { NewGameToasts } from "./NewGameToasts";
import { ConfirmHost } from "./ConfirmHost";
import { ErrorBoundary } from "./ErrorBoundary";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { startUpdater } from "../hooks/useUpdater";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useActiveMode } from "../hooks/useActiveMode";
import { QUEUE_SCOPE_MAYHEM } from "../../shared/queues";

export function AppShell() {
  const { pathname } = useLocation();

  // The menu that slides out of the rail. It does not linger: it closes after a pick, on a click
  // outside, and shortly after the pointer leaves both the rail and the menu.
  const [openGroup, setOpenGroup] = useState<NavGroupId | null>(null);
  useEffect(() => {
    setOpenGroup(null);
  }, [pathname]);
  const leaveTimer = useRef<number | undefined>(undefined);
  const holdMenu = () => window.clearTimeout(leaveTimer.current);
  const releaseMenu = () => {
    holdMenu();
    leaveTimer.current = window.setTimeout(() => setOpenGroup(null), 450);
  };
  useEffect(() => holdMenu, []);
  const [anchorTop, setAnchorTop] = useState(12);
  const selectGroup = (id: NavGroupId, button: HTMLElement) => {
    setAnchorTop(button.getBoundingClientRect().top);
    setOpenGroup((open) => (open === id ? null : id));
  };
  // Kept on screen for the length of its exit animation after the menu closes
  const [shown, setShown] = useState<NavGroupId | null>(openGroup);
  const closing = openGroup === null && shown !== null;
  useEffect(() => {
    if (openGroup) {
      setShown(openGroup);
      return;
    }
    const timer = setTimeout(() => setShown(null), 160);
    return () => clearTimeout(timer);
  }, [openGroup]);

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
        const queue = mode === "mayhem" ? QUEUE_SCOPE_MAYHEM : undefined;
        window.api
          .getLastGame(account || "all", queue)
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
    // Rail and top bar share one background and frame the page, which sits inside them
    <div className="relative flex h-full w-full min-h-0 bg-sidebar">
      {/* The menu floats: a click anywhere outside closes it */}
      {openGroup && (
        <div className="fixed inset-0 z-10" aria-hidden onMouseDown={() => setOpenGroup(null)} />
      )}
      <Rail
        openGroup={openGroup}
        onSelect={selectGroup}
        onPointerEnter={holdMenu}
        onPointerLeave={releaseMenu}
      />
      {shown && (
        <div
          key={shown}
          onPointerEnter={holdMenu}
          onPointerLeave={releaseMenu}
          className={`${closing ? "flyout-out" : "flyout-in"} absolute z-30`}
          style={{ left: RAIL_WIDTH + 8, top: anchorTop }}
        >
          <Sidebar groupId={shown} onNavigate={() => setOpenGroup(null)} />
        </div>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar />
        <div className="flex min-h-0 flex-1 flex-col rounded-tl-[10px] border-l border-t border-lol-border/50 bg-bg-base">
          <RecoveryBanner />
          {/* keyed by path so every page change replays the entrance and starts scrolled to the top */}
          <main
            key={pathname}
            className="page-enter flex min-h-0 flex-1 flex-col overflow-y-auto p-6 [scrollbar-gutter:stable]"
          >
            {/* inside the keyed main: a broken page keeps the navigation, and leaving it recovers */}
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </div>
      <NewGameToasts />
      <ConfirmHost />
    </div>
  );
}

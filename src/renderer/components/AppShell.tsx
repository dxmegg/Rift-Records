import { Suspense, useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import RecoveryBanner from "./RecoveryBanner";
import { Rail } from "./Rail";
import { TopBar } from "./TopBar";
import { NewGameToasts } from "./NewGameToasts";
import { ConfirmHost } from "./ConfirmHost";
import { ErrorBoundary } from "./ErrorBoundary";
import { useLcuStatus } from "../hooks/useLcuStatus";
import { startUpdater } from "../hooks/useUpdater";

export function AppShell() {
  const { pathname } = useLocation();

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

  return (
    <div className="flex h-full w-full min-h-0">
      <Rail />
      <Sidebar />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar />
        <RecoveryBanner />
        {/* keyed by path so every page change replays the entrance and starts scrolled to the top */}
        <main
          key={pathname}
          className="page-enter flex min-h-0 flex-1 flex-col overflow-y-auto p-6"
        >
          {/* inside the keyed main: a broken page keeps the navigation, and leaving it recovers */}
          <ErrorBoundary>
            <Suspense fallback={null}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <NewGameToasts />
      <ConfirmHost />
    </div>
  );
}

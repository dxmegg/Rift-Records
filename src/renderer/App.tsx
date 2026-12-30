import { lazy, type ReactNode } from "react";
import { HashRouter, Navigate, Routes, Route, useLocation } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { useActiveMode } from "./hooks/useActiveMode";
import { modeHasRunes } from "./lib/dataMode";
import { useDevMode } from "./hooks/useDevMode";

import Home from "./pages/Home";
import { BestChampions, BestItems, BestRunes, MostPickedAugments } from "./pages/TierList";
import MatchHistory from "./pages/MatchHistory";
import ToolsLayout from "./pages/database-manager/ToolsLayout";

// Defer secondary routes so Home and Match History can start without them.
const Settings = lazy(() => import("./pages/Settings"));
const Masteries = lazy(() => import("./pages/Masteries"));
const ScoreSimulator = lazy(() => import("./pages/ScoreSimulator"));
const FriendDetail = lazy(() => import("./pages/FriendDetail"));
const ChampionDetail = lazy(() => import("./pages/ChampionDetail"));
const ItemDetail = lazy(() => import("./pages/ItemDetail"));
const AugmentDetail = lazy(() => import("./pages/AugmentDetail"));
const Champions = lazy(() => import("./pages/Champions"));
const Augments = lazy(() => import("./pages/Augments"));
const Items = lazy(() => import("./pages/Items"));
const Runes = lazy(() => import("./pages/Runes"));
const Friends = lazy(() => import("./pages/Friends"));
const Storage = lazy(() => import("./pages/Storage"));
const MiscData = lazy(() => import("./pages/MiscData"));
const SeasonRecap = lazy(() => import("./pages/SeasonRecap"));
const Records = lazy(() => import("./pages/Records"));
const Ranking = lazy(() => import("./pages/Ranking"));
const OnlineRecords = lazy(() => import("./pages/OnlineRecords"));
const Achievements = lazy(() => import("./pages/Achievements"));
const Challenges = lazy(() => import("./pages/Challenges"));
const LastGame = lazy(() => import("./pages/LastGame"));
const DebugTesting = lazy(() => import("./pages/DebugTesting"));
const Wip = lazy(() => import("./pages/Wip"));
const Help = lazy(() => import("./pages/Help"));
const WipRandom = lazy(() => import("./pages/WipRandom"));
const WipPostGame = lazy(() => import("./pages/WipPostGame"));
const WipCollectedData = lazy(() => import("./pages/WipCollectedData"));
const DatabaseManagerHome = lazy(() => import("./pages/database-manager/DatabaseManagerHome"));
const Downloader = lazy(() => import("./pages/database-manager/Downloader"));
const Scanner = lazy(() => import("./pages/database-manager/Scanner"));
const JobsPage = lazy(() => import("./pages/database-manager/JobsPage"));
const GameInspector = lazy(() => import("./pages/database-manager/GameInspector"));
const RepairCenter = lazy(() => import("./pages/database-manager/RepairCenter"));
const Backups = lazy(() => import("./pages/database-manager/Backups"));
const Accounts = lazy(() => import("./pages/database-manager/Accounts"));
const StaticData = lazy(() => import("./pages/database-manager/StaticData"));
const Maintenance = lazy(() => import("./pages/database-manager/Maintenance"));
const TableBrowser = lazy(() => import("./pages/database-manager/TableBrowser"));
const WhatsNew = lazy(() => import("./pages/WhatsNew"));

// These routes are the entry points to Recharts. Load it when one of them is opened.
const Profile = lazy(() => import("./pages/Profile"));
const GroupDetail = lazy(() => import("./pages/GroupDetail"));
const Trends = lazy(() => import("./pages/Trends"));
const MatchDetailPage = lazy(() => import("./pages/MatchDetailPage"));
const Live = lazy(() => import("./pages/Live"));

// Mayhem and Arena have no runes; a stale /runes URL or link falls back to Home in those modes
function HiddenWithoutRunes({ children }: { children: ReactNode }) {
  const [mode] = useActiveMode();
  return modeHasRunes(mode) ? children : <Navigate to="/home" replace />;
}

// Testing pages exist only in developer mode
function DevOnly({ children }: { children: ReactNode }) {
  const [devMode] = useDevMode();
  return devMode ? children : <Navigate to="/home" replace />;
}

// The tools lived under /wip/database-manager before the Tools cabinet
function OldToolAddress() {
  const { pathname, search } = useLocation();
  return <Navigate to={pathname.replace("/wip/database-manager", "/tools") + search} replace />;
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/home" replace />} />
          <Route path="/test" element={<Live />} />
          <Route path="/last-game" element={<LastGame />} />
          <Route path="/home" element={<Home />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/match-history" element={<MatchHistory />} />
          <Route path="/match/:gameId" element={<MatchDetailPage />} />
          <Route path="/champions" element={<Champions />} />
          <Route path="/champions/:championId" element={<ChampionDetail />} />
          <Route path="/items" element={<Items />} />
          <Route path="/items/:itemId" element={<ItemDetail />} />
          <Route path="/augments" element={<Augments />} />
          <Route path="/augments/:augmentId" element={<AugmentDetail />} />
          <Route
            path="/runes"
            element={
              <HiddenWithoutRunes>
                <Runes />
              </HiddenWithoutRunes>
            }
          />
          <Route path="/masteries" element={<Masteries />} />
          <Route path="/friends" element={<Friends />} />
          <Route path="/friends/group/:id" element={<GroupDetail />} />
          <Route path="/friends/:key" element={<FriendDetail />} />
          <Route path="/trends" element={<Trends />} />
          <Route path="/season-recap" element={<SeasonRecap />} />
          <Route path="/records" element={<Records />} />
          <Route path="/ranking" element={<Ranking />} />
          <Route path="/online-records" element={<OnlineRecords />} />
          <Route path="/tier-list" element={<Navigate to="/tier-list/champions" replace />} />
          <Route path="/tier-list/champions" element={<BestChampions />} />
          <Route path="/tier-list/augments" element={<MostPickedAugments />} />
          <Route path="/tier-list/items" element={<BestItems />} />
          <Route path="/tier-list/runes" element={<BestRunes />} />
          <Route path="/achievements" element={<Achievements />} />
          <Route path="/challenges" element={<Challenges />} />
          <Route path="/misc" element={<MiscData />} />
          <Route path="/data" element={<Storage />} />
          <Route path="/tools" element={<ToolsLayout />}>
            <Route index element={<DatabaseManagerHome />} />
            <Route path="score" element={<ScoreSimulator />} />
            <Route path="downloader" element={<Downloader />} />
            <Route path="scanner" element={<Scanner />} />
            <Route path="jobs" element={<JobsPage />} />
            <Route path="game/:gameId?" element={<GameInspector />} />
            <Route path="repair" element={<RepairCenter />} />
            <Route path="backups" element={<Backups />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="static" element={<StaticData />} />
            <Route path="maintenance" element={<Maintenance />} />
            <Route path="tables" element={<TableBrowser />} />
          </Route>
          <Route path="/help" element={<Help />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/whats-new" element={<WhatsNew />} />
          <Route
            path="/wip"
            element={
              <DevOnly>
                <Wip />
              </DevOnly>
            }
          />
          <Route
            path="/wip/random"
            element={
              <DevOnly>
                <WipRandom />
              </DevOnly>
            }
          />
          <Route
            path="/wip/post-game"
            element={
              <DevOnly>
                <WipPostGame />
              </DevOnly>
            }
          />
          <Route
            path="/wip/collected-data"
            element={
              <DevOnly>
                <WipCollectedData />
              </DevOnly>
            }
          />
          <Route path="/wip/database-manager/*" element={<OldToolAddress />} />
          <Route path="/wip/data-download" element={<Navigate to="/tools/downloader" replace />} />
          <Route path="/wip/scanner" element={<Navigate to="/tools/scanner" replace />} />
          <Route
            path="/debug"
            element={
              <DevOnly>
                <DebugTesting />
              </DevOnly>
            }
          />
        </Route>
      </Routes>
    </HashRouter>
  );
}

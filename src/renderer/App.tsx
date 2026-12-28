import { lazy, type ReactNode } from "react";
import { HashRouter, Navigate, Routes, Route, useLocation } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { useActiveMode } from "./hooks/useActiveMode";
import { modeHasRunes } from "./lib/dataMode";
import { useDevMode } from "./hooks/useDevMode";

import Settings from "./pages/Settings";
import Home from "./pages/Home";
import Masteries from "./pages/Masteries";
import ScoreSimulator from "./pages/ScoreSimulator";
import FriendDetail from "./pages/FriendDetail";
import ChampionDetail from "./pages/ChampionDetail";
import ItemDetail from "./pages/ItemDetail";
import AugmentDetail from "./pages/AugmentDetail";
import Champions from "./pages/Champions";
import Augments from "./pages/Augments";
import Items from "./pages/Items";
import Runes from "./pages/Runes";
import Friends from "./pages/Friends";
import Storage from "./pages/Storage";
import MiscData from "./pages/MiscData";
import SeasonRecap from "./pages/SeasonRecap";
import Records from "./pages/Records";
import Ranking from "./pages/Ranking";
import OnlineRecords from "./pages/OnlineRecords";
import { BestChampions, BestItems, BestRunes, MostPickedAugments } from "./pages/TierList";
import Achievements from "./pages/Achievements";
import Challenges from "./pages/Challenges";
import LastGame from "./pages/LastGame";
import MatchHistory from "./pages/MatchHistory";
import DebugTesting from "./pages/DebugTesting";
import Wip from "./pages/Wip";
import Help from "./pages/Help";
import WipRandom from "./pages/WipRandom";
import WipPostGame from "./pages/WipPostGame";
import WipCollectedData from "./pages/WipCollectedData";
import DatabaseManagerHome from "./pages/database-manager/DatabaseManagerHome";
import ToolsLayout from "./pages/database-manager/ToolsLayout";
import Downloader from "./pages/database-manager/Downloader";
import Scanner from "./pages/database-manager/Scanner";
import JobsPage from "./pages/database-manager/JobsPage";
import GameInspector from "./pages/database-manager/GameInspector";
import RepairCenter from "./pages/database-manager/RepairCenter";
import Backups from "./pages/database-manager/Backups";
import Accounts from "./pages/database-manager/Accounts";
import StaticData from "./pages/database-manager/StaticData";
import Maintenance from "./pages/database-manager/Maintenance";
import TableBrowser from "./pages/database-manager/TableBrowser";
import WhatsNew from "./pages/WhatsNew";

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

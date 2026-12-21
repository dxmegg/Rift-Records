import {
  Settings as Gear,
  Sparkles,
  Zap,
  User,
  Download,
  TrendingUp,
  Globe,
  Info,
} from "lucide-react";
import { PageHeader } from "../components/SplashHero";
import { ScopeChips } from "../components/StatHeader";
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useActiveMode } from "../hooks/useActiveMode";
import { AboutSection } from "../components/AboutSection";
import { AccountsSections, useAccountSettings } from "../components/settings/accounts";
import { DataSections, useDataSettings } from "../components/settings/data";
import { DiagnosticsSections } from "../components/settings/diagnostics";
import {
  AppearanceSections,
  GeneralSections,
  MatchSections,
  useGeneralSettings,
} from "../components/settings/general";
import DatabaseManagerHome from "./database-manager/DatabaseManagerHome";

const SETTINGS_TABS = [
  {
    id: "general",
    icon: Gear,
    label: "General",
    hint: "Startup behaviour and remembered filters",
  },
  {
    id: "appearance",
    icon: Sparkles,
    label: "Appearance",
    hint: "Background, surfaces and animations",
  },
  { id: "match", icon: Zap, label: "Match", hint: "Which games count and how match lists look" },
  { id: "accounts", icon: User, label: "Accounts", hint: "Accounts already saved" },
  { id: "data", icon: Download, label: "Backups", hint: "Export, import and database snapshots" },
  {
    id: "diagnostics",
    icon: TrendingUp,
    label: "Diagnostics",
    hint: "Versions, connections and folders",
  },
  {
    id: "manager",
    icon: Globe,
    label: "Database Manager",
    hint: "Download, scan, repair and inspect the database",
  },
  {
    id: "about",
    icon: Info,
    label: "About",
    hint: "Version, your data, legal notices and licenses",
  },
] as const;

export default function Settings() {
  // Another page can open a tab: navigate("/settings", { state: { tab } })
  const location = useLocation();
  const asked: unknown = location.state?.tab;
  const [selection, setSelection] = useState<{
    key: string;
    tab: (typeof SETTINGS_TABS)[number]["id"];
  }>();
  const tab =
    selection?.key === location.key
      ? selection.tab
      : (SETTINGS_TABS.find((t) => t.id === asked)?.id ?? "general");
  const setTab = (tab: (typeof SETTINGS_TABS)[number]["id"]) =>
    setSelection({ key: location.key, tab });
  const [mode, setMode] = useActiveMode();
  // The state lives here, not in the sections: they unmount when the tab changes, and progress and
  // status messages have to survive that
  const general = useGeneralSettings();
  const accounts = useAccountSettings();
  const data = useDataSettings();

  if (!general.loaded || !accounts.loaded || !data.loaded)
    return <p role="status">Loading settings…</p>;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <PageHeader
        chips={<ScopeChips label="Rift Records" />}
        titleStyle="utility"
        artKey="Orianna"
        title="Settings"
        subtitle={SETTINGS_TABS.find((t) => t.id === tab)?.hint}
      />
      <div className="grid items-start gap-5 md:grid-cols-[clamp(195px,17%,280px)_minmax(0,1fr)]">
        <div
          aria-label="Settings sections"
          aria-orientation="vertical"
          role="tablist"
          className="flex flex-col gap-1 rounded-panel border border-line bg-lol-card/94 p-3 backdrop-blur-[18px] md:sticky md:top-2"
        >
          {SETTINGS_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-3 min-h-12 rounded-tile px-4 py-3 text-left text-body font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
                tab === t.id
                  ? "bg-button text-on-button"
                  : "text-lol-text hover:bg-white/5 hover:text-lol-text-bright"
              }`}
            >
              <t.icon className="size-4 shrink-0" />
              {t.label}
              {t.id === "accounts" && accounts.savedSummoners?.length ? (
                <span className="ml-auto">{accounts.savedSummoners.length}</span>
              ) : null}
            </button>
          ))}
        </div>

        <div
          key={tab}
          role="tabpanel"
          className="flex min-w-0 flex-col gap-4 animate-in fade-in-0 slide-in-from-bottom-1 duration-200"
        >
          {tab === "accounts" && <AccountsSections settings={accounts} />}
          {tab === "data" && <DataSections settings={data} mode={mode} />}
          {tab === "general" && <GeneralSections settings={general} />}
          {tab === "appearance" && <AppearanceSections />}
          {tab === "match" && <MatchSections settings={general} setMode={setMode} />}
          {tab === "diagnostics" && <DiagnosticsSections />}
          {tab === "about" && <AboutSection />}
          {tab === "manager" && (
            <div className="lg:col-span-2">
              <DatabaseManagerHome embedded />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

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
  { id: "general", label: "General", hint: "Startup behaviour and remembered filters" },
  { id: "appearance", label: "Appearance", hint: "Background, surfaces and animations" },
  { id: "match", label: "Match", hint: "Which games count and how match lists look" },
  { id: "accounts", label: "Accounts", hint: "Accounts already saved" },
  { id: "data", label: "Backups", hint: "Export, import and database snapshots" },
  { id: "diagnostics", label: "Diagnostics", hint: "Versions, connections and folders" },
  {
    id: "manager",
    label: "Database Manager",
    hint: "Download, scan, repair and inspect the database",
  },
  { id: "about", label: "About", hint: "Version, your data, legal notices and licenses" },
] as const;

export default function Settings() {
  // Another page can open a tab: navigate("/settings", { state: { tab } })
  const location = useLocation();
  const [tab, setTab] = useState<(typeof SETTINGS_TABS)[number]["id"]>(() => {
    const asked: unknown =
      typeof location.state === "object" && location.state !== null && "tab" in location.state
        ? location.state.tab
        : null;
    return SETTINGS_TABS.find((t) => t.id === asked)?.id ?? "general";
  });
  const [mode, setMode] = useActiveMode();
  // The state lives here, not in the sections: they unmount when the tab changes, and progress and
  // status messages have to survive that
  const general = useGeneralSettings();
  const accounts = useAccountSettings();
  const data = useDataSettings();

  if (!general.loaded || !accounts.loaded || !data.loaded) return null;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <div className="shrink-0">
        <h1 className="font-display text-headline font-bold leading-none text-lol-text-bright">
          Settings
        </h1>
        <p className="mt-2 text-body text-lol-text">
          {SETTINGS_TABS.find((t) => t.id === tab)?.hint}
        </p>
      </div>
      <div
        role="tablist"
        className="flex w-fit shrink-0 flex-wrap gap-1 rounded-card border border-lol-border/60 bg-black/30 p-1"
      >
        {SETTINGS_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`h-9 rounded-tile px-5 text-caption font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lol-crimson ${
              tab === t.id
                ? "bg-lol-crimson/35 text-lol-text-bright"
                : "text-lol-text hover:bg-white/5 hover:text-lol-text-bright"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        className={`grid grid-cols-1 gap-4 lg:grid-cols-2 ${tab === "general" || tab === "match" ? "items-stretch" : "items-start"}`}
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
  );
}

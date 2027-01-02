import { Slider } from "@/components/ui/slider";
import { House, Minus, Radio, RefreshCw, Trophy } from "lucide-react";
import { useState, useEffect, useCallback, type ReactNode } from "react";
import { queueLabel } from "../QueueSelect";
import { QUEUE_LABELS } from "../../../shared/queues";
import { LADDER_SITE_URL } from "../../../shared/ladder";
import { setRemembering } from "../../lib/viewState";
import { useAppearance } from "../../hooks/useAppearance";
import { setRestoreScroll, useRestoreScroll } from "../../lib/restoreScroll";
import { invalidateMatchPages } from "../../hooks/useMatches";
import { useChampionData } from "../../hooks/useChampions";
import { ACCENTS, BRIGHTNESS_MAX, BRIGHTNESS_MIN, DENSITIES, SCALES } from "../../lib/appearance";
import { CHAMPION_SPLASH_URL } from "../../lib/constants";
import { FilterChip } from "../FilterChip";
import { useMostPlayedChampionId } from "../StatHeader";
import { HeaderArtSettings } from "./HeaderArtSettings";
import { useShowAllMode } from "../../hooks/useShowAllMode";
import { useSessionGrouping } from "../../hooks/useSessionGrouping";
import type { useActiveMode } from "../../hooks/useActiveMode";
import { FilterSelect } from "../FilterSelect";
import { ReadError } from "../ReadError";
import { Button, Section, Switch } from "./parts";

export function useGeneralSettings() {
  const [showAllMode, setShowAllMode] = useShowAllMode();
  const [grouping, setGrouping] = useSessionGrouping();
  const [autoStart, setAutoStart] = useState(false);
  // Only the packaged program has a path worth registering, so the switch says
  // so instead of pretending in a dev build
  const [autoStartSupported, setAutoStartSupported] = useState(false);
  const [minimizeToTray, setMinimizeToTray] = useState(true);
  // Every queue with games stored, and the subset the user has switched off
  const [queues, setQueues] = useState<number[]>([]);
  const [queuesFailed, setQueuesFailed] = useState(false);
  const [queuesAttempt, setQueuesAttempt] = useState(0);
  const [hiddenQueues, setHiddenQueues] = useState<Set<number>>(new Set());
  const [hideRemakes, setHideRemakes] = useState(false);
  const [rememberFilters, setRememberFilters] = useState(true);
  // Null while this build cannot send to the ranking: no switch then
  const [ladder, setLadder] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    Promise.all([
      window.api.getSetting("auto_start"),
      window.api.isAutoStartSupported(),
      window.api.getSetting("minimize_to_tray"),
      window.api.getSetting("hidden_queues"),
      window.api.getSetting("hide_remakes"),
      window.api.getSetting("remember_filters"),
    ])
      .then(([startup, startupSupported, tray, hidden, remakes, remember]) => {
        setAutoStart(startup === "true");
        setAutoStartSupported(startupSupported);
        setMinimizeToTray(tray !== "false");
        setHiddenQueues(new Set(hidden ? hidden.split(",").map(Number) : []));
        setHideRemakes(remakes === "true");
        setRememberFilters(remember !== "false");
        setLoaded(true);
      })
      .catch((err: unknown) => {
        console.error("Could not load the settings:", err);
        setFailed(true);
      });
  }, []);

  useEffect(() => {
    Promise.all([window.api.isLadderAvailable(), window.api.getSetting("ladder_enabled")])
      .then(([available, enabled]) => setLadder(available ? enabled === "true" : null))
      .catch((err: unknown) => console.error("Could not read the ranking setting:", err));
  }, []);

  const handleLadderToggle = useCallback(async () => {
    setLadder(!ladder);
    await window.api.setSetting("ladder_enabled", String(!ladder));
  }, [ladder]);

  // Kept current the same way the queue dropdown is: a game from a queue that
  // wasn't in the database yet adds a switch for it without a reload.
  useEffect(() => {
    const fetchQueues = () =>
      window.api
        .getStoredQueues()
        .then((stored) => {
          setQueues(stored);
          setQueuesFailed(false);
        })
        .catch((err: unknown) => {
          console.error("Could not load the stored queues:", err);
          setQueuesFailed(true);
        });
    fetchQueues();
    return window.api.onGamesUpdated(fetchQueues);
  }, [queuesAttempt]);

  const handleAutoStartToggle = useCallback(async () => {
    const next = !autoStart;
    setAutoStart(next);
    // The main process registers or clears the login item off the back of this
    await window.api.setSetting("auto_start", String(next));
  }, [autoStart]);

  const handleToggle = useCallback(async () => {
    const next = !minimizeToTray;
    setMinimizeToTray(next);
    await window.api.setSetting("minimize_to_tray", String(next));
  }, [minimizeToTray]);

  const handleQueueToggle = useCallback(
    async (queueId: number) => {
      const next = new Set(hiddenQueues);
      if (!next.delete(queueId)) next.add(queueId);
      setHiddenQueues(next);
      await window.api.setSetting("hidden_queues", [...next].join(","));
      invalidateMatchPages();
    },
    [hiddenQueues],
  );

  const handleHideRemakesToggle = useCallback(async () => {
    const next = !hideRemakes;
    setHideRemakes(next);
    await window.api.setSetting("hide_remakes", String(next));
    invalidateMatchPages();
  }, [hideRemakes]);

  const handleRememberFiltersToggle = useCallback(async () => {
    const next = !rememberFilters;
    setRememberFilters(next);
    // Takes effect on the pages right away: they read the flag as they mount,
    // and turning it off drops whatever was already stored.
    setRemembering(next);
    await window.api.setSetting("remember_filters", String(next));
  }, [rememberFilters]);

  return {
    loaded,
    failed,
    autoStart,
    autoStartSupported,
    minimizeToTray,
    queues,
    queuesFailed,
    retryQueues: () => setQueuesAttempt((n) => n + 1),
    hiddenQueues,
    hideRemakes,
    rememberFilters,
    showAllMode,
    setShowAllMode,
    grouping,
    setGrouping,
    handleAutoStartToggle,
    handleToggle,
    handleQueueToggle,
    handleHideRemakesToggle,
    handleRememberFiltersToggle,
    ladder,
    handleLadderToggle,
  };
}

function PresenceSharing() {
  const [enabled, setEnabled] = useState<boolean | "pending" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const unsubscribe = window.api.onPresenceSharingChanged((value) => {
      setEnabled(value);
      setError("");
    });
    window.api
      .getPresenceSharing()
      .then((value) => {
        if (active) setEnabled((current) => current ?? value);
      })
      .catch(() => {
        if (active) setError("The online status setting could not be loaded.");
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (enabled === null && !error) return null;
  const save = async (choice: boolean) => {
    setSaving(true);
    setError("");
    try {
      setEnabled(await window.api.setPresenceSharing(choice));
    } catch {
      setError("The online status setting could not be saved.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 last:border-b-0">
      <span className="grid size-11 shrink-0 place-items-center rounded-card bg-card-active text-lavender">
        <Radio size={19} aria-hidden />
      </span>
      <div className="flex-1 py-3 [&>p]:max-w-[85ch]">
        <p className="mb-1 text-title font-semibold text-lol-text-bright">Share online status</p>
        <p className="text-body text-lol-text">
          Share when Rift Records is running and your selected Riot ID, if available, with the
          developer. Turning this off stops updates and removes your status from the service when it
          can be reached.
        </p>
        {error && (
          <p role="alert" className="mt-1 text-caption text-lol-loss-text">
            {error}
          </p>
        )}
      </div>
      {enabled === "pending" ? (
        <div className="flex shrink-0 gap-2">
          <Button type="button" disabled={saving} onClick={() => void save(true)}>
            Share status
          </Button>
          <Button type="button" variant="subtle" disabled={saving} onClick={() => void save(false)}>
            Keep off
          </Button>
        </div>
      ) : (
        <Switch
          label="Share online status"
          checked={enabled ?? false}
          disabled={enabled === null || saving}
          onChange={() => void save(!enabled)}
        />
      )}
    </div>
  );
}

export function GeneralSections({ settings }: { settings: ReturnType<typeof useGeneralSettings> }) {
  const {
    autoStart,
    autoStartSupported,
    minimizeToTray,
    rememberFilters,
    handleAutoStartToggle,
    handleToggle,
    handleRememberFiltersToggle,
    ladder,
    handleLadderToggle,
  } = settings;

  return (
    <>
      <Section title="General">
        <div className="space-y-4">
          <PresenceSharing />
          <div className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 transition-colors hover:bg-white/[0.02] last:border-b-0">
            <span className="grid size-11 shrink-0 place-items-center rounded-card bg-card-active text-lavender">
              <House size={19} />
            </span>
            <div className="flex-1 py-3 [&>p]:max-w-[85ch]">
              <p className="mb-1 text-title font-semibold text-lol-text-bright">
                Start with Windows
              </p>
              <p className="text-body text-lol-text">
                Open the program in the system tray when you sign in to Windows, so your games are
                recorded without having to remember to start it.
                {!autoStartSupported && " Only available in the packaged program."}
              </p>
            </div>
            <Switch
              checked={autoStart}
              onChange={handleAutoStartToggle}
              disabled={!autoStartSupported}
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 transition-colors hover:bg-white/[0.02] last:border-b-0">
            <span className="grid size-11 shrink-0 place-items-center rounded-card bg-card-active text-lavender">
              <Minus size={19} />
            </span>
            <div className="flex-1 py-3 [&>p]:max-w-[85ch]">
              <p className="mb-1 text-title font-semibold text-lol-text-bright">
                Minimize to tray on close
              </p>
              <p className="text-body text-lol-text">
                When enabled, the program can keep storing your games even when the window is
                closed. You can still close the program from the system tray.
              </p>
            </div>
            <Switch checked={minimizeToTray} onChange={handleToggle} />
          </div>

          <div className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 transition-colors hover:bg-white/[0.02] last:border-b-0">
            <span className="grid size-11 shrink-0 place-items-center rounded-card bg-card-active text-lavender">
              <RefreshCw size={19} />
            </span>
            <div className="flex-1 py-3 [&>p]:max-w-[85ch]">
              <p className="mb-1 text-title font-semibold text-lol-text-bright">
                Remember filters and sorting
              </p>
              <p className="text-body text-lol-text">
                Reopen every page with the filters, search, and sort order you last used. When off,
                each page starts on its defaults again every time the program opens.
              </p>
            </div>
            <Switch checked={rememberFilters} onChange={handleRememberFiltersToggle} />
          </div>

          {ladder !== null && (
            <div className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 transition-colors hover:bg-white/[0.02] last:border-b-0">
              <span className="grid size-11 shrink-0 place-items-center rounded-card bg-card-active text-lavender">
                <Trophy size={19} />
              </span>
              <div className="flex-1 py-3 [&>p]:max-w-[85ch]">
                <p className="mb-1 text-title font-semibold text-lol-text-bright">
                  Share games with the online ranking
                </p>
                <p className="text-body text-lol-text">
                  Sends each ARAM Mayhem and ARAM game you play from now on, with the Riot IDs,
                  player IDs and stats of all ten players, to a public ranking at {LADDER_SITE_URL}.
                  In normal ARAM this includes recorded rune setups. The Live games page shows your
                  name, champion and game time, and uses the region and match ID privately to count
                  each lobby once. Games already sent stay there when you turn this off.
                </p>
              </div>
              <Switch
                checked={ladder}
                onChange={handleLadderToggle}
                label="Share games with the online ranking"
              />
            </div>
          )}
        </div>
      </Section>
    </>
  );
}

// Look of the program: motion
export function AppearanceSections() {
  const [appearance, setAppearance] = useAppearance();
  const restoreScroll = useRestoreScroll();
  const sample = useChampionData()[useMostPlayedChampionId() ?? 0]?.key ?? "Ahri";

  return (
    <>
      <Section title="Appearance">
        <div>
          <Row
            title="Animations"
            text="Panels, menus and the sidebar slide when they open or close. When off, they change at once. The program also follows the reduced-motion setting of Windows."
          >
            <Switch
              checked={appearance.motion}
              onChange={() => setAppearance({ motion: !appearance.motion })}
            />
          </Row>
          <Row
            title="Restore list position"
            text="Return to the same place when going back to a list."
          >
            <Switch
              label="Restore list position"
              checked={restoreScroll}
              onChange={() => setRestoreScroll(!restoreScroll)}
            />
          </Row>
          <Row title="Accent colour" text="Win and loss colours stay the same.">
            <Choice
              options={ACCENTS}
              value={appearance.accent}
              label={(accent) => (
                <>
                  <span data-accent={accent} className="h-2.5 w-2.5 rounded-full bg-lol-crimson" />
                  {accent[0].toUpperCase() + accent.slice(1)}
                </>
              )}
              onChange={(accent) => setAppearance({ accent })}
            />
          </Row>
          <Row title="List density" text="Compact fits more rows of matches and stats on screen.">
            <Choice
              options={DENSITIES}
              value={appearance.density}
              onChange={(density) => setAppearance({ density })}
            />
          </Row>
          <Row title="Interface size" text="Makes text, icons and panels smaller or larger.">
            <Choice
              options={SCALES}
              value={appearance.scale}
              label={(scale) => `${scale}%`}
              onChange={(scale) => setAppearance({ scale })}
            />
          </Row>
        </div>
      </Section>
      <Section title="Splash art">
        <div>
          <Row
            title="Show splash art"
            text="Champion art in page headers, the last game panel and match cards."
          >
            <Switch
              checked={appearance.art}
              onChange={() => setAppearance({ art: !appearance.art })}
            />
          </Row>
          {appearance.art && (
            <Row title="Brightness" text="How strongly the art shows behind the text.">
              <img
                src={CHAMPION_SPLASH_URL(sample)}
                alt=""
                className="rr-art h-14 w-28 rounded-tile object-cover object-[50%_24%]"
              />
              <Slider
                min={BRIGHTNESS_MIN}
                max={BRIGHTNESS_MAX}
                step={5}
                value={appearance.brightness}
                onChange={(brightness) => setAppearance({ brightness })}
                className="w-40"
              />
              <span className="w-12 text-right font-mono text-body tabular-nums text-lol-text-bright">
                {appearance.brightness}%
              </span>
            </Row>
          )}
        </div>
      </Section>
      <HeaderArtSettings />
    </>
  );
}

function Row({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 transition-colors last:border-b-0 hover:bg-white/[0.02]">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-title font-semibold text-lol-text-bright">{title}</p>
        <p className="text-body text-lol-text">{text}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Choice<T extends string | number>({
  options,
  value,
  label = (option) => String(option)[0].toUpperCase() + String(option).slice(1),
  onChange,
}: {
  options: readonly T[];
  value: T;
  label?: (option: T) => ReactNode;
  onChange: (option: T) => void;
}) {
  return options.map((option) => (
    <FilterChip key={option} active={option === value} onClick={() => onChange(option)}>
      {label(option)}
    </FilterChip>
  ));
}

// Which games count and how match lists look
export function MatchSections({
  settings,
  mode,
  setMode,
}: {
  settings: ReturnType<typeof useGeneralSettings>;
  mode: ReturnType<typeof useActiveMode>[0];
  setMode: ReturnType<typeof useActiveMode>[1];
}) {
  const {
    queues,
    queuesFailed,
    retryQueues,
    hiddenQueues,
    hideRemakes,
    showAllMode,
    setShowAllMode,
    grouping,
    setGrouping,
    handleQueueToggle,
    handleHideRemakesToggle,
  } = settings;

  return (
    <>
      <Section title="Match">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 transition-colors hover:bg-white/[0.02] last:border-b-0">
            <div>
              <p className="text-title font-semibold text-lol-text-bright">Hide remakes</p>
              <p className="text-body text-lol-text">
                Leave remade games out of the match history. They are still recorded, and were never
                counted toward your stats either way.
              </p>
            </div>
            <Switch checked={hideRemakes} onChange={handleHideRemakesToggle} />
          </div>

          <div className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 transition-colors hover:bg-white/[0.02] last:border-b-0">
            <div>
              <p className="text-title font-semibold text-lol-text-bright">Group match history</p>
              <p className="text-body text-lol-text">
                How games are collected into groups in match lists sorted by date.
              </p>
            </div>
            <FilterSelect
              value={grouping}
              onChange={(value) => setGrouping(value ?? "day")}
              placeholder="By day"
              title="Group match history"
              options={[
                { value: "day" as const, label: "By day" },
                { value: "week" as const, label: "By week" },
                { value: "patch" as const, label: "By patch" },
                { value: "off" as const, label: "Off" },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-2.5 transition-colors hover:bg-white/[0.02] last:border-b-0">
            <div>
              <p className="text-title font-semibold text-lol-text-bright">All matches mode</p>
              <p className="text-body text-lol-text">
                Offer All matches in the left bar's mode menu. Off: the menu lists the single modes
                only.
              </p>
            </div>
            <Switch
              label="All matches mode"
              checked={showAllMode}
              onChange={() => {
                // Nothing could switch back from All once its button is gone
                if (showAllMode && mode === "all") setMode("mayhem");
                setShowAllMode(!showAllMode);
              }}
            />
          </div>
        </div>
      </Section>

      {/* A single queue has nothing to choose between */}
      {queuesFailed && (
        <Section title="Queues to include">
          <ReadError text="Could not load the stored queues." onRetry={retryQueues} />
        </Section>
      )}
      {!queuesFailed && queues.length > 1 && (
        <Section title="Queues to include">
          <p className="text-body text-lol-text">
            In All matches, stats and match history only count the queues switched on here. Games
            from the others are still recorded, and can be counted again by switching their queue
            back on. A single mode picked in the left bar always counts all of its own queues.
          </p>
          <div className="mt-1 grid grid-cols-1 gap-x-6 xl:grid-cols-2">
            {queues.map((q, _i, all) => {
              const shown = !hiddenQueues.has(q);
              const shownCount = all.filter((id) => !hiddenQueues.has(id)).length;
              return (
                <div
                  key={q}
                  className="flex items-center justify-between gap-4 border-b border-lol-border/40 py-1.5 transition-colors hover:bg-white/[0.02] last:border-b-0 xl:py-2"
                >
                  <p className="text-body text-lol-text">{QUEUE_LABELS[q] ?? queueLabel(q)}</p>
                  {/* Switching off the last one would empty every page */}
                  <Switch
                    checked={shown}
                    disabled={shown && shownCount === 1}
                    onChange={() => handleQueueToggle(q)}
                  />
                </div>
              );
            })}
          </div>
        </Section>
      )}
    </>
  );
}

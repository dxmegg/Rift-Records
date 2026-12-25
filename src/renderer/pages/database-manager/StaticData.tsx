import { useEffect, useMemo, useState } from "react";
import type { StaticDataState } from "../../../shared/api";
import type { StaticSet } from "../../../shared/static-data";
import { isActive } from "../../../shared/jobs";
import { JobPanel } from "../../components/jobs/JobPanel";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { TransferProgress } from "../../components/TransferProgress";
import { Button } from "../../components/settings/parts";
import { useJobs } from "../../hooks/useJobs";
import { formatNumber, formatTimeAgo } from "../../lib/format";
import { ManagerHeader } from "./Header";

// Database Manager: the champion, item, augment, rune, spell and queue data the views draw names
// and icons from, how old each copy is, and the ids stored games use that it does not know

const SETS: Record<StaticSet, { label: string; source: string }> = {
  champions: { label: "Champions", source: "Data Dragon" },
  items: { label: "Items", source: "CommunityDragon + Data Dragon" },
  augments: { label: "Augments", source: "CommunityDragon" },
  runes: { label: "Runes", source: "Data Dragon" },
  spells: { label: "Summoner spells", source: "CommunityDragon" },
  queues: { label: "Queues", source: "CommunityDragon + built in" },
};

function version(id: StaticSet, championVersion: string): string {
  return id === "champions" || id === "runes" ? championVersion : "latest";
}

function downloaded(savedAt: number | null): string {
  if (savedAt === null) return "never";
  if (savedAt === 0) return "refresh failed, old copy in use";
  return formatTimeAgo(savedAt);
}

export default function StaticData() {
  const { jobs, now } = useJobs();
  const [state, setState] = useState<StaticDataState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const job = useMemo(() => jobs.filter((j) => j.kind === "static").at(-1) ?? null, [jobs]);
  const running = job !== null && isActive(job);
  const lastEnded = job && !running ? job.id : null;

  useEffect(() => {
    let mounted = true;
    window.api
      .getStaticDataState()
      .then((next) => {
        if (!mounted) return;
        setState(next);
        setError(null);
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      mounted = false;
    };
  }, [lastEnded, attempt]);

  const refresh = async () => {
    setMessage(null);
    try {
      const result = await window.api.refreshStaticData();
      if (!result.ok) setMessage(`Busy: ${result.message}`);
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const unknownTotal = state?.sets.reduce((sum, set) => sum + set.unknown.length, 0) ?? 0;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Static data" />
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={running} onClick={() => void refresh()}>
          Refresh static data
        </Button>
        <span className="text-body text-fg-muted">
          Downloads every set again; offline, the old copies stay. Nothing in the database changes.
        </span>
        {message && <span className="text-body text-brand-loss">{message}</span>}
      </div>
      {job && <JobPanel job={job} now={now} />}

      {error ? (
        <ReadError
          text={`Could not read the static data: ${error}`}
          onRetry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : state === null ? (
        <TransferProgress label="Loading" percent={null} />
      ) : (
        <>
          <Panel className="overflow-x-auto p-0">
            <table className="w-full min-w-[640px] text-left text-body">
              <thead className="text-label uppercase tracking-wider text-fg-muted">
                <tr>
                  {["Set", "Source", "Version", "Downloaded", "Entries", "Unknown ids"].map(
                    (head) => (
                      <th
                        key={head}
                        className={`whitespace-nowrap px-3 py-2 font-semibold ${head === "Entries" || head === "Unknown ids" ? "text-right" : ""}`}
                      >
                        {head}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums text-fg">
                {state.sets.map((set) => (
                  <tr key={set.id} className="border-t border-line/40">
                    <td className="px-3 py-1.5 font-sans font-semibold">{SETS[set.id].label}</td>
                    <td className="px-3 py-1.5 font-sans text-fg-muted">{SETS[set.id].source}</td>
                    <td className="px-3 py-1.5">{version(set.id, state.championVersion)}</td>
                    <td className={`px-3 py-1.5 ${set.savedAt === 0 ? "text-brand-loss" : ""}`}>
                      {downloaded(set.savedAt)}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {set.entries === null ? "–" : formatNumber(set.entries)}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {set.unknown.length ? formatNumber(set.unknown.length) : "none"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <Panel className="space-y-3">
            <div className="font-display text-title font-bold text-fg">Unknown ids</div>
            <p className="text-body text-fg-muted">
              Ids stored games use that the current data does not know: those games show a number
              instead of a name or icon. Items and augments removed from the game since are listed
              too.
            </p>
            {unknownTotal === 0 ? (
              <p className="text-body text-fg">Every id is known.</p>
            ) : (
              state.sets
                .filter((set) => set.unknown.length > 0)
                .map((set) => (
                  <div key={set.id} className="space-y-1">
                    <div className="text-label font-semibold uppercase tracking-wider text-fg-muted">
                      {SETS[set.id].label} · {set.unknown.length}
                    </div>
                    <div className="flex max-h-[160px] flex-wrap gap-1.5 overflow-y-auto text-caption">
                      {[...set.unknown]
                        .sort((a, b) => b.games - a.games)
                        .map((u) => (
                          <span
                            key={u.id}
                            className="rounded-tile border border-line/60 px-2 py-0.5 font-mono tabular-nums text-fg"
                          >
                            {u.id} · {formatNumber(u.games)} {u.games === 1 ? "game" : "games"}
                          </span>
                        ))}
                    </div>
                  </div>
                ))
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

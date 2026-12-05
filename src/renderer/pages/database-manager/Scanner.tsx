import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type {
  AccountListItem,
  MissingDataCheck,
  MissingDataScan,
  ScanGroup,
  ScanMode,
  ScanSeverity,
} from "../../../shared/api";
import { isActive } from "../../../shared/jobs";
import {
  QUEUE_GROUP_ARENA,
  QUEUE_SCOPE_ARAM,
  QUEUE_SCOPE_ARENA,
  QUEUE_SCOPE_MAYHEM,
  QUEUE_SCOPE_NORMAL,
  QUEUE_SCOPE_RANKED,
  QUEUE_SCOPE_REST,
} from "../../../shared/queues";
import { scanDelta } from "../../../shared/scan";
import { Checkbox } from "@/components/ui/checkbox";
import ChampionIcon from "../../components/ChampionIcon";
import { EmptyState } from "../../components/EmptyState";
import { FilterChip } from "../../components/FilterChip";
import { JobPanel } from "../../components/jobs/JobPanel";
import { Panel } from "../../components/Panel";
import QueueSelect, { queueLabel } from "../../components/QueueSelect";
import StatCard from "../../components/StatCard";
import { AccountPicker } from "../../components/settings/BulkDownload";
import { Button } from "../../components/settings/parts";
import { getAccountsWithData } from "../../hooks/useChampions";
import { useActiveAccount } from "../../hooks/useActiveAccount";
import { useJobs } from "../../hooks/useJobs";
import { ALL_ACCOUNTS_SENTINEL } from "../../lib/accountsEvent";
import { formatDate, formatFullDate, formatNumber, formatTimeAgo } from "../../lib/format";
import { useScopedQueue } from "../../lib/historyScope";
import { DOWNLOADER_PATH, downloaderLink } from "../../lib/downloaderLink";
import { getLastScan, type ScanAccounts, setLastScan } from "../../lib/lastScan";
import { REPAIR_FOR } from "../../../shared/repair-plan";
import { ByQueue } from "./ByQueue";
import { ManagerHeader } from "./Header";
import { RepairPlanPanel } from "./RepairPlanPanel";

// Database Manager: which stored games lack data the app shows, or hold data that disagrees with
// itself. Picked findings get a repair plan, which runs only after the backup question.

const percent = (part: number, whole: number) =>
  whole === 0 ? "–" : `${Math.round((part / whole) * 100)}%`;

const GROUPS: { id: ScanGroup; title: string; hint: string }[] = [
  { id: "completeness", title: "Completeness", hint: "Data a game should have and does not" },
  { id: "consistency", title: "Consistency", hint: "Stored data that disagrees with itself" },
  { id: "views", title: "Shown in the app", hint: "Names, scores and filters the views rely on" },
  { id: "accounts", title: "Accounts", hint: "Saved accounts rather than games" },
  { id: "file", title: "Database file", hint: "SQLite's own checks of the file" },
];

const SEVERITY: Record<ScanSeverity, { label: string; className: string; rank: number }> = {
  high: { label: "High", className: "text-lol-loss-text", rank: 0 },
  medium: { label: "Medium", className: "text-lol-gold", rank: 1 },
  low: { label: "Low", className: "text-lol-text", rank: 2 },
};

// The mode scopes are negative ids, not queues
const SCOPE_LABELS: Record<number, string> = {
  [QUEUE_SCOPE_MAYHEM]: "Mayhem",
  [QUEUE_SCOPE_REST]: "all but Mayhem",
  [QUEUE_SCOPE_RANKED]: "Ranked",
  [QUEUE_SCOPE_NORMAL]: "Normal",
  [QUEUE_SCOPE_ARAM]: "ARAM",
  [QUEUE_SCOPE_ARENA]: "Arena",
  [QUEUE_GROUP_ARENA]: "Arena",
};

const scopeQueueLabel = (queue: number | undefined) =>
  queue === undefined ? "all queues" : (SCOPE_LABELS[queue] ?? queueLabel(queue));

export const inspectorPath = (gameId: number) => `/wip/database-manager/game/${gameId}`;

function CheckRow({
  check,
  busy,
  onRecheck,
  initiallyOpen,
  selected,
  onSelect,
}: {
  check: MissingDataCheck;
  busy: boolean;
  onRecheck: () => void;
  initiallyOpen: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [copied, setCopied] = useState<string | null>(null);
  const navigate = useNavigate();
  // Checks a download can fix; a local rebuild falls back to one for games without stored data
  const downloadable = ["download", "rebuild-local"].includes(REPAIR_FOR[check.id] ?? "none");
  const [fixNote, setFixNote] = useState<string | null>(null);
  const fixWithDownloader = async () => {
    setFixNote(null);
    try {
      // Every game of the check, not only the newest shown, worked out in the main process
      const result = await window.api.repairPlan([check.id]);
      if (!result.ok) return setFixNote(result.message);
      const games = result.plan.find((action) => action.id === "download")?.games ?? [];
      if (games.length === 0) {
        return setFixNote("Nothing to download: these games can be rebuilt from stored data.");
      }
      void navigate(DOWNLOADER_PATH, downloaderLink(games, "the scanner"));
    } catch (err: unknown) {
      setFixNote(
        `Could not plan the download: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };
  const empty = check.missing === 0;
  const unit = check.unit;
  const copy = async () => {
    try {
      await window.api.copyText(check.games.map((game) => game.gameId).join("\n"));
      setCopied("Copied.");
    } catch (err: unknown) {
      setCopied(`Could not copy: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  return (
    <Fragment>
      <tr
        className={`border-t border-white/[0.05] ${empty ? "text-fg-subtle" : "cursor-pointer text-lol-text-bright hover:bg-white/[0.03]"}`}
        onClick={empty ? undefined : () => setOpen((value) => !value)}
      >
        <td className="w-6 px-2 py-2" onClick={(event) => event.stopPropagation()}>
          {!empty && (
            <Checkbox
              aria-label={`Pick ${check.label} for the repair plan`}
              checked={selected}
              onCheckedChange={(state) => onSelect(state === true)}
            />
          )}
        </td>
        <td className="whitespace-nowrap px-2 py-2 font-semibold">
          {!empty && <span className="mr-1.5 inline-block w-3">{open ? "▾" : "▸"}</span>}
          {check.label}
        </td>
        <td
          className={`whitespace-nowrap px-2 py-2 text-caption font-semibold ${empty ? "" : SEVERITY[check.severity].className}`}
        >
          {SEVERITY[check.severity].label}
        </td>
        <td className="px-2 py-2 text-lol-text" title={check.text}>
          {check.text}
        </td>
        <td
          className={`whitespace-nowrap px-2 py-2 text-right font-mono tabular-nums ${empty ? "" : "font-bold text-lol-loss-text"}`}
          title={`${check.missing} of ${check.expected} ${unit} the check applies to`}
        >
          {formatNumber(check.missing)} / {formatNumber(check.expected)}
        </td>
        <td className="whitespace-nowrap px-2 py-2 text-right font-mono tabular-nums">
          {percent(check.missing, check.expected)}
        </td>
        <td className="whitespace-nowrap px-2 py-2 text-right">
          <Button
            variant="subtle"
            disabled={busy}
            title="Run only this check again"
            onClick={(event) => {
              event.stopPropagation();
              onRecheck();
            }}
          >
            Recheck
          </Button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="px-2 pb-3">
            <div className="space-y-2 rounded-tile border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="text-caption text-lol-text">
                <span className="font-semibold text-lol-text-bright">How to fix: </span>
                {check.fix ? `${check.fix}.` : "Nothing can bring it back."}
              </p>
              {downloadable && (
                <div className="flex flex-wrap items-center gap-2 text-caption text-lol-text">
                  <Button
                    variant="subtle"
                    title="Opens the downloader with these games (SGP single, refresh); you start it there"
                    onClick={() => void fixWithDownloader()}
                  >
                    Fix with downloader
                  </Button>
                  {fixNote && <span>{fixNote}</span>}
                </div>
              )}
              {check.games.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-lol-text">
                    <span>
                      {check.games.length < check.missing
                        ? `Newest ${check.games.length} of ${check.missing} games`
                        : `${check.missing} ${check.missing === 1 ? "game" : "games"}`}
                    </span>
                    <span className="flex items-center gap-2">
                      {copied && <span>{copied}</span>}
                      <Button variant="subtle" onClick={() => void copy()}>
                        Copy IDs
                      </Button>
                    </span>
                  </div>
                  <div className="max-h-[320px] overflow-auto">
                    <table className="w-full text-left text-body">
                      <tbody>
                        {check.games.map((game) => (
                          <tr key={game.gameId} className="border-t border-white/[0.04]">
                            <td className="w-8 py-1">
                              {game.championId !== null && (
                                <ChampionIcon championId={game.championId} size={22} />
                              )}
                            </td>
                            <td className="whitespace-nowrap py-1 pr-3 font-mono tabular-nums text-lol-text-bright">
                              {game.gameId}
                            </td>
                            <td className="max-w-[180px] truncate py-1 pr-3 text-lol-text">
                              {queueLabel(game.queueId)}
                            </td>
                            <td
                              className="max-w-[200px] truncate py-1 pr-3 text-lol-text"
                              title={game.account ?? undefined}
                            >
                              {game.account ?? "–"}
                            </td>
                            <td
                              className="whitespace-nowrap py-1 pr-3 font-mono tabular-nums text-lol-text"
                              title={formatFullDate(game.createdAt)}
                            >
                              {formatDate(game.createdAt)}
                            </td>
                            {game.detail !== undefined && (
                              <td
                                className="max-w-[260px] truncate py-1 pr-3 text-lol-text"
                                title={game.detail}
                              >
                                {game.detail}
                              </td>
                            )}
                            <td className="whitespace-nowrap py-1 text-right">
                              <Link
                                to={`/match/${game.gameId}`}
                                className="mr-3 text-lol-text hover:text-lol-text-bright"
                              >
                                Match
                              </Link>
                              <Link
                                to={inspectorPath(game.gameId)}
                                className="text-lol-text hover:text-lol-text-bright"
                              >
                                Inspect
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function Summary({ scan }: { scan: MissingDataScan }) {
  const withGaps = scan.checks.filter((check) => check.missing > 0);
  const worst = [...withGaps].sort(
    (a, b) => SEVERITY[a.severity].rank - SEVERITY[b.severity].rank || b.missing - a.missing,
  )[0];
  const delta = scan.previous
    ? scanDelta(
        scan.previous.missing,
        Object.fromEntries(scan.checks.map((check) => [check.id, check.missing])),
      )
    : null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Games scanned"
        value={formatNumber(scan.games)}
        subtext={`in ${scan.tookMs} ms`}
      />
      <StatCard
        label="Checks with gaps"
        value={`${withGaps.length} of ${scan.checks.length}`}
        accent={withGaps.length === 0 ? "win" : undefined}
      />
      <StatCard
        label="Most serious"
        value={worst ? worst.label : "Nothing"}
        subtext={
          worst
            ? `${SEVERITY[worst.severity].label} · ${formatNumber(worst.missing)} of ${formatNumber(worst.expected)}`
            : "every check passed"
        }
      />
      <StatCard
        label="Since the last scan"
        value={delta ? `+${formatNumber(delta.added)} / −${formatNumber(delta.fixed)}` : "–"}
        subtext={
          delta && scan.previous
            ? `new / fixed gaps · last scan ${formatTimeAgo(scan.previous.at)}`
            : "no earlier scan of this choice"
        }
      />
    </div>
  );
}

export default function Scanner() {
  const [activeAccount] = useActiveAccount();
  const { jobs, now } = useJobs();
  const [accounts, setAccounts] = useState<AccountListItem[]>([]);
  const [accountChoice, setAccountChoice] = useState<ScanAccounts>(
    () => getLastScan()?.accounts ?? "account",
  );
  const [picked, setPicked] = useState<string[] | null>(() => getLastScan()?.picked ?? null);
  // A link from another tool (Verify in the downloader) names one check to run right away
  const [params, setParams] = useSearchParams();
  const [linkedCheck, setLinkedCheck] = useState<string | null>(null);
  const [localQueue, setLocalQueue] = useState<number | undefined>(() => getLastScan()?.queue);
  const queue = useScopedQueue(localQueue);
  const [last, setLast] = useState(getLastScan);
  const scan = last?.scan ?? null;
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Findings picked for the repair plan, and the ones the open plan was made for
  const [selected, setSelected] = useState<string[]>([]);
  const [planned, setPlanned] = useState<string[] | null>(null);
  const [view, setView] = useState<"check" | "queue">("check");
  const scanJob = useMemo(() => jobs.filter((job) => job.kind === "scan").at(-1) ?? null, [jobs]);

  useEffect(() => {
    let cancelled = false;
    getAccountsWithData()
      .then((list) => {
        if (!cancelled) setAccounts(list);
      })
      // Only the account's name is lost; the scan itself does not need the list
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const hasActive = activeAccount !== ALL_ACCOUNTS_SENTINEL;
  const choice = accountChoice === "account" && !hasActive ? "all" : accountChoice;
  const noPick = choice === "picked" && !picked?.length;
  const active = accounts.find((account) => account.puuid === activeAccount);
  const activeName = active?.gameName
    ? `${active.gameName}${active.tagLine ? `#${active.tagLine}` : ""}`
    : "Selected account";
  const accountsName = {
    account: activeName,
    all: "all accounts",
    picked: `${picked?.length ?? 0} picked ${picked?.length === 1 ? "account" : "accounts"}`,
    everything: "everything stored",
  }[choice];
  const scopeName = `${accountsName} · ${scopeQueueLabel(queue)}`;

  // recheck: one check run again on the choice of the scan it updates, whatever the page shows
  // now; without it, `only` is a new scan of that one check on the page's choice. linkedQueue: a
  // cell of the By queue view, scanned over every stored game like the count it came from
  const run = async (
    only?: string,
    recheck = true,
    mode: ScanMode = "quick",
    linkedQueue?: number,
  ) => {
    setScanning(true);
    setError(null);
    try {
      const request =
        linkedQueue !== undefined
          ? { puuid: null, everything: true, queue: linkedQueue }
          : only && recheck && last
            ? last.request
            : {
                puuid: choice === "account" ? activeAccount : null,
                puuids: choice === "picked" ? (picked ?? undefined) : undefined,
                everything: choice === "everything" || undefined,
                queue,
              };
      // A recheck of one check is always a quick one
      const result = await window.api.scanMissingData({
        ...request,
        only,
        mode: only ? "quick" : mode,
      });
      if (!result.ok) {
        if (result.reason !== "stopped") setError(result.message);
        return;
      }
      if (only && recheck && last) {
        // One check run again: the rest of the last scan stays as it was
        const checks = last.scan.checks.map(
          (check) => result.scan.checks.find((fresh) => fresh.id === check.id) ?? check,
        );
        const next = { ...last, scan: { ...last.scan, checks } };
        setLastScan(next);
        setLast(next);
        return;
      }
      const next = {
        scan: result.scan,
        accounts: linkedQueue !== undefined ? ("everything" as const) : choice,
        picked,
        queue: linkedQueue ?? localQueue,
        scope:
          linkedQueue !== undefined
            ? `everything stored · ${scopeQueueLabel(linkedQueue)}`
            : mode === "quick"
              ? scopeName
              : `${scopeName} · ${mode === "deep" ? "deep" : "full file check"}`,
        request,
      };
      setLastScan(next);
      setLast(next);
      // A new scan: picks and plan belonged to the old one
      setSelected([]);
      setPlanned(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  const linked = params.get("check");
  const linkedQueue = params.get("queue");
  useEffect(() => {
    if (!linked) return;
    // Once: the address is cleared so going back or a recheck does not run it again
    setParams({}, { replace: true });
    setLinkedCheck(linked);
    const queueId = linkedQueue === null ? NaN : Number(linkedQueue);
    if (Number.isInteger(queueId)) {
      setView("check");
      setAccountChoice("everything");
      setLocalQueue(queueId);
      void run(linked, false, "quick", queueId);
    } else {
      void run(linked, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs for a new link only
  }, [linked]);

  const ACCOUNT_CHIPS: { id: ScanAccounts; label: string; hint?: string }[] = [
    { id: "account", label: hasActive ? activeName : "Selected account" },
    { id: "all", label: "All accounts", hint: "Every account shown in the app" },
    { id: "picked", label: "Picked accounts" },
    {
      id: "everything",
      label: "Everything",
      hint: "Every stored game, with the hidden queues and the games of accounts no longer shown",
    },
  ];

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Database Scanner" />
      <p className="text-body text-lol-text">
        Finds stored games that lack data the app shows or disagree with themselves.
      </p>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {ACCOUNT_CHIPS.map(({ id, label, hint }) => (
            <FilterChip
              key={id}
              active={choice === id}
              disabled={scanning || (id === "account" && !hasActive)}
              title={id === "account" && !hasActive ? "Pick an account in the top bar first" : hint}
              onClick={() => setAccountChoice(id)}
            >
              {label}
            </FilterChip>
          ))}
          <QueueSelect value={localQueue} onChange={setLocalQueue} />
          <Button
            disabled={scanning || noPick}
            title={noPick ? "Pick the accounts first" : undefined}
            onClick={() => void run()}
          >
            {scanning ? "Scanning…" : "Scan"}
          </Button>
          <Button
            variant="subtle"
            disabled={scanning || noPick}
            title={
              noPick
                ? "Pick the accounts first"
                : "Also reads every stored game and compares it with its rows, then checks the database file. Takes minutes."
            }
            onClick={() => void run(undefined, true, "deep")}
          >
            Deep scan
          </Button>
          <Button
            variant="subtle"
            disabled={scanning}
            title="SQLite's full integrity check of the whole database file, alone. May take minutes."
            onClick={() => void run(undefined, true, "integrity")}
          >
            Full file check
          </Button>
        </div>
        {choice === "picked" && (
          <div className="flex flex-wrap items-center gap-2">
            <AccountPicker
              label="Pick accounts…"
              confirmVerb="Use"
              disabled={scanning}
              onConfirm={setPicked}
            />
            <span className="text-caption text-lol-text">
              {picked?.length
                ? `${picked.length} ${picked.length === 1 ? "account" : "accounts"} picked`
                : "No accounts picked yet"}
            </span>
          </div>
        )}
        <p className="text-caption text-lol-text">
          Counts stored games that lack data the app shows or hold data that disagrees with itself.
          Each check only counts the games that should have it (no timeline is expected from custom
          Mayhem, no bans from ARAM). The mode in the top bar and the hidden queues apply as in
          every view; Everything also takes in the hidden queues. The scan changes nothing; a repair
          plan writes only after Repair and the backup question.
        </p>
      </Panel>

      {scanJob && isActive(scanJob) && <JobPanel job={scanJob} now={now} />}

      <div className="flex flex-wrap items-center gap-2">
        <FilterChip active={view === "check"} onClick={() => setView("check")}>
          By check
        </FilterChip>
        <FilterChip
          active={view === "queue"}
          title="Which data each queue's games have, over every stored game"
          onClick={() => setView("queue")}
        >
          By queue
        </FilterChip>
      </div>

      {view === "queue" ? (
        <ByQueue
          busy={scanning || (scanJob !== null && isActive(scanJob))}
          onOpen={(check, queueId) => setParams({ check, queue: String(queueId) })}
        />
      ) : error ? (
        <EmptyState
          variant="roomy"
          text={`The scan failed: ${error}`}
          className="text-lol-loss-text"
        />
      ) : !scan ? (
        !scanning && <EmptyState variant="roomy" text="Run a scan to see what is missing." />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-title font-bold text-lol-text-bright">
              Last scan: {last?.scope}
            </h2>
            <span className="text-caption text-lol-text">{formatTimeAgo(scan.at)}</span>
          </div>
          {scan.games === 0 ? (
            <EmptyState variant="roomy" text="No stored games in this scope." />
          ) : (
            <>
              <Summary scan={scan} />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="subtle"
                  disabled={scanning}
                  onClick={() =>
                    setSelected(
                      scan.checks.filter((check) => check.missing > 0).map((check) => check.id),
                    )
                  }
                >
                  Select all with gaps
                </Button>
                <Button
                  variant="subtle"
                  disabled={selected.length === 0}
                  onClick={() => setSelected([])}
                >
                  Clear
                </Button>
                <Button
                  disabled={scanning || selected.length === 0}
                  title={
                    selected.length === 0
                      ? "Pick findings with the boxes on the left first"
                      : "Shows what would be repaired, and how, before anything changes"
                  }
                  onClick={() => setPlanned([...selected])}
                >
                  Plan repair ({selected.length} {selected.length === 1 ? "finding" : "findings"})
                </Button>
              </div>
              {planned && <RepairPlanPanel checks={planned} onClose={() => setPlanned(null)} />}
              {GROUPS.map((group) => {
                const checks = scan.checks.filter((check) => check.group === group.id);
                if (checks.length === 0) return null;
                return (
                  <Panel key={group.id} className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-title font-bold text-lol-text-bright">
                        {group.title}
                      </h3>
                      <span className="text-caption text-lol-text">{group.hint}</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left text-body">
                        <thead className="text-label uppercase tracking-wider text-lol-text">
                          <tr>
                            <th className="w-6 px-2 py-1.5" />
                            <th className="px-2 py-1.5 font-semibold">Check</th>
                            <th className="px-2 py-1.5 font-semibold">Severity</th>
                            <th className="px-2 py-1.5 font-semibold">What it means</th>
                            <th className="px-2 py-1.5 text-right font-semibold">Found / of</th>
                            <th className="px-2 py-1.5 text-right font-semibold">%</th>
                            <th className="px-2 py-1.5" />
                          </tr>
                        </thead>
                        <tbody>
                          {checks.map((check) => (
                            <CheckRow
                              key={check.id}
                              check={check}
                              busy={scanning}
                              onRecheck={() => void run(check.id)}
                              initiallyOpen={check.id === linkedCheck}
                              selected={selected.includes(check.id)}
                              onSelect={(on) =>
                                setSelected((ids) =>
                                  on ? [...ids, check.id] : ids.filter((id) => id !== check.id),
                                )
                              }
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                );
              })}
            </>
          )}
        </>
      )}
    </div>
  );
}

import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { AccountListItem, MissingDataCheck, MissingDataScan } from "../../../shared/api";
import { EmptyState } from "../../components/EmptyState";
import { FilterChip } from "../../components/FilterChip";
import { Panel } from "../../components/Panel";
import { queueLabel } from "../../components/QueueSelect";
import { TransferProgress } from "../../components/TransferProgress";
import { Button } from "../../components/settings/parts";
import { getAccountsWithData } from "../../hooks/useChampions";
import { useActiveAccount } from "../../hooks/useActiveAccount";
import { ALL_ACCOUNTS_SENTINEL } from "../../lib/accountsEvent";
import { formatTimeAgo } from "../../lib/format";

// Dev tab: which stored games lack data the app shows. Read-only, nothing is fixed from here.

const percent = (part: number, whole: number) =>
  whole === 0 ? "–" : `${Math.round((part / whole) * 100)}%`;

function CheckRow({ check }: { check: MissingDataCheck }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const empty = check.missing === 0;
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
        className={`border-t border-white/[0.05] ${empty ? "text-lol-text/50" : "cursor-pointer text-lol-text-bright hover:bg-white/[0.03]"}`}
        onClick={empty ? undefined : () => setOpen((value) => !value)}
      >
        <td className="whitespace-nowrap px-2 py-2 font-semibold">
          {!empty && <span className="mr-1.5 inline-block w-3">{open ? "▾" : "▸"}</span>}
          {check.label}
        </td>
        <td className="px-2 py-2 text-lol-text" title={check.text}>
          {check.text}
        </td>
        <td
          className={`whitespace-nowrap px-2 py-2 text-right tabular-nums ${empty ? "" : "font-bold text-lol-loss"}`}
          title={`${check.missing} of ${check.expected} games that should have it`}
        >
          {check.missing} / {check.expected}
        </td>
        <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
          {percent(check.missing, check.expected)}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={4} className="px-2 pb-3">
            <div className="space-y-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-lol-text">
                <span>
                  {check.games.length < check.missing
                    ? `Newest ${check.games.length} of ${check.missing} games`
                    : `${check.missing} games`}
                </span>
                <span className="flex items-center gap-2">
                  {copied && <span>{copied}</span>}
                  <Button variant="subtle" onClick={() => void copy()}>
                    Copy IDs
                  </Button>
                </span>
              </div>
              <div className="grid max-h-[260px] grid-cols-1 gap-x-4 overflow-auto text-[12.5px] sm:grid-cols-2 xl:grid-cols-3">
                {check.games.map((game) => (
                  <Link
                    key={game.gameId}
                    to={`/match/${game.gameId}`}
                    className="flex min-w-0 gap-2 py-0.5 hover:text-lol-text-bright"
                    title={`${game.gameId} · ${queueLabel(game.queueId)} · ${new Date(game.createdAt).toLocaleString()}`}
                  >
                    <span className="shrink-0 tabular-nums text-lol-text-bright">
                      {game.gameId}
                    </span>
                    <span className="min-w-0 truncate text-lol-text">
                      {queueLabel(game.queueId)}
                    </span>
                    <span className="ml-auto shrink-0 tabular-nums text-lol-text">
                      {new Date(game.createdAt).toLocaleDateString()}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}

export default function WipScanner() {
  const [activeAccount] = useActiveAccount();
  const [accounts, setAccounts] = useState<AccountListItem[]>([]);
  const [allAccounts, setAllAccounts] = useState(false);
  const [scan, setScan] = useState<MissingDataScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
  const everyAccount = allAccounts || !hasActive;
  const active = accounts.find((account) => account.puuid === activeAccount);
  const activeName = active?.gameName
    ? `${active.gameName}${active.tagLine ? `#${active.tagLine}` : ""}`
    : "Selected account";

  const run = async () => {
    setScanning(true);
    setError(null);
    try {
      setScan(await window.api.scanMissingData(everyAccount ? null : activeAccount));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  };

  const gaps = scan?.checks.filter((check) => check.missing > 0).length ?? 0;

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <h1 className="font-display text-[28px] font-bold leading-none text-lol-text-bright">
        Database scanner
      </h1>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip
            active={!everyAccount}
            disabled={!hasActive || scanning}
            title={hasActive ? undefined : "Pick an account in the top bar first"}
            onClick={() => setAllAccounts(false)}
          >
            {hasActive ? activeName : "Selected account"}
          </FilterChip>
          <FilterChip
            active={everyAccount}
            disabled={scanning}
            onClick={() => setAllAccounts(true)}
          >
            All accounts
          </FilterChip>
          <Button disabled={scanning} onClick={() => void run()}>
            {scanning ? "Scanning…" : "Scan"}
          </Button>
        </div>
        <p className="text-[11.5px] text-lol-text">
          Counts stored games that lack data the app shows. Each check only counts the games that
          should have it (no timeline is expected from custom Mayhem, no bans from ARAM). Read-only:
          nothing is changed or downloaded.
        </p>
      </Panel>

      {error ? (
        <EmptyState variant="roomy" text={`The scan failed: ${error}`} className="text-lol-loss" />
      ) : scanning && !scan ? (
        <TransferProgress label="Scanning" percent={null} />
      ) : !scan ? (
        <EmptyState variant="roomy" text="Run a scan to see what is missing." />
      ) : (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-[16px] font-bold text-lol-text-bright">
              {gaps === 0
                ? "Nothing missing"
                : `${gaps} of ${scan.checks.length} checks found gaps`}
            </h2>
            <span className="text-[12px] text-lol-text">
              {scan.games} games scanned in {scan.tookMs} ms · {formatTimeAgo(scan.at)}
            </span>
          </div>
          {scan.games === 0 ? (
            <EmptyState text="No stored games for this choice." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[12.5px]">
                <thead className="text-[11px] uppercase tracking-wider text-lol-text">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">Data</th>
                    <th className="px-2 py-1.5 font-semibold">What it means</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Missing / games</th>
                    <th className="px-2 py-1.5 text-right font-semibold">%</th>
                  </tr>
                </thead>
                <tbody>
                  {scan.checks.map((check) => (
                    <CheckRow key={check.id} check={check} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

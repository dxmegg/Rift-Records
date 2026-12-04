import { useCallback, useEffect, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import type { BulkDownloadProgress } from "../../../shared/bulk-download";
import { bulkEtaMs, bulkPercent, isBulkDownloadActive } from "../../lib/bulk-download";
import { EmptyState } from "../EmptyState";
import { TransferProgress } from "../TransferProgress";
import { Checkbox } from "../ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { ActionRow, Button, formatDuration } from "./parts";

type SavedAccount = Awaited<ReturnType<typeof window.api.getSavedSummoners>>[number];

const START_ERRORS = {
  "no-accounts": "No account to download for.",
  "already-running": "A download is already running.",
} as const;

function accountLabel(account: SavedAccount): string {
  return account.game_name ? `${account.game_name}#${account.tag_line ?? ""}` : account.puuid;
}

export function AccountPicker({
  disabled,
  onConfirm,
  label = "Accounts",
  confirmVerb = "Download",
}: {
  disabled: boolean;
  onConfirm: (puuids: string[]) => void;
  label?: string;
  confirmVerb?: string;
}) {
  const [open, setOpen] = useState(false);
  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    void window.api
      .getSavedSummoners()
      .then((list) => setAccounts(list.filter((account) => account.games > 0)))
      .catch((err: unknown) => console.error("Failed to load saved accounts:", err));
  }, [open]);

  const toggle = (puuid: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(puuid);
      else next.delete(puuid);
      return next;
    });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="subtle" disabled={disabled} className="min-w-36">
          {label} <ChevronDownIcon className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2">
        <div className="flex gap-2">
          <Button
            variant="subtle"
            className="h-7 flex-1"
            onClick={() => setPicked(new Set(accounts.map((account) => account.puuid)))}
          >
            Select all
          </Button>
          <Button variant="subtle" className="h-7 flex-1" onClick={() => setPicked(new Set())}>
            Clear
          </Button>
        </div>
        <div className="max-h-64 space-y-0.5 overflow-y-auto pr-1">
          {accounts.length === 0 && <EmptyState text="No accounts with games yet." />}
          {accounts.map((account) => (
            <label
              key={account.puuid}
              className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-lol-text-bright hover:bg-white/[0.05]"
            >
              <Checkbox
                checked={picked.has(account.puuid)}
                onCheckedChange={(state) => toggle(account.puuid, state === true)}
              />
              <span className="min-w-0 flex-1 truncate">{accountLabel(account)}</span>
              <span className="shrink-0 tabular-nums text-lol-text">{account.games} games</span>
            </label>
          ))}
        </div>
        <Button
          className="w-full"
          disabled={picked.size === 0}
          onClick={() => {
            setOpen(false);
            onConfirm([...picked]);
          }}
        >
          {confirmVerb} {picked.size} {picked.size === 1 ? "account" : "accounts"}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function DownloadBody({ progress, now }: { progress: BulkDownloadProgress; now: number }) {
  const mb = (progress.bytes / 1024 / 1024).toFixed(0);
  if (progress.phase === "error") {
    return <EmptyState variant="roomy" text={progress.error ?? "The download failed."} />;
  }
  if (progress.phase === "done") {
    if (progress.gamesTotal === 0 && !progress.cancelled) {
      return <EmptyState variant="roomy" text="Nothing to download: every game is complete." />;
    }
    return (
      <div className="space-y-1 text-[13px] text-lol-text">
        <p className="text-lol-text-bright">
          {progress.cancelled ? "Cancelled. " : ""}
          {progress.gamesDone} of {progress.gamesTotal} games updated ({mb} MB).
        </p>
        {progress.gamesMissing > 0 && (
          <p>
            {progress.gamesMissing} stored games are not on the service's list for their account and
            stay as they are.
          </p>
        )}
      </div>
    );
  }
  const waitSeconds =
    progress.waitUntil === null ? null : Math.max(0, Math.ceil((progress.waitUntil - now) / 1000));
  const eta = bulkEtaMs(progress, now);
  const account =
    progress.accountCount > 1
      ? `${progress.account} (${progress.accountIndex || 1}/${progress.accountCount})`
      : progress.account;
  return (
    <TransferProgress
      label={progress.phase === "preparing" ? "Checking what is missing" : "Downloading"}
      percent={bulkPercent(progress)}
      detail={
        waitSeconds !== null
          ? `Waiting ${waitSeconds}s for Riot's rate limit`
          : progress.phase === "preparing"
            ? (account ?? "Connecting to Riot")
            : `${account}: games ${progress.rangeFrom}–${progress.rangeTo} of ${progress.listTotal}`
      }
      aside={
        progress.phase === "preparing"
          ? undefined
          : `${progress.gamesDone} / ${progress.gamesTotal} games · ${mb} MB${
              eta === null ? "" : ` · about ${formatDuration(eta)} left`
            }`
      }
    />
  );
}

export function BulkDownloadRow({ disabled }: { disabled: boolean }) {
  const [progress, setProgress] = useState<BulkDownloadProgress | null>(null);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const active = isBulkDownloadActive(progress);

  useEffect(() => {
    let mounted = true;
    void window.api.getBulkDownloadStatus().then((current) => {
      if (!mounted || !isBulkDownloadActive(current)) return;
      setProgress(current);
      setOpen(true);
    });
    const off = window.api.onBulkDownloadProgress((current) => {
      if (mounted) setProgress(current);
    });
    return () => {
      mounted = false;
      off();
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [active]);

  const start = useCallback(async (puuids: string[]) => {
    setMessage(null);
    setLastRun(puuids);
    const result = await window.api.startBulkDownload(puuids);
    if (result.started) {
      setProgress(null);
      setOpen(true);
    } else if (result.reason !== "cancelled") {
      setMessage(START_ERRORS[result.reason]);
    }
  }, []);

  const startCurrent = useCallback(async () => {
    const puuid = await window.api.getCurrentPuuid();
    if (!puuid) {
      setMessage("Log in to League first to download for the current account.");
      return;
    }
    await start([puuid]);
  }, [start]);

  return (
    <>
      <ActionRow
        name="Download full data"
        description="Fetch challenges, pings and the whole timeline for stored games of any mode."
      >
        <Button variant="subtle" onClick={() => void startCurrent()} disabled={disabled || active}>
          This account
        </Button>
        <AccountPicker disabled={disabled || active} onConfirm={(puuids) => void start(puuids)} />
      </ActionRow>
      {message && <p className="text-[12.5px] text-lol-text">{message}</p>}
      <Dialog open={open} onOpenChange={(next) => !next && !active && setOpen(false)}>
        <DialogContent onInteractOutside={(event) => event.preventDefault()}>
          <DialogTitle>Download full data</DialogTitle>
          <DialogDescription>
            Adds what the League client leaves out. Games already complete are skipped.
          </DialogDescription>
          {progress ? (
            <DownloadBody progress={progress} now={now} />
          ) : (
            <TransferProgress label="Starting" percent={null} />
          )}
          <DialogFooter>
            {active || progress === null ? (
              <Button variant="destructive" onClick={() => void window.api.stopBulkDownload()}>
                Cancel
              </Button>
            ) : (
              <>
                {progress.phase === "error" && (
                  <Button variant="primary" onClick={() => void start(lastRun)}>
                    Try again
                  </Button>
                )}
                <Button variant="subtle" onClick={() => setOpen(false)}>
                  Close
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

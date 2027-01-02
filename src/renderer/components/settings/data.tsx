import { useState, useEffect, useCallback } from "react";
import { formatNumber } from "../../lib/format";
import { Link } from "react-router-dom";
import {
  type ExportProgress,
  type ImportProgress,
  type StorageInfo,
  type StorageResult,
} from "../../../shared/api";
import type { useActiveMode } from "../../hooks/useActiveMode";
import { TransferProgress } from "../TransferProgress";
import { ActionRow, Button, Section, Switch, formatDuration } from "./parts";
import { notify } from "../../lib/notifications";

const EXPORT_PROGRESS_LABELS: Record<ExportProgress["phase"], string> = {
  games: "games scanned",
  challenges: "players' challenge counters written",
  telemetry: "players' telemetry rows written",
  "timeline-status": "timeline statuses written",
  "timeline-frames": "timeline frames written",
  "timeline-events": "timeline events written",
  done: "done",
};

const IMPORT_PROGRESS_LABELS: Record<ImportProgress["phase"], string> = {
  reading: "lines read",
  games: "games imported",
  "timeline-status": "timeline statuses imported",
  "timeline-frames": "timeline frames imported",
  "timeline-events": "timeline events imported",
  finishing: "lines read",
  done: "done",
};

// Where the database and its backups are kept. Both pickers are native dialogs opened by main.
function StorageFolders() {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => void window.api.getStorageInfo().then(setInfo), []);
  useEffect(load, [load]);

  const run = async (change: () => Promise<StorageResult>) => {
    setBusy(true);
    setMessage("Working, this can take a few minutes for large files...");
    const result = await change();
    setMessage(result.status === "error" ? `Error: ${result.message}` : (result.message ?? null));
    setBusy(false);
    load();
  };

  return (
    <Section title="Folders">
      <ActionRow name="Database" description={<span className="break-all">{info?.dbDir}</span>}>
        <Button variant="neutral" onClick={() => void window.api.openDbFolder()}>
          Open
        </Button>
        {info && !info.dbIsDefault && (
          <Button
            variant="neutral"
            disabled={busy}
            onClick={() => run(() => window.api.changeDbFolder(true))}
          >
            Use default
          </Button>
        )}
        <Button
          variant="neutral"
          disabled={busy}
          onClick={() => run(() => window.api.changeDbFolder(false))}
        >
          Change
        </Button>
      </ActionRow>
      <ActionRow name="Backups" description={<span className="break-all">{info?.backupDir}</span>}>
        {info && !info.backupIsDefault && (
          <Button
            variant="neutral"
            disabled={busy}
            onClick={() => run(() => window.api.changeBackupFolder(true))}
          >
            Use default
          </Button>
        )}
        <Button
          variant="neutral"
          disabled={busy}
          onClick={() => run(() => window.api.changeBackupFolder(false))}
        >
          Change
        </Button>
      </ActionRow>
      <p className="text-body text-lol-text">
        Backups inside the database folder are lost together with it. A folder on another drive is
        safer.
      </p>
      {message && <p className="text-body text-lol-text-bright">{message}</p>}
    </Section>
  );
}

export function useDataSettings() {
  const [autoBackup, setAutoBackup] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ message: string; error: boolean } | null>(
    null,
  );
  const [importStatus, setImportStatus] = useState<{ message: string; error: boolean } | null>(
    null,
  );
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [exportStartedAt, setExportStartedAt] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    window.api
      .getSetting("auto_backup")
      .then((backup) => {
        setAutoBackup(backup !== "false");
        setLoaded(true);
      })
      .catch((err: unknown) => {
        console.error("Could not load the settings:", err);
        setFailed(true);
      });
  }, []);

  useEffect(() => {
    const offExport = window.api.onExportProgress((progress) => {
      setExportStartedAt((startedAt) => startedAt ?? Date.now());
      setExportProgress(progress);
    });
    const offImport = window.api.onImportProgress((progress) => {
      setImportProgress(progress);
    });
    return () => {
      offExport();
      offImport();
    };
  }, []);

  useEffect(() => {
    if (!exportStatus) return;
    const timer = window.setTimeout(() => setExportStatus(null), 8_000);
    return () => window.clearTimeout(timer);
  }, [exportStatus]);

  useEffect(() => {
    if (!importStatus) return;
    const timer = window.setTimeout(() => setImportStatus(null), 8_000);
    return () => window.clearTimeout(timer);
  }, [importStatus]);

  const handleAutoBackupToggle = useCallback(async () => {
    const next = !autoBackup;
    setAutoBackup(next);
    await window.api.setSetting("auto_backup", String(next));
  }, [autoBackup]);

  const handleExportData = useCallback(async () => {
    setExporting(true);
    setExportStatus(null);
    setExportProgress(null);
    setExportStartedAt(null);
    try {
      const result = await window.api.exportData();
      if (result.success) {
        const filename = result.path?.split(/[\\/]/).pop() ?? "backup.json";
        const left = result.skipped
          ? `. ${result.skipped} games with unreadable data were left out`
          : "";
        const message = `Exported ${result.games ?? 0} games to ${filename}${left}`;
        setExportStatus({ message, error: false });
        notify({ icon: "transfer", title: "Export finished", description: message });
      } else if (result.error) {
        setExportStatus({ message: result.error, error: true });
        notify({ icon: "transfer", title: "Export failed", description: result.error });
      }
    } catch (err: unknown) {
      setExportStatus({
        message: err instanceof Error ? err.message : String(err),
        error: true,
      });
    } finally {
      setExporting(false);
    }
  }, []);

  const handleImportData = useCallback(async () => {
    setImporting(true);
    setImportStatus(null);
    setImportProgress(null);
    try {
      const result = await window.api.importData();
      if (result.success) {
        const imported = result.imported ?? 0;
        const total = result.total ?? 0;
        const skipped = result.skipped ?? 0;
        const summary =
          skipped === 0 && imported > 0
            ? `Imported ${imported} games`
            : imported === 0 && total > 0
              ? `All ${total} games were already in the database or deleted here`
              : `Imported ${imported} new games (${skipped} already present or deleted here)`;
        const skippedTimelines = result.skippedTimelines ?? 0;
        const message = skippedTimelines
          ? `${summary}. Kept the saved timelines for ${skippedTimelines} ${skippedTimelines === 1 ? "game" : "games"} because the backup did not contain complete replacements.`
          : summary;
        setImportStatus({ message, error: false });
        notify({ icon: "transfer", title: "Import finished", description: message });
      } else if (result.error) {
        setImportStatus({ message: result.error, error: true });
        notify({ icon: "transfer", title: "Import failed", description: result.error });
      }
    } catch (err: unknown) {
      setImportStatus({
        message: err instanceof Error ? err.message : String(err),
        error: true,
      });
    } finally {
      setImporting(false);
    }
  }, []);

  return {
    loaded,
    failed,
    autoBackup,
    exportStatus,
    importStatus,
    exporting,
    importing,
    exportProgress,
    importProgress,
    exportStartedAt,
    handleAutoBackupToggle,
    handleExportData,
    handleImportData,
  };
}

export function DataSections({
  settings,
  mode,
}: {
  settings: ReturnType<typeof useDataSettings>;
  mode: ReturnType<typeof useActiveMode>[0];
}) {
  const {
    autoBackup,
    exportStatus,
    importStatus,
    exporting,
    importing,
    exportProgress,
    importProgress,
    exportStartedAt,
    handleAutoBackupToggle,
    handleExportData,
    handleImportData,
  } = settings;

  return (
    <>
      <Section title="Data Management">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-card border border-lol-border/50 bg-black/25 px-4 py-3 text-caption transition-colors hover:border-lol-crimson/40">
            <div>
              <p className="text-title font-semibold text-lol-text-bright">
                {mode === "mayhem" ? "Export Mayhem games only" : "Export all games"}
              </p>
              <p className="text-body text-lol-text">
                {mode === "mayhem"
                  ? "Save Mayhem match data to a file for backup."
                  : "Save all match data to a file for backup, whichever mode is picked."}
              </p>
            </div>
            <Button
              variant="primary"
              type="button"
              onClick={handleExportData}
              disabled={exporting}
              className="shrink-0"
            >
              {exporting ? "Exporting…" : "Export"}
            </Button>
          </div>
          {exportStatus && (
            <p
              className={`text-caption ${exportStatus.error ? "text-lol-loss-text" : "text-lol-win"}`}
            >
              {exportStatus.message}
            </p>
          )}
          {exporting && exportProgress && (
            <TransferProgress
              label="Exporting"
              percent={exportProgress.percent}
              detail={`${formatNumber(exportProgress.current)}${
                exportProgress.total > 0 ? `/${formatNumber(exportProgress.total)}` : ""
              } ${EXPORT_PROGRESS_LABELS[exportProgress.phase]}`}
              aside={
                exportStartedAt && exportProgress.percent > 5 && exportProgress.percent < 100
                  ? `ETA: ${formatDuration(
                      ((Date.now() - exportStartedAt) / exportProgress.percent) *
                        (100 - exportProgress.percent),
                    )}`
                  : undefined
              }
            />
          )}

          <div className="flex items-center justify-between gap-4 rounded-card border border-lol-border/50 bg-black/25 px-4 py-3 text-caption transition-colors hover:border-lol-crimson/40">
            <div>
              <p className="text-title font-semibold text-lol-text-bright">Import data</p>
              <p className="text-body text-lol-text">
                Load match data from a previously exported file.
              </p>
            </div>
            <Button
              variant="primary"
              type="button"
              onClick={handleImportData}
              disabled={importing}
              className="shrink-0"
            >
              {importing ? "Importing…" : "Import"}
            </Button>
          </div>
          {importStatus && (
            <p
              className={`text-caption ${importStatus.error ? "text-lol-loss-text" : "text-lol-win"}`}
            >
              {importStatus.message}
            </p>
          )}
          {importing && importProgress && (
            <TransferProgress
              label="Importing"
              percent={importProgress.percent}
              detail={`${formatNumber(importProgress.current)} ${
                IMPORT_PROGRESS_LABELS[importProgress.phase]
              }`}
            />
          )}
        </div>
      </Section>

      <StorageFolders />

      <Section
        title="Backups"
        action={
          <Link to="/tools/backups" className="text-body text-lol-crimson-bright hover:underline">
            Back up, restore, check or compare ›
          </Link>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-card border border-lol-border/50 bg-black/25 px-4 py-3 text-caption transition-colors hover:border-lol-crimson/40">
            <div>
              <p className="text-title font-semibold text-lol-text-bright">Automatic backups</p>
              <p className="text-body text-lol-text">
                Keep compressed copies of your database on this computer: one renewed every week and
                one every month. A backup you take yourself, or one taken before an import, repair,
                restore or account deletion, is kept as a third copy. If the database ever goes
                missing or won't open, the newest working copy is restored on startup. Imports,
                repairs, restores and account deletions ask about a backup first, whether this is on
                or off.
              </p>
            </div>
            <Switch checked={autoBackup} onChange={handleAutoBackupToggle} />
          </div>

          <Button variant="neutral" onClick={() => window.api.openBackupFolder()} className="w-fit">
            Open folder
          </Button>
        </div>
      </Section>
    </>
  );
}

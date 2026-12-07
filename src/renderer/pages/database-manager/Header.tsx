import { Link } from "react-router-dom";
import { ManagerHelp } from "./ManagerHelp";

const PANEL_HELP = {
  "Database Scanner": [
    "Scan stored games for missing or inconsistent data.",
    "Choose an account scope, run the scan, then expand a finding to see the affected games and available fixes.",
    "Scanning reads the database. Repairs and downloads are separate actions.",
  ],
  "Game Inspector": [
    "See what the database holds for a single game.",
    "Enter a game ID or open a game from the Scanner. Review the stored data and choose Download again, Rebuild from stored data or Delete game if needed.",
    "Read the removal preview before confirming. Rebuild uses the data already stored for the game.",
  ],
  "Repair Center": [
    "Run repairs on stored matches and database records.",
    "Start with the Scanner if you need to identify a problem. Read what the repair does, review the backup prompt and follow progress in Jobs & Logs.",
  ],
  Backups: [
    "Create a backup or choose an existing backup from the list.",
    "Use Verify to check the file and Compare to see how its games and tables differ from the current database.",
    "Verify and Compare are read-only. Restore asks for confirmation before replacing the current data.",
  ],
  Accounts: [
    "Review rank, champion mastery, challenges and honor for saved accounts.",
    "Pick accounts and press Refresh account data. With no selection, Refresh runs for all saved accounts.",
    "Check missing games opens the Downloader for that account. Press Check and plan there to see how many games the source lists that are not stored.",
  ],
  "Static data": [
    "Check the sources, versions and unknown IDs for champions, items, augments and other game data.",
    "Press Refresh static data to fetch current definitions, then check whether the unknown IDs are still listed.",
  ],
  Maintenance: [
    "Press Measure to see how much space each table and index uses.",
    "Open Full file check in the Scanner to check the database file. To reclaim unused space, schedule Compact at next start.",
    "Compacting needs about twice the database size in free space.",
  ],
  "Table Browser": [
    "Pick a table to browse its stored rows. Use the supported column filters and sorts to narrow the results.",
    "Select rows to copy them as TSV. Browsing and copying do not change the database.",
  ],
  "Jobs & Logs": [
    "Review jobs from this session, including downloads, scans and repairs.",
    "Open a job to see its progress and log. Use the controls on its panel when available.",
  ],
};

export function ManagerHeader({ title }: { title: keyof typeof PANEL_HELP | "Data Downloader" }) {
  const help = title === "Data Downloader" ? null : PANEL_HELP[title];
  return (
    <div className="space-y-1.5">
      <Link
        to="/settings"
        state={{ tab: "manager" }}
        className="text-caption text-lol-text hover:text-lol-text-bright"
      >
        ← Database Manager
      </Link>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="font-display text-headline font-bold leading-none text-lol-text-bright">
          {title}
        </h1>
        {help && (
          <ManagerHelp>
            {help.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </ManagerHelp>
        )}
      </div>
    </div>
  );
}

import { PageHeader } from "../components/SplashHero";
import { ReadError } from "../components/ReadError";
import { ScopeChips } from "../components/StatHeader";
// The Storage tab: what is on disk and how big it is. The actions live in Settings and Tools.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { AccountListItem, BackupInfo, DbStats } from "../../shared/api";
import { useIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import {
  formatBytes,
  formatDate,
  formatFullDate,
  formatNumber,
  formatTimeAgo,
} from "../lib/format";
import SummonerIcon from "../components/SummonerIcon";
import { SearchInput } from "../components/SearchInput";
import { ACCOUNT_SEARCH_FROM } from "../components/settings/accounts";
import { Title } from "../components/live/shared";

const TABLE_LABELS: Record<string, string> = {
  games: "Matches",
  match_participants: "Players in matches",
  match_participant_augments: "Augment picks",
  match_challenge_values: "Challenge values",
  match_challenge_names: "Challenge names",
  match_teams: "Team results",
  match_bans: "Bans",
  match_timeline_status: "Timelines",
  match_timeline_frames: "Timeline frames",
  match_timeline_events: "Timeline events",
  player_stats: "Your stat lines",
  tracked_game_stats: "Stat lines per account",
  game_augments: "Your augments",
  live_stat_peaks: "Live stat peaks",
  live_game_data: "Live game recordings",
  post_game_data: "Post-game data",
  summoner: "Accounts",
  settings: "Settings",
  ignored_games: "Ignored matches",
  riot_sync_state: "Sync positions",
  deleted_games: "Deleted matches",
  match_participant_challenges: "Player challenge values",
};

const TABLE_HINTS: Record<string, string> = {
  match_challenge_names: "Names of the challenge values Riot sends",
  match_challenge_values: "Challenge numbers for each player in a match",
  match_participant_challenges: "Challenge numbers in the older storage format",
  match_teams: "Objectives and result of each side",
  match_timeline_frames: "Minute-by-minute state from the match timeline",
  match_timeline_events: "Kills, purchases and other timed events",
  player_stats: "One line of your stats per match",
  tracked_game_stats: "The same line kept for each of your accounts",
  game_augments: "Augments you picked",
  live_stat_peaks: "Highest champion stats seen while a game ran",
  live_game_data: "What Live Game recorded during a match",
  post_game_data: "Raw results screen data from the League client",
  ignored_games: "Match IDs that downloads skip",
  deleted_games: "Match IDs you deleted, so they are not brought back",
  riot_sync_state: "Where the last Riot download stopped",
};

// Shown without "Show all tables": what most people ask about
const MAIN_TABLES = new Set([
  "games",
  "summoner",
  "match_timeline_status",
  "match_participant_augments",
]);

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub: string }) {
  return (
    <div className="min-w-0 p-4">
      <div className="text-body font-medium text-lol-text">{label}</div>
      <div className="mt-1 font-display text-hero-stat font-semibold tracking-tight tabular-nums text-lol-text-bright">
        {value}
      </div>
      <div className="text-caption text-lol-text">{sub}</div>
    </div>
  );
}

export default function Storage() {
  // getDbStats counts every table: once per visit, not after every game
  const stats = useIpc<DbStats>(() => window.api.getDbStats(), [], false);
  const accounts = useIpc<AccountListItem[]>(() => window.api.listAccountsWithData(), []);
  const backups = useIpc<BackupInfo[]>(() => window.api.listBackups(), []);
  const s = stats.data;
  const day = (time: number | null) => (time ? formatDate(time) : "—");
  const maxRows = s?.tables[0]?.rows || 1;
  const [allTables, setAllTables] = useViewState("storage.allTables", false);
  const [accountSearch, setAccountSearch] = useState("");
  const tables = allTables ? s?.tables : s?.tables.filter((table) => MAIN_TABLES.has(table.name));

  return (
    <div className="flex min-h-full w-full flex-col gap-4">
      <PageHeader
        chips={<ScopeChips label="Rift Records" />}
        plainSubtitle
        titleStyle="utility"
        artKey="Bard"
        title="Storage"
        subtitle="Everything Rift Records keeps on this computer"
        subtitleActions={
          <button
            type="button"
            onClick={() => window.api.openBackupFolder()}
            className="rounded-item bg-card-active px-5 py-2.5 text-body font-semibold text-lol-text-bright transition-colors hover:bg-white/20"
          >
            Open backups folder
          </button>
        }
      />
      {stats.error && !s && (
        <ReadError text="The database size and counts could not be read." onRetry={stats.refetch} />
      )}
      <div className="grid shrink-0 grid-cols-2 divide-line rounded-panel border border-line bg-lol-card p-[var(--theme-space-panel)] xl:grid-cols-4 xl:divide-x">
        <Stat
          label="Matches"
          value={s ? formatNumber(s.games) : "—"}
          sub={s ? `${day(s.oldestGame)} – ${day(s.newestGame)}` : ""}
        />
        <Stat
          label="Database"
          value={s ? formatBytes(s.sizeBytes) : "—"}
          sub={
            s
              ? `File and write-ahead log, read on opening · ${formatBytes(s.freeBytes)} free inside`
              : ""
          }
        />
        <Stat
          label="Snapshots"
          value={s ? formatBytes(s.backupBytes) : "—"}
          sub={backups.data ? `${backups.data.length} kept` : ""}
        />
        <Stat
          label="Image cache"
          value={s ? formatBytes(s.imageBytes) : "—"}
          sub="icons downloaded once"
        />
      </div>

      <div className="grid shrink-0 grid-cols-1 gap-2 rounded-panel border border-line bg-lol-card p-2 md:grid-cols-2">
        {[
          {
            to: "/settings",
            state: { tab: "data" },
            label: "Export and import",
            hint: "Copy your matches to a file or add them from one, in Settings → Backups.",
          },
          {
            to: "/tools/backups",
            state: null,
            label: "Snapshots and restore",
            hint: "Take a copy of the whole database, check it or restore it, in Tools → Backups.",
          },
        ].map((link) => (
          <Link
            key={link.to}
            to={link.to}
            state={link.state}
            className="rounded-card border border-transparent p-5 transition-colors hover:border-lavender/60 hover:bg-card-active"
          >
            <div className="text-title font-semibold text-lol-text-bright">{link.label}</div>
            <div className="mt-1 text-body text-lol-text">{link.hint}</div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="app-tile min-w-0">
          <Title>What is stored</Title>
          {tables?.map((table) => (
            <div
              key={table.name}
              className="grid grid-cols-[minmax(0,1fr)_8rem_6rem] items-center gap-3 py-2 text-body"
            >
              <span className="min-w-0 text-lol-text-bright">
                <span className="block truncate" title={table.name}>
                  {TABLE_LABELS[table.name] ?? table.name}
                </span>
                {TABLE_HINTS[table.name] && (
                  <span className="block text-caption text-lol-text">
                    {TABLE_HINTS[table.name]}
                  </span>
                )}
              </span>
              <span className="h-1 overflow-hidden rounded-full bg-white/[0.07]">
                <span
                  className="block h-full bg-lol-crimson"
                  // Square root, so small tables stay visible next to millions of events
                  style={{ width: `${Math.sqrt(table.rows / maxRows) * 100}%` }}
                />
              </span>
              <span className="text-right font-mono tabular-nums text-lol-text">
                {formatNumber(table.rows)}
              </span>
            </div>
          ))}
          {s && s.tables.length > MAIN_TABLES.size && (
            <button
              type="button"
              className="mt-2 text-body text-lol-crimson-bright hover:underline"
              onClick={() => setAllTables(!allTables)}
            >
              {allTables ? "Show main tables" : `Show all tables (${s.tables.length})`}
            </button>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="app-tile">
            <Title>Snapshots</Title>
            {backups.error && !backups.data && (
              <ReadError text="The snapshots could not be read." onRetry={backups.refetch} />
            )}
            {backups.data?.length === 0 && (
              <p className="text-body text-lol-text">No snapshots yet.</p>
            )}
            {backups.data?.map((backup) => (
              <div
                key={backup.file}
                className="grid grid-cols-[minmax(0,1fr)_6rem_6rem_6rem] gap-3 border-b border-lol-border/30 py-2 text-body last:border-0"
              >
                <span className="text-lol-text-bright" title={backup.file}>
                  {formatFullDate(backup.created)}
                </span>
                <span className="text-lol-text">{backup.reason}</span>
                <span className="text-right font-mono tabular-nums text-lol-text">
                  {backup.games == null ? "unreadable" : `${formatNumber(backup.games)} games`}
                </span>
                <span className="text-right font-mono tabular-nums text-lol-text">
                  {formatBytes(backup.size)}
                </span>
              </div>
            ))}
          </div>

          <div className="app-tile">
            <Title>Accounts</Title>
            {accounts.error && !accounts.data && (
              <ReadError text="The accounts could not be read." onRetry={accounts.refetch} />
            )}
            {accounts.data?.length === 0 && (
              <p className="text-body text-lol-text">No accounts yet.</p>
            )}
            {(accounts.data?.length ?? 0) >= ACCOUNT_SEARCH_FROM && (
              <SearchInput
                className="mb-2 w-64"
                placeholder="Search accounts"
                value={accountSearch}
                onChange={(event) => setAccountSearch(event.target.value)}
              />
            )}
            {accounts.data
              ?.filter((account) =>
                `${account.gameName ?? ""}#${account.tagLine ?? ""}`
                  .toLowerCase()
                  .includes(accountSearch.trim().toLowerCase()),
              )
              .map((account) => (
                <div
                  key={account.puuid}
                  className="grid grid-cols-[2.5rem_minmax(0,1fr)_6rem_6rem] items-center gap-3 py-2 text-body"
                >
                  <SummonerIcon iconId={account.profileIconId} size={40} className="rounded-tile" />
                  <span className="line-clamp-2 [overflow-wrap:anywhere] text-lol-text-bright">
                    {account.gameName ?? "Unknown"}
                    {account.tagLine ? `#${account.tagLine}` : ""}
                  </span>
                  <span className="text-right font-mono tabular-nums text-lol-text">
                    {formatNumber(account.gameCount)} {account.gameCount === 1 ? "game" : "games"}
                  </span>
                  <span className="text-right text-lol-text">
                    {account.lastSeen ? formatTimeAgo(account.lastSeen) : "—"}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

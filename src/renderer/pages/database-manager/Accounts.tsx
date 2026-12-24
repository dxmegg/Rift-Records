import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { AccountRefreshResult, RankEntry } from "../../../shared/api";
import type { SavedAccountData } from "../../../shared/account-data";
import { isActive } from "../../../shared/jobs";
import ChampionIcon from "../../components/ChampionIcon";
import { EmptyState } from "../../components/EmptyState";
import { JobPanel } from "../../components/jobs/JobPanel";
import { Panel } from "../../components/Panel";
import { ReadError } from "../../components/ReadError";
import { TransferProgress } from "../../components/TransferProgress";
import { Checkbox } from "../../components/ui/checkbox";
import { Button } from "../../components/settings/parts";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import { useJobs } from "../../hooks/useJobs";
import { DOWNLOADER_PATH, accountDownloaderLink } from "../../lib/downloaderLink";
import { formatNumber, formatTimeAgo } from "../../lib/format";
import { ManagerHeader } from "./Header";

// Database Manager: every saved account with what the app knows about it, a job to refresh it from
// the Riot API (and the client for the signed-in account) and a way to check its missing games

const UNKNOWN = "unknown";

const name = (account: SavedAccountData) =>
  account.gameName ? `${account.gameName}#${account.tagLine ?? ""}` : "Unnamed account";

// No rank after a Riot refresh is unranked; before any refresh it is unknown.
// No-break spaces: a narrow column breaks only between the rank and its LP
const rank = (entry: RankEntry | null, account: SavedAccountData) =>
  entry
    ? `${entry.tier}\u00a0${entry.division} · ${entry.leaguePoints}\u00a0LP`
    : account.riotDataAt === null
      ? UNKNOWN
      : "Unranked";

const since = (at: number | null) => (at === null ? "never" : formatTimeAgo(at));

const masteryScore = (account: SavedAccountData) =>
  account.masteryFull ? account.masteryFull.reduce((sum, m) => sum + m.level, 0) : null;

const HEADS = [
  "Account",
  "Platform",
  "Level",
  "Solo",
  "Flex",
  "Mastery score",
  "Challenge points",
  "Games",
  "Last Riot sync",
  "Riot data",
  "Client data",
];
const NUMERIC = new Set(["Level", "Mastery score", "Challenge points", "Games"]);

function Details({ account }: { account: SavedAccountData }) {
  const champions = useChampionData();
  const navigate = useNavigate();
  return (
    <div className="grid gap-5 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,280px)]">
      <div className="space-y-2">
        <div className="text-label font-semibold uppercase tracking-wider text-fg-muted">
          Mastery {account.masteryFull ? `· ${account.masteryFull.length} champions` : ""}
        </div>
        {account.masteryFull?.length ? (
          <div className="max-h-[360px] overflow-y-auto pr-2">
            {account.masteryFull.map((m) => (
              <div
                key={m.championId}
                className="grid grid-cols-[28px_1fr_auto_auto] items-center gap-3 border-t border-line/40 py-1.5 text-body"
              >
                <ChampionIcon championId={m.championId} size={36} />
                <span className="truncate text-fg">{getChampionName(champions, m.championId)}</span>
                <span className="font-mono tabular-nums text-fg-muted">Level {m.level}</span>
                <span className="w-24 text-right font-mono tabular-nums text-fg">
                  {formatNumber(m.points)} pts
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-body text-fg-muted">
            {account.masteryFull ? "No champion with mastery." : "Unknown: refresh the data."}
          </p>
        )}
      </div>
      <div className="space-y-3 text-body">
        <div className="space-y-1">
          <div className="text-label font-semibold uppercase tracking-wider text-fg-muted">
            Challenges
          </div>
          <p className="text-fg">
            {account.challenges
              ? `${account.challenges.level || UNKNOWN} · ${formatNumber(account.challenges.points)} points${
                  account.challenges.percentile === null
                    ? ""
                    : ` · position percentile ${account.challenges.percentile}`
                }`
              : UNKNOWN}
          </p>
        </div>
        <div className="space-y-1">
          <div className="text-label font-semibold uppercase tracking-wider text-fg-muted">
            Honor
          </div>
          <p className="text-fg">
            {account.honor
              ? `Level ${account.honor.level}${account.honor.checkpoint >= 0 ? ` · checkpoint ${account.honor.checkpoint}` : ""}`
              : UNKNOWN}
          </p>
        </div>
        <p className="text-fg-muted">
          Challenges and honor come only from the League client, for the account signed in to it.
        </p>
        <Button
          variant="secondary"
          onClick={() =>
            void navigate(
              DOWNLOADER_PATH,
              accountDownloaderLink(account.puuid, "the accounts panel"),
            )
          }
        >
          Check missing games
        </Button>
      </div>
    </div>
  );
}

export default function Accounts() {
  const { jobs, now } = useJobs();
  const [accounts, setAccounts] = useState<SavedAccountData[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState<AccountRefreshResult | null>(null);
  const job = useMemo(() => jobs.filter((j) => j.kind === "accounts").at(-1) ?? null, [jobs]);
  const running = job !== null && isActive(job);
  // Read again each time a refresh ends
  const lastEnded = job && !running ? job.id : null;

  useEffect(() => {
    let mounted = true;
    window.api
      .getAccountData()
      .then((list) => {
        if (!mounted) return;
        setAccounts(list);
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
    setStarting(true);
    setResult(null);
    try {
      setResult(await window.api.refreshAccountData(picked.size ? [...picked] : null));
    } catch (err: unknown) {
      setResult({
        ok: false,
        reason: "failed",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setStarting(false);
    }
  };

  const toggle = (puuid: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(puuid);
      else next.delete(puuid);
      return next;
    });

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <ManagerHeader title="Accounts" />
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={running || starting || accounts === null} onClick={() => void refresh()}>
          {picked.size
            ? `Refresh account data (${picked.size} picked)`
            : "Refresh account data (all)"}
        </Button>
        {picked.size > 0 && (
          <Button variant="subtle" onClick={() => setPicked(new Set())}>
            Clear picks
          </Button>
        )}
        <Link
          to="/settings"
          state={{ tab: "accounts" }}
          className="text-body text-lol-crimson-bright hover:underline"
        >
          Hide or delete accounts in Settings ›
        </Link>
        {result && !result.ok && result.reason !== "cancelled" && (
          <span className="text-body text-brand-loss">
            {result.reason === "busy" ? `Busy: ${result.message}` : result.message}
          </span>
        )}
        {result?.ok && (
          <span className="text-body text-fg-muted">
            Refreshed {result.refreshed} of {result.total} accounts; the log says why any was left
            out.
          </span>
        )}
      </div>
      {job && <JobPanel job={job} now={now} />}

      {error ? (
        <ReadError
          text={`Could not read the accounts: ${error}`}
          onRetry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : accounts === null ? (
        <TransferProgress label="Loading" percent={null} />
      ) : accounts.length === 0 ? (
        <EmptyState
          variant="roomy"
          text="No saved accounts yet. Sign in to the League client so Rift Records can detect your account."
        />
      ) : (
        <Panel className="overflow-x-auto p-0">
          <table className="w-full min-w-[860px] text-left text-caption">
            <thead className="text-label uppercase tracking-wider text-fg-muted">
              <tr>
                <th className="w-8 px-2 py-2" />
                {HEADS.map((head) => (
                  <th
                    key={head}
                    className={`px-1.5 py-2 align-bottom font-semibold ${NUMERIC.has(head) ? "text-right" : ""}`}
                  >
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums text-fg">
              {accounts.map((account) => {
                const expanded = open === account.puuid;
                const score = masteryScore(account);
                return (
                  <Fragment key={account.puuid}>
                    <tr
                      className="cursor-pointer border-t border-line/40 hover:bg-surface-hover"
                      onClick={() => setOpen(expanded ? null : account.puuid)}
                    >
                      <td className="px-1.5 py-1.5" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={picked.has(account.puuid)}
                          onCheckedChange={(on) => toggle(account.puuid, on === true)}
                          aria-label={`Pick ${name(account)}`}
                        />
                      </td>
                      <td className="min-w-[130px] px-1.5 py-1.5 font-sans" title={name(account)}>
                        <span className="flex gap-1.5">
                          <span aria-hidden>{expanded ? "▾" : "▸"}</span>
                          <span className="line-clamp-2 wrap-anywhere">{name(account)}</span>
                        </span>
                      </td>
                      <td className="px-1.5 py-1.5 font-sans uppercase">
                        {account.platform ?? UNKNOWN}
                      </td>
                      <td className="px-1.5 py-1.5 text-right">
                        {account.summonerLevel ?? UNKNOWN}
                      </td>
                      <td
                        className={`px-1.5 py-1.5 font-sans ${account.rankedSolo ? "" : "text-fg-muted"}`}
                      >
                        {rank(account.rankedSolo, account)}
                      </td>
                      <td
                        className={`px-1.5 py-1.5 font-sans ${account.rankedFlex ? "" : "text-fg-muted"}`}
                      >
                        {rank(account.rankedFlex, account)}
                      </td>
                      <td
                        className={`px-1.5 py-1.5 text-right ${score === null ? "font-sans text-fg-muted" : ""}`}
                      >
                        {score === null ? UNKNOWN : formatNumber(score)}
                      </td>
                      <td
                        className={`px-1.5 py-1.5 text-right ${account.challenges ? "" : "font-sans text-fg-muted"}`}
                      >
                        {account.challenges ? formatNumber(account.challenges.points) : UNKNOWN}
                      </td>
                      <td className="px-1.5 py-1.5 text-right">{formatNumber(account.games)}</td>
                      <td className="whitespace-nowrap px-1.5 py-1.5 font-sans">
                        {since(account.lastSyncAt)}
                      </td>
                      <td className="whitespace-nowrap px-1.5 py-1.5 font-sans">
                        {since(account.riotDataAt)}
                      </td>
                      <td className="whitespace-nowrap px-1.5 py-1.5 font-sans">
                        {since(account.clientDataAt)}
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="border-t border-line/40 bg-surface">
                        <td colSpan={HEADS.length + 1}>
                          <Details account={account} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}

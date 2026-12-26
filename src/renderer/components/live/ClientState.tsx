import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type {
  ChampionStats,
  ClientProfile,
  LiveSessionData,
  TeammateStats,
} from "../../../shared/api";
import { MAYHEM_QUEUE_IDS, QUEUE_SCOPE_MAYHEM, qualityMode } from "../../../shared/queues";
import { useActiveAccount } from "../../hooks/useActiveAccount";
import { useActiveMode } from "../../hooks/useActiveMode";
import { MODES } from "../../lib/dataMode";
import { useChampionData } from "../../hooks/useChampions";
import { useScopedIpc } from "../../hooks/useIpc";
import { Button } from "@/components/ui/button";
import type { LcuStatus } from "../../lib/types";
import {
  formatGames,
  formatNumber,
  formatPatch,
  formatPlaytime,
  formatTimeAgo,
  kdaRatio,
  winRatePercent,
} from "../../lib/format";
import { latestSession, uniqueGames } from "../../lib/matchSessions";
import { fmtClock, mapLabel, modeLabel } from "../../lib/live";
import { qualityClass, qualityTier } from "../../lib/quality";
import ChampionIcon from "../ChampionIcon";
import { EmptyState } from "../EmptyState";
import { Panel } from "../Panel";
import SummonerIcon from "../SummonerIcon";
import { Pill, Title } from "./shared";

type ClientTone = "off" | "idle" | "active" | "hot";

const TONE_COLOR: Record<ClientTone, string> = {
  off: "var(--theme-text)",
  idle: "var(--color-lol-win)",
  active: "var(--theme-warning)",
  hot: "var(--color-lol-crimson)",
};

// What the player is doing, from the gameflow phase. An unknown phase keeps its raw name so a new client
// state shows up instead of being hidden.
function describeClient(session: LiveSessionData): {
  title: string;
  detail: string;
  tone: ClientTone;
} {
  const queue = session.queueLabel ?? "";
  switch (session.phase) {
    case "Lobby": {
      const size =
        session.lobbySize != null
          ? `${session.lobbySize}/${session.lobbyMaxSize ?? "?"} players`
          : "";
      return {
        title: "In lobby",
        detail: [queue, size].filter(Boolean).join(" · ") || "Waiting in the lobby",
        tone: "active",
      };
    }
    case "Matchmaking":
      return { title: "In queue", detail: queue || "Searching for a match", tone: "active" };
    case "ReadyCheck":
      return { title: "Match found", detail: "Accept the match in the client", tone: "hot" };
    case "ChampSelect":
      return { title: "Champion select", detail: queue || "Picking a champion", tone: "hot" };
    case "GameStart":
    case "InProgress":
      return { title: "Loading into game", detail: queue || "Game is starting", tone: "hot" };
    case "WaitingForStats":
    case "PreEndOfGame":
    case "EndOfGame":
      return { title: "Post-game", detail: "Game finished, results screen", tone: "active" };
    case "Reconnect":
      return { title: "Reconnecting", detail: "Rejoining your game", tone: "hot" };
    case "None":
      return { title: "In client", detail: "Idle, not in a lobby", tone: "idle" };
    default:
      return { title: session.phase, detail: queue, tone: "idle" };
  }
}

const PRESENCE_LABEL: Record<string, string> = {
  chat: "Online",
  away: "Away",
  dnd: "In game / busy",
  mobile: "On mobile",
  offline: "Appearing offline",
};

const TIMER_PHASE_LABEL: Record<string, string> = {
  PLANNING: "Planning",
  BAN_PICK: "Ban / pick",
  FINALIZATION: "Finalising",
  GAME_STARTING: "Game starting",
};

// The status when there is no session to read: the client is closed or still being reached
function describeOffline(client: LcuStatus, phase: string | undefined) {
  if (phase === "InProgress" || phase === "GameStart") {
    return {
      title: "Waiting for match data",
      detail: "The game is starting",
      tone: "hot" as const,
    };
  }
  if (client === "disconnected") {
    return {
      title: "League is closed",
      detail: "Start League and Rift Records connects on its own",
      tone: "off" as const,
    };
  }
  if (client === "connecting") {
    return {
      title: "Connecting",
      detail: "Looking for the League client",
      tone: "active" as const,
    };
  }
  return {
    title: "Client ready",
    detail: "Match data appears when a game starts",
    tone: "idle" as const,
  };
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-lol-text">{label}</dt>
      <dd className="truncate font-display text-title font-semibold tabular-nums text-lol-text-bright">
        {children}
      </dd>
    </div>
  );
}

export function WinRate({ wins, games, queue }: { wins: number; games: number; queue?: number }) {
  const tier = qualityTier("winRate", (wins / games) * 100, qualityMode(queue), games);
  return (
    <span className="whitespace-nowrap font-mono tabular-nums">
      <b className={qualityClass(tier) || "text-lol-text-bright"}>{winRatePercent(wins, games)}</b>
      <span className="text-caption text-lol-text">
        {" "}
        · {formatNumber(games)} {games === 1 ? "game" : "games"}
      </span>
    </span>
  );
}

// The one big number of the state: what is counting up or down right now
function clockOf(s: LiveSessionData): { label: string; value: string } | null {
  if (s.phase === "ReadyCheck" && s.readyCheck?.timerSec != null) {
    return { label: "Accept timer", value: `${Math.ceil(s.readyCheck.timerSec)}s` };
  }
  if (s.phase === "Matchmaking" && s.search?.elapsedSec != null) {
    return { label: "Time in queue", value: fmtClock(s.search.elapsedSec) };
  }
  if (s.phase === "ChampSelect" && s.champSelect?.timeLeftMs != null) {
    return {
      label: "Time left",
      value: `${Math.max(0, Math.ceil(s.champSelect.timeLeftMs / 1000))}s`,
    };
  }
  return null;
}

function QueueProgress({ elapsed, estimated }: { elapsed: number; estimated: number }) {
  const over = elapsed - estimated;
  return (
    <div>
      <div className="h-1.5 overflow-hidden rounded-full bg-card-active" aria-hidden="true">
        <div
          className="h-full rounded-item bg-lol-crimson motion-safe:transition-[width] motion-safe:duration-700"
          style={{ width: `${Math.min(100, (elapsed / estimated) * 100)}%` }}
        />
      </div>
      <p className="mt-1 text-caption text-lol-text">
        {over > 0
          ? `${fmtClock(over)} over the estimated ${fmtClock(estimated)}`
          : `Estimated wait ${fmtClock(estimated)}`}
      </p>
    </div>
  );
}

type Member = LiveSessionData["members"][number];

// Games and wins you share with everyone in the lobby, over all modes. Lobby only: in champion
// select the client may hide names, and those stay hidden.
function useSharedHistory(members: Member[]): TeammateStats[] | null {
  const players = members.filter((m) => !m.isMe && m.puuid).map((m) => m.puuid);
  const key = [...players].sort().join(",");
  const { data } = useScopedIpc(
    async () =>
      key
        ? window.api.getTeammateStats(undefined, "friends", undefined, "all", {
            players: key.split(","),
            limit: 20,
          })
        : null,
    [key],
  );
  return data;
}

function Together({ history, member }: { history: TeammateStats[] | null; member: Member }) {
  if (!history || !member.puuid) return null;
  const own = history.find((row) => row.puuid === member.puuid);
  if (!own) return <span className="text-caption text-lol-text">first game together</span>;
  return (
    <span className="text-caption tabular-nums text-lol-text">
      {formatGames(own.games)} together · {own.wins}W {own.games - own.wins}L (
      {winRatePercent(own.wins, own.games)})
    </span>
  );
}

function StatusBand({
  info,
  s,
  action,
}: {
  info: { title: string; detail: string; tone: ClientTone };
  s: LiveSessionData | null;
  action?: ReactNode;
}) {
  const clock = s && clockOf(s);
  const inLobby = s != null && ["Lobby", "Matchmaking", "ReadyCheck"].includes(s.phase);
  const cs = s?.phase === "ChampSelect" ? s.champSelect : null;
  const q = s?.search;
  const together = useSharedHistory(inLobby ? s.members : []);
  const bans = cs ? [...cs.bans.mine, ...cs.bans.theirs] : [];
  return (
    <Panel variant="tile">
      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
        <div className="flex min-w-0 items-center gap-4" role="status">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-full"
            style={{
              background: `color-mix(in srgb, ${TONE_COLOR[info.tone]} 14%, transparent)`,
            }}
            aria-hidden="true"
          >
            <span
              className={`size-3 rounded-full ${info.tone === "idle" || info.tone === "off" ? "" : "motion-safe:animate-pulse"}`}
              style={{ background: TONE_COLOR[info.tone] }}
            />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-lead font-bold text-lol-text-bright">{info.title}</h2>
            <p className="text-body text-lol-text">{info.detail}</p>
          </div>
        </div>
        {clock && (
          <div className="text-right">
            <div className="text-caption text-lol-text">{clock.label}</div>
            <div className="font-display text-display font-bold leading-none tabular-nums text-lol-text-bright">
              {clock.value}
            </div>
          </div>
        )}
        {action}
      </div>

      {s?.phase === "Matchmaking" && q?.elapsedSec != null && q.estimatedSec ? (
        <div className="mt-4">
          <QueueProgress elapsed={q.elapsedSec} estimated={q.estimatedSec} />
        </div>
      ) : null}

      {s && (inLobby || cs) && (
        <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3 border-t border-lol-border/50 pt-3">
          {s.gameMode && modeLabel(s.gameMode) !== s.queueLabel && (
            <Fact label="Mode">{modeLabel(s.gameMode)}</Fact>
          )}
          {s.mapId != null && <Fact label="Map">{mapLabel(s.mapId, "")}</Fact>}
          {s.isCustom && <Fact label="Type">Custom game</Fact>}
          {s.phase === "Lobby" && s.canStart != null && (
            <Fact label="You can start">{s.canStart ? "Yes" : "No"}</Fact>
          )}
          {inLobby && q?.state && <Fact label="Search">{q.state}</Fact>}
          {inLobby && q?.penaltySec != null && (
            <Fact label="Queue penalty">{fmtClock(q.penaltySec)}</Fact>
          )}
          {inLobby && q?.dodgeWarning && <Fact label="Dodge warning">{q.dodgeWarning}</Fact>}
          {s.phase === "ReadyCheck" && s.readyCheck && (
            <Fact label="Your response">{s.readyCheck.response || "Pending"}</Fact>
          )}
          {cs?.timerPhase && (
            <Fact label="Phase">{TIMER_PHASE_LABEL[cs.timerPhase] ?? cs.timerPhase}</Fact>
          )}
          {cs && <Fact label="Your turn">{cs.isMyTurn ? "Yes" : "No"}</Fact>}
          {cs?.rerollsRemaining != null && <Fact label="Rerolls left">{cs.rerollsRemaining}</Fact>}
          {bans.length > 0 && (
            <Fact label="Bans">
              <span className="flex flex-wrap gap-1">
                {bans.map((id, i) => (
                  <ChampionIcon key={`${id}-${i}`} championId={id} size={32} />
                ))}
              </span>
            </Fact>
          )}
          {inLobby && s.members.length > 0 && (
            <div className="min-w-0">
              <dt className="text-caption text-lol-text">Lobby</dt>
              <dd className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1 text-body">
                {s.members.map((m, i) => (
                  <span key={`${m.name}-${i}`} className="inline-flex items-center gap-1.5">
                    <span className={m.isMe ? "text-lol-crimson-bright" : "text-lol-text-bright"}>
                      {m.name}
                    </span>
                    {!m.isMe && <Together history={together} member={m} />}
                    {m.isLeader && (
                      <Pill className="border-lol-border bg-card-active text-lol-text-bright">
                        Leader
                      </Pill>
                    )}
                    {m.ready && (
                      <Pill className="border-lol-win/40 bg-lol-win/10 text-lol-win">Ready</Pill>
                    )}
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>
      )}
    </Panel>
  );
}

// Champion select: your record on every champion you can still end up on
function PickRecords({
  s,
  stats,
  queue,
  account,
}: {
  s: NonNullable<LiveSessionData["champSelect"]>;
  stats: ChampionStats[];
  queue?: number;
  account: string;
}) {
  const champData = useChampionData();
  const byId = new Map(stats.map((c) => [c.champion_id, c]));
  const mine = s.myChampionId ?? 0;
  const groups = [
    { title: "Your pick", ids: mine > 0 ? [mine] : [] },
    { title: "Offered to you", ids: s.offered ?? [] },
    { title: "Bench", ids: s.bench.map((b) => b.championId) },
    { title: "Your team", ids: s.myTeam.filter((m) => !m.isMe).map((m) => m.championId) },
  ];
  return (
    <Panel variant="tile">
      <Title aside={<span className="text-caption text-lol-text">Your games in this queue</span>}>
        Your record on these champions
      </Title>
      <div className="flex flex-col gap-4">
        {groups.map(({ title, ids }) => {
          const known = ids.filter((id) => id > 0);
          if (known.length === 0) return null;
          return (
            <section key={title}>
              <h3 className="mb-2 text-body font-semibold text-lol-text-bright">{title}</h3>
              <ul className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
                {known.map((id, i) => {
                  const own = byId.get(id);
                  return (
                    <li
                      key={`${id}-${i}`}
                      className="flex min-w-0 items-center gap-3 rounded-tile border border-lol-border/50 bg-black/25 p-2"
                    >
                      <ChampionIcon championId={id} size={52} className="rounded-tile" />
                      <div className="min-w-0">
                        <div className="truncate font-display text-title font-semibold text-lol-text-bright">
                          {champData[id]?.name ?? "Unknown champion"}
                        </div>
                        {own ? (
                          <WinRate wins={own.wins} games={own.games} queue={queue} />
                        ) : (
                          <span className="text-caption text-lol-text">No games yet</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {title === "Your pick" && (
                <RecentOnChampion championId={mine} queue={queue} account={account} />
              )}
            </section>
          );
        })}
      </div>
    </Panel>
  );
}

// Your latest games on the picked champion
function RecentOnChampion({
  championId,
  queue,
  account,
}: {
  championId: number;
  queue?: number;
  account: string;
}) {
  const { data } = useScopedIpc(
    () => window.api.getChampionMatchHistory(championId, 5, 0, undefined, queue, account),
    [championId, queue, account],
  );
  if (!data?.matches.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label="Your latest games on this champion">
      {data.matches.map((g) => (
        <li key={g.game_id}>
          <Link
            to={`/match/${g.game_id}`}
            className="flex items-baseline gap-2 rounded-tile border border-lol-border/50 bg-black/25 px-3 py-1.5 text-body tabular-nums hover:bg-card-active"
          >
            <b
              className={
                g.is_remake ? "text-lol-text" : g.win ? "text-lol-win" : "text-lol-loss-text"
              }
            >
              {g.is_remake ? "Remake" : g.win ? "Win" : "Loss"}
            </b>
            <span className="text-lol-text-bright">
              {g.kills}/{g.deaths}/{g.assists}
            </span>
            <span className="text-caption text-lol-text">{formatTimeAgo(g.game_creation)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Your own history in the queue ahead, or in the app's current mode while there is none
function Preparation({ s }: { s: LiveSessionData | null }) {
  const [mode] = useActiveMode();
  const [activeAccount] = useActiveAccount();
  const champData = useChampionData();
  const account = activeAccount || "all";
  const queue =
    s?.queueId != null
      ? MAYHEM_QUEUE_IDS.includes(s.queueId)
        ? QUEUE_SCOPE_MAYHEM
        : s.queueId
      : MODES[mode].queue;
  const label =
    s?.queueId == null
      ? mode === "all"
        ? "All modes"
        : MODES[mode].label
      : queue === QUEUE_SCOPE_MAYHEM
        ? "ARAM Mayhem"
        : (s.queueLabel ?? "This queue");
  const picking = s?.phase === "ChampSelect" ? s.champSelect : null;
  const dashboard = useScopedIpc(
    () => window.api.getDashboard({ account, queue }),
    [account, queue],
  );
  const champions = useScopedIpc(
    async () => (picking ? window.api.getChampionStats(undefined, queue, account) : []),
    [picking ? "picking" : "", account, queue],
  );

  if (dashboard.error || champions.error) {
    return (
      <div role="alert" className="col-span-full flex flex-wrap items-center gap-3">
        <EmptyState text="Could not read your saved games." variant="roomy" />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void dashboard.refetch();
            void champions.refetch();
          }}
        >
          Retry
        </Button>
      </div>
    );
  }
  if (!dashboard.data) {
    return (
      <div className="col-span-full">
        <EmptyState text="Loading your games…" variant="roomy" />
      </div>
    );
  }

  // Champion select waits for a champion; the rest reads your history
  if (picking && champions.data) {
    return (
      <div className="col-span-full min-w-0">
        <PickRecords s={picking} stats={champions.data} queue={queue} account={account} />
      </div>
    );
  }

  const d = dashboard.data;
  if (d.totalGames === 0) {
    return (
      <div className="col-span-full">
        <EmptyState text={`No saved games for ${label} yet.`} variant="roomy" />
      </div>
    );
  }
  const afterGame = ["WaitingForStats", "PreEndOfGame", "EndOfGame"].includes(s?.phase ?? "");

  // shortcut: a sitting longer than the recent games the dashboard returns is cut off there
  const session = latestSession(uniqueGames(d.recentForm));
  const counted = session.filter((g) => !g.is_remake);
  const won = counted.filter((g) => g.win).length;
  const sum = (key: "kills" | "deaths" | "assists") => counted.reduce((n, g) => n + g[key], 0);

  return (
    <>
      {session.length > 0 && (
        <Panel variant="tile" className="col-span-full">
          <Title
            aside={
              <span className="text-caption text-lol-text">
                {label} · {formatTimeAgo(session[0].game_creation)}
              </span>
            }
          >
            Last session
          </Title>
          <div className="flex flex-wrap items-center gap-x-10 gap-y-3">
            {[
              ["Games", String(session.length)],
              ["Record", `${won}W ${counted.length - won}L`],
              ["KDA", kdaRatio(sum("kills"), sum("deaths"), sum("assists"))],
              ["Played", formatPlaytime(session.reduce((n, g) => n + g.game_duration, 0))],
            ].map(([name, value]) => (
              <div key={name}>
                <div className="text-title font-bold tabular-nums text-lol-text-bright">
                  {value}
                </div>
                <div className="text-caption text-lol-text">{name}</div>
              </div>
            ))}
            <ul className="ml-auto flex flex-wrap gap-1">
              {session.map((g) => (
                <li key={g.game_id}>
                  <Link
                    to={`/match/${g.game_id}`}
                    title={`${champData[g.champion_id]?.name ?? "Champion"} · ${g.win ? "Win" : "Loss"} · ${g.kills}/${g.deaths}/${g.assists}`}
                    className={`block border-b-2 pb-0.5 ${g.win ? "border-lol-win" : "border-lol-loss-text"}`}
                  >
                    <ChampionIcon championId={g.champion_id} size={36} className="rounded-tile" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      )}
      <Panel variant="tile">
        <Title
          aside={
            <span className="flex flex-col items-end leading-tight">
              <WinRate wins={d.wins} games={d.totalGames} queue={queue} />
              <span className="text-caption text-lol-text">all time</span>
            </span>
          }
        >
          {afterGame ? "Latest saved games" : "Recent games"}
        </Title>
        <ul className="flex flex-col">
          {d.recentForm.slice(0, 6).map((g) => (
            <li key={g.game_id} className="border-b border-lol-border/25 last:border-b-0">
              <Link
                to={`/match/${g.game_id}`}
                className="flex items-center gap-3 py-1.5 hover:bg-card-active"
              >
                <ChampionIcon championId={g.champion_id} size={36} className="rounded-tile" />
                <span
                  className={`w-10 font-display text-body font-bold ${g.win ? "text-lol-win" : "text-lol-loss-text"}`}
                >
                  {g.win ? "Win" : "Loss"}
                </span>
                <span className="min-w-0 flex-1 truncate text-body text-lol-text">
                  {champData[g.champion_id]?.name}
                </span>
                <span className="font-mono text-body tabular-nums text-lol-text-bright">
                  {g.kills}/{g.deaths}/{g.assists}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel variant="tile">
        <Title aside={<span className="text-caption text-lol-text">{label} · all time</span>}>
          Most played
        </Title>
        <ul className="flex flex-col">
          {d.topChampions.slice(0, 6).map((c) => (
            <li
              key={c.champion_id}
              className="flex items-center gap-3 border-b border-lol-border/25 py-1.5 last:border-b-0"
            >
              <ChampionIcon championId={c.champion_id} size={36} className="rounded-tile" />
              <span className="min-w-0 flex-1 truncate text-body text-lol-text-bright">
                {champData[c.champion_id]?.name}
              </span>
              <WinRate wins={c.wins} games={c.games} queue={queue} />
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

function AccountCard({ p, wide }: { p: ClientProfile; wide: boolean }) {
  return (
    <Panel
      variant="tile"
      className={`@container col-span-full flex flex-col [.col-span-full+&]:col-span-full! ${wide ? "" : "@min-[960px]:col-span-1"}`}
    >
      <Title>Signed in as</Title>
      <div className="mb-4 flex items-center gap-3">
        <SummonerIcon iconId={p.profileIconId} size={56} className="rounded-card" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-title font-semibold text-lol-text-bright">
            {p.gameName}
            {p.tagLine && <span className="text-fg-subtle">#{p.tagLine}</span>}
          </div>
          <div className="mt-1 flex items-center gap-2 text-caption text-lol-text">
            Lv {p.level}
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-active">
              <span
                className="block h-full rounded-item bg-lol-assist"
                style={{ width: `${p.xpPercent}%` }}
              />
            </span>
            {p.xpPercent}%
          </div>
        </div>
      </div>
      <dl className="grid flex-1 grid-cols-2 content-between gap-x-4 gap-y-3 @min-[560px]:grid-cols-4">
        <Fact label="Presence">{PRESENCE_LABEL[p.presence] ?? (p.presence || "—")}</Fact>
        <Fact label="Region">{p.region || "—"}</Fact>
        <Fact label="Client patch">{formatPatch(p.patch) || "—"}</Fact>
        {p.honorLevel != null && <Fact label="Honor level">{p.honorLevel}</Fact>}
        {p.blueEssence != null && <Fact label="Blue Essence">{formatNumber(p.blueEssence)}</Fact>}
        {p.rp != null && <Fact label="Riot Points">{formatNumber(p.rp)}</Fact>}
        {p.challengePoints != null && (
          <Fact label="Challenge points">
            {formatNumber(p.challengePoints)}
            {p.challengeLevel ? ` · ${p.challengeLevel.toLowerCase()}` : ""}
          </Fact>
        )}
        {p.ranked.length === 0 ? (
          <Fact label="Ranked">Unranked</Fact>
        ) : (
          p.ranked.map((r) => (
            <div key={r.queue} className="col-span-full">
              <Fact label={r.queue}>
                {r.tier} {r.division} · {r.lp} LP · {r.wins}W {r.losses}L
              </Fact>
            </div>
          ))
        )}
      </dl>
      {p.statusMessage && <p className="mt-3 text-body text-lol-text">{p.statusMessage}</p>}
    </Panel>
  );
}

// The Live tab while no game is running: what the client is doing, your own history for what comes next,
// and who is signed in
export function ClientStatePanel({
  session,
  client,
  phase,
  action,
}: {
  session: LiveSessionData | null;
  client: LcuStatus;
  phase: string | undefined;
  // What the finished match offers, at the end of the status band
  action?: ReactNode;
}) {
  const info = session ? describeClient(session) : describeOffline(client, phase);
  const picking = session?.phase === "ChampSelect";
  const profile = session?.profile;
  return (
    <div className="flex flex-col gap-3">
      <StatusBand info={info} s={session} action={action} />
      {/* Cards of one row share their height; champion select takes the full width */}
      <div className="@container">
        <div
          className={`grid gap-3 @min-[760px]:grid-cols-2 ${profile && !picking ? "@min-[960px]:grid-cols-3" : ""}`}
        >
          <Preparation s={session} />
          {profile && <AccountCard p={profile} wide={picking} />}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import type { LiveLog, LivePlayer, StoredLiveGame } from "../../../shared/api";
import { livePlayerKey } from "../../../shared/live-identity";
import { isArenaQueue } from "../../../shared/queues";
import { cleanSkillLog } from "../../../shared/skills";
import { spellChanges } from "../../../shared/match-extras";
import { fmtClock } from "../../lib/live";
import ChampionIcon from "../ChampionIcon";
import ItemIcon from "../ItemIcon";
import { MatchHeading } from "../MatchHeading";
import { Panel } from "../Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { LiveEvents } from "./LiveEvents";
import { LivePulse } from "./LivePulse";
import { LiveStatSeries } from "./LiveStatSeries";
import { LiveTrends } from "./LiveTrends";

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2 font-display text-body font-semibold text-lol-text-bright">{children}</div>
  );
}

function SkillOrder({ log: rawLog }: { log: NonNullable<StoredLiveGame["skillLog"]> }) {
  // Older recordings hold every flicker of the client's ability ranks, so clean them on the way in
  const log = useMemo(() => cleanSkillLog(rawLog), [rawLog]);
  return (
    <div>
      <Label>Skill order</Label>
      <p className="mb-2 text-caption text-lol-text">
        One box per skill point, in the order you took them, with the game time you took it.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {log.map((s, i) => (
          <span
            key={i}
            title={`${s.key} rank ${s.level} at ${fmtClock(s.t)}`}
            className="flex flex-col items-center rounded-tile border border-lol-border/50 bg-black/30 px-2 py-1"
          >
            <b className="font-display text-body text-lol-text-bright">{s.key}</b>
            <span className="text-caption font-mono tabular-nums text-lol-text">
              {fmtClock(s.t)}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

// Items gained, in order, grouped by the moment they were first seen
function BuildSteps({ log }: { log: Array<{ t: number; id: number; d: number }> }) {
  const groups: Array<{ t: number; ids: number[] }> = [];
  for (const e of log) {
    if (e.d <= 0) continue;
    const last = groups[groups.length - 1];
    const ids = Array<number>(e.d).fill(e.id);
    if (last && last.t === e.t) last.ids.push(...ids);
    else groups.push({ t: e.t, ids });
  }
  if (groups.length === 0)
    return <p className="text-body text-lol-text">No item changes recorded for this player.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {groups.map((g, i) => (
        <div key={i} className="flex flex-col items-center gap-1">
          <div className="flex gap-0.5">
            {g.ids.map((id, j) => (
              <span
                key={j}
                className="inline-flex rounded-tile border border-lol-border/50 bg-black/30 p-px"
              >
                <ItemIcon itemId={id} size={38} />
              </span>
            ))}
          </div>
          <span className="text-caption font-mono tabular-nums text-lol-text">{fmtClock(g.t)}</span>
        </div>
      ))}
    </div>
  );
}

// Your skill and purchase order in the running game, as far as the recorder has seen it
export function LiveOrder({ log }: { log: LiveLog | null }) {
  if (!log || (!log.skills.length && !log.items.length)) return null;
  return (
    <Panel variant="tile">
      {(log.from ?? 0) > 60 && (
        <p className="mb-3 text-caption text-lol-text">
          Recorded from {fmtClock(log.from ?? 0)}: earlier picks and purchases show that time.
        </p>
      )}
      <div className="grid gap-6 @min-[800px]:grid-cols-2">
        {log.skills.length > 0 && <SkillOrder log={log.skills} />}
        <div>
          <Label>Build order</Label>
          <BuildSteps log={log.items} />
        </div>
      </div>
    </Panel>
  );
}

// Every item a player gained, in the order they got it, grouped by the moment it was first seen
function BuildOrder({ data, players }: { data: StoredLiveGame; players: LivePlayer[] }) {
  const me = players.find((p) => p.isMe);
  const [who, setWho] = useState(() => (me ? livePlayerKey(me) : ""));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Label>Build order</Label>
        <Select value={who} onValueChange={setWho}>
          <SelectTrigger title="Whose build to show" className="h-8 px-3 text-body">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {players.map((p) => (
              <SelectItem key={livePlayerKey(p)} value={livePlayerKey(p)}>
                {p.championName} · {p.gameName || p.summonerName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <BuildSteps log={(data.itemLog ?? []).filter((e) => e.p === who)} />
    </div>
  );
}

function SpellChanges({ data }: { data: StoredLiveGame }) {
  const changes = spellChanges(data.spellLog ?? []);
  if (changes.length === 0) return null;
  const name = (key: string) => {
    const player = data.snapshot.players.find((p) => livePlayerKey(p) === key);
    return player ? `${player.championName} · ${player.gameName || player.summonerName}` : key;
  };
  return (
    <div>
      <Label>Summoner spell changes</Label>
      <ul className="flex flex-col gap-1 text-body text-lol-text">
        {changes.map((c, i) => (
          <li key={i}>
            <span className="mr-2 font-mono tabular-nums">{fmtClock(c.t)}</span>
            {name(c.p)}: {c.from} → <span className="text-lol-text-bright">{c.to}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DraftInfo({ cs }: { cs: NonNullable<StoredLiveGame["champSelect"]> }) {
  const row = (label: string, ids: number[]) =>
    ids.length > 0 && (
      <div className="flex items-center gap-2">
        <span className="w-[72px] text-caption text-lol-text">{label}</span>
        <div className="flex flex-wrap gap-1">
          {ids.map((id, i) => (
            <ChampionIcon key={`${id}-${i}`} championId={id} size={36} className="rounded-tile" />
          ))}
        </div>
      </div>
    );
  return (
    <div>
      <Label>Champion select</Label>
      <div className="flex flex-col gap-1.5">
        {row(
          "Your team",
          cs.myTeam.map((m) => m.championId).filter((id) => id > 0),
        )}
        {row(
          "Bench",
          cs.bench.map((b) => b.championId).filter((id) => id > 0),
        )}
        {row("Your bans", cs.bans.mine)}
        {row("Their bans", cs.bans.theirs)}
        {cs.rerollsRemaining != null && (
          <span className="text-caption text-lol-text">Rerolls left: {cs.rerollsRemaining}</span>
        )}
      </div>
    </div>
  );
}

// Everything the live tab recorded while a stored game was played. Renders nothing for games that were
// played without the app open.
export function LiveGameData({ gameId }: { gameId: number }) {
  const [data, setData] = useState<StoredLiveGame | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    // Wrapped so a missing method (stale preload) is a rejection instead of a render crash
    Promise.resolve()
      .then(() => window.api.getGameLiveData(gameId))
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [gameId]);

  if (!data) return null;
  const players = data.snapshot.players;
  const myTeam = players.find((p) => p.isMe)?.team;
  const allyTeam =
    (myTeam === "ORDER" || myTeam === "CHAOS") &&
    data.snapshot.game?.mode !== "CHERRY" &&
    !isArenaQueue(data.snapshot.game?.queueId) &&
    players.every((p) => p.team === "ORDER" || p.team === "CHAOS") &&
    players.some((p) => p.team !== myTeam)
      ? myTeam
      : "";
  const late = (data.firstSampleSec ?? 0) > 60;

  return (
    <div className="flex flex-col gap-8">
      <LivePulse
        events={data.snapshot.events}
        eventsAvailable={data.snapshot.eventsAvailable}
        players={players}
        allyTeam={allyTeam}
        clockSec={data.durationSec}
        finished
      />
      <section className="flex flex-col gap-3">
        <MatchHeading
          title="Live game data."
          note={
            late
              ? `Recorded from ${fmtClock(data.firstSampleSec ?? 0)}, earlier items are missing`
              : "Recorded live"
          }
        />
        <div className="flex flex-col gap-6 rounded-card border border-lol-border bg-lol-card p-5">
          {allyTeam && <LiveTrends history={data.series} allyTeam={allyTeam} />}
          {data.statSeries && <LiveStatSeries series={data.statSeries} />}
          {data.skillLog && data.skillLog.length > 0 && <SkillOrder log={data.skillLog} />}
          {data.itemLog && <BuildOrder data={data} players={players} />}
          <SpellChanges data={data} />
          {data.champSelect && <DraftInfo cs={data.champSelect} />}
        </div>
      </section>
      <LiveEvents
        events={data.snapshot.events}
        eventsAvailable={data.snapshot.eventsAvailable}
        players={players}
        allyTeam={allyTeam}
        mapNumber={data.snapshot.game?.mapNumber}
      />
    </div>
  );
}

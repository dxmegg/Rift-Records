import { useMemo, type ReactNode } from "react";
import type { LiveEvent, LivePlayer } from "../../../shared/api";
import { findPlayer, fmtClock, sideName, streakLabel } from "../../lib/live";
import ChampionIcon from "../ChampionIcon";
import { MatchHeading } from "../MatchHeading";
import { SIDE, Who, useLiveResolvers } from "./shared";

const WINDOW_SEC = 180;

type Pulse = {
  streaks: Array<{ player: LivePlayer; streak: number }>;
  recent: Record<string, number>;
  total: Record<string, number>;
  shutdowns: Record<string, number>;
  firstBlood: { player: LivePlayer; at: number; victim: LivePlayer | null } | null;
  aces: Record<string, number>;
  bestMulti: { player: LivePlayer; kills: number; at: number } | null;
  bestStreak: { player: LivePlayer; streak: number; at: number } | null;
  // Multikill events by size (2 = double ... 5 = penta)
  multis: Record<number, number>;
  // Kills of every champion, from the feed
  tally: Array<{ player: LivePlayer; kills: number; deaths: number }>;
  // The minute of the game with the most champion kills, both teams together
  busiest: { minute: number; kills: number } | null;
};

// Everything here is derived from the game's own event feed: who is on a run right now, who has been
// trading kills lately, and which moments stood out so far.
function computePulse(events: LiveEvent[], players: LivePlayer[], nowSec: number): Pulse {
  const key = (p: LivePlayer) => p.puuid || p.riotId || p.summonerName;
  const streak = new Map<string, number>();
  const kills = new Map<string, number>();
  const deaths = new Map<string, number>();
  const perMinute = new Map<number, number>();
  const pulse: Pulse = {
    streaks: [],
    recent: {},
    total: {},
    shutdowns: {},
    firstBlood: null,
    aces: {},
    bestMulti: null,
    bestStreak: null,
    multis: {},
    tally: [],
    busiest: null,
  };
  const sorted = [...events].sort((a, b) => a.time - b.time);

  for (const e of sorted) {
    if (e.name === "ChampionKill") {
      const killer = findPlayer(players, e.killer);
      const victim = findPlayer(players, e.victim);
      const minute = Math.floor(e.time / 60);
      perMinute.set(minute, (perMinute.get(minute) ?? 0) + 1);
      if (killer) {
        pulse.total[killer.team] = (pulse.total[killer.team] ?? 0) + 1;
        if (nowSec - e.time <= WINDOW_SEC)
          pulse.recent[killer.team] = (pulse.recent[killer.team] ?? 0) + 1;
        kills.set(key(killer), (kills.get(key(killer)) ?? 0) + 1);
        const run = (streak.get(key(killer)) ?? 0) + 1;
        streak.set(key(killer), run);
        if (!pulse.bestStreak || run > pulse.bestStreak.streak)
          pulse.bestStreak = { player: killer, streak: run, at: e.time };
      }
      if (victim) {
        deaths.set(key(victim), (deaths.get(key(victim)) ?? 0) + 1);
        // Ending a run of three or more is a shutdown for the killer's side
        if ((streak.get(key(victim)) ?? 0) >= 3 && killer)
          pulse.shutdowns[killer.team] = (pulse.shutdowns[killer.team] ?? 0) + 1;
        streak.set(key(victim), 0);
      }
    } else if (e.name === "FirstBlood") {
      const who = findPlayer(players, e.recipient ?? e.killer);
      if (who) {
        // The kill itself carries the victim, and is logged at the same moment
        const kill = sorted.find(
          (k) =>
            k.name === "ChampionKill" &&
            findPlayer(players, k.killer) === who &&
            Math.abs(k.time - e.time) < 1.5,
        );
        pulse.firstBlood = {
          player: who,
          at: e.time,
          victim: kill ? (findPlayer(players, kill.victim) ?? null) : null,
        };
      }
    } else if (e.name === "Multikill") {
      const p = findPlayer(players, e.killer);
      if (e.killStreak) pulse.multis[e.killStreak] = (pulse.multis[e.killStreak] ?? 0) + 1;
      if (p && e.killStreak && (!pulse.bestMulti || e.killStreak > pulse.bestMulti.kills))
        pulse.bestMulti = { player: p, kills: e.killStreak, at: e.time };
    } else if (e.name === "Ace" && e.acingTeam) {
      pulse.aces[e.acingTeam] = (pulse.aces[e.acingTeam] ?? 0) + 1;
    }
  }

  pulse.streaks = players
    .map((player) => ({ player, streak: streak.get(key(player)) ?? 0 }))
    .filter((s) => s.streak >= 2)
    .sort((a, b) => b.streak - a.streak);
  pulse.tally = players
    .map((player) => ({
      player,
      kills: kills.get(key(player)) ?? 0,
      deaths: deaths.get(key(player)) ?? 0,
    }))
    .filter((t) => t.kills > 0)
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  for (const [minute, n] of perMinute)
    if (!pulse.busiest || n > pulse.busiest.kills) pulse.busiest = { minute, kills: n };
  return pulse;
}

function Tile({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 border-t border-lol-border pt-2 pb-1" title={hint}>
      <div className="font-display text-label font-bold uppercase tracking-widest text-lol-text">
        {label}
      </div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

// Two numbers, yours and theirs, in the side colours used everywhere on the tab
function Versus({
  ally,
  enemy,
  suffix = "",
}: {
  ally: number | null;
  enemy: number | null;
  suffix?: string;
}) {
  return (
    <div className="flex items-baseline gap-2 font-mono text-section font-semibold tabular-nums">
      <span className={SIDE.ally.text}>
        {ally ?? "—"}
        {ally !== null && suffix}
      </span>
      <span className="text-title text-fg-subtle">:</span>
      <span className={SIDE.enemy.text}>
        {enemy ?? "—"}
        {enemy !== null && suffix}
      </span>
    </div>
  );
}

// Your share of a pair of numbers as a split line: blue for you, red for them, grey when both are zero
function ShareBar({ ally, enemy }: { ally: number; enemy: number }) {
  const total = ally + enemy;
  const share = total > 0 ? (ally / total) * 100 : 50;
  return (
    <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
      {total > 0 && (
        <>
          <i className={`block h-full ${SIDE.ally.bg}`} style={{ width: `${share}%` }} />
          <i className={`block h-full ${SIDE.enemy.bg}`} style={{ width: `${100 - share}%` }} />
        </>
      )}
    </div>
  );
}

// One side's champions in a row; the ones waiting to respawn are dimmed with their timer
function Roster({
  players,
  tone,
}: {
  players: LivePlayer[];
  tone: (typeof SIDE)["ally"] | (typeof SIDE)["enemy"];
}) {
  const { championId } = useLiveResolvers();
  return (
    <div className="flex items-center gap-1.5">
      {players.map((p) => {
        const id = championId(p);
        return (
          <span
            key={p.riotId || p.summonerName}
            title={`${p.championName}${p.isDead && !p.missing?.includes("respawnTimer") ? ` · back in ${Math.ceil(p.respawnTimer)}s` : ""}`}
            className={`relative inline-flex rounded-tile ring-1 ${tone.ring} ${p.isDead ? "opacity-40 grayscale" : ""}`}
          >
            {id != null && <ChampionIcon championId={id} size={30} className="rounded-tile" />}
            {p.isDead && p.respawnTimer > 0 && (
              <b className="absolute inset-0 flex items-center justify-center font-display text-caption text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
                {Math.ceil(p.respawnTimer)}
              </b>
            )}
          </span>
        );
      })}
    </div>
  );
}

export function LivePulse({
  events,
  eventsAvailable = true,
  players,
  allyTeam,
  clockSec,
  finished = false,
  part = "now",
}: {
  // Match highlights sit in their own panel, under your stats
  part?: "now" | "highlights";
  events: LiveEvent[];
  eventsAvailable?: boolean;
  players: LivePlayer[];
  allyTeam: string;
  clockSec: number;
  // A stored game: "now" is the end of the game and the wording looks back instead of at the moment
  finished?: boolean;
}) {
  const enemyTeam = allyTeam === "ORDER" ? "CHAOS" : "ORDER";
  const pulse = useMemo(() => computePulse(events, players, clockSec), [events, players, clockSec]);
  const groups = [...new Set(players.map((p) => p.team))];
  const neutral = !allyTeam;
  const alive = (team: string) => {
    const roster = teamPlayers(team);
    return roster.length && roster.every((p) => !p.missing?.includes("isDead"))
      ? roster.filter((p) => !p.isDead).length
      : null;
  };
  const teamPlayers = (team: string) => players.filter((p) => p.team === team);
  const longestRespawn = (team: string) => {
    const dead = teamPlayers(team).filter((p) => p.isDead && !p.missing?.includes("respawnTimer"));
    return dead.length ? `${Math.ceil(Math.max(...dead.map((p) => p.respawnTimer)))}s` : "—";
  };
  const minutes = clockSec / 60;
  const pace = (team: string) =>
    eventsAvailable && minutes > 0
      ? Math.round(((pulse.total[team] ?? 0) / minutes) * 10) / 10
      : null;
  const side = (p: LivePlayer) => (neutral ? null : p.team === allyTeam);
  const byGroup = (metric: (team: string) => number | null, suffix = "") =>
    neutral ? (
      <ul className="space-y-1 text-body text-lol-text">
        {groups.filter(Boolean).map((team) => (
          <li key={team}>
            {sideName(team)} · {metric(team) ?? "—"}
            {suffix}
          </li>
        ))}
        {groups.includes("") && (
          <li>
            Unassigned players · {metric("") ?? "—"}
            {suffix}
          </li>
        )}
      </ul>
    ) : (
      <Versus ally={metric(allyTeam)} enemy={metric(enemyTeam)} suffix={suffix} />
    );
  const kd = (a: number, b: number) => (
    <b className="font-display tabular-nums">
      <span className={SIDE.ally.text}>{a}</span>
      <span className="text-fg-subtle"> : </span>
      <span className={SIDE.enemy.text}>{b}</span>
    </b>
  );
  const multiParts = [
    [2, "double"],
    [3, "triple"],
    [4, "quadra"],
    [5, "penta"],
  ]
    .filter(([n]) => pulse.multis[n as number])
    .map(
      ([n, label]) =>
        `${pulse.multis[n as number]} ${label}${pulse.multis[n as number] > 1 ? "s" : ""}`,
    );

  if (part === "highlights")
    return (
      <div className="@container">
        <section className="flex flex-col gap-3">
          <MatchHeading title="Match highlights." />
          <div className="grid grid-cols-1 gap-x-4 gap-y-2 @min-[700px]:grid-cols-3">
            <Tile label="First blood">
              {pulse.firstBlood ? (
                <>
                  <Who
                    player={pulse.firstBlood.player}
                    fallback={pulse.firstBlood.player.championName}
                    ally={side(pulse.firstBlood.player)}
                    size={24}
                  />
                  <div className="mt-2 text-caption text-lol-text">
                    at <b className="text-lol-text-bright">{fmtClock(pulse.firstBlood.at)}</b>
                    {pulse.firstBlood.victim && (
                      <>
                        {" · "}took out{" "}
                        <b
                          className={
                            neutral
                              ? "text-lol-text-bright"
                              : side(pulse.firstBlood.victim)
                                ? SIDE.ally.text
                                : SIDE.enemy.text
                          }
                        >
                          {pulse.firstBlood.victim.championName}
                        </b>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-body text-lol-text">No first blood reported.</div>
              )}
            </Tile>

            <Tile
              label={finished ? "Best streak" : "Best streak so far"}
              hint="Longest run of kills without dying, this game"
            >
              {pulse.bestStreak && pulse.bestStreak.streak >= 2 ? (
                <>
                  <div className="flex items-center gap-2">
                    <Who
                      player={pulse.bestStreak.player}
                      fallback={pulse.bestStreak.player.championName}
                      ally={side(pulse.bestStreak.player)}
                    />
                    <b className="font-display text-body text-lol-crimson-bright">
                      {pulse.bestStreak.streak} kills
                    </b>
                  </div>
                  <div className="mt-2 text-caption text-lol-text">
                    without dying, reached at{" "}
                    <b className="text-lol-text-bright">{fmtClock(pulse.bestStreak.at)}</b>
                  </div>
                </>
              ) : (
                <div className="text-body text-lol-text">No run of two or more reported.</div>
              )}
            </Tile>

            <Tile label="Biggest multikill">
              {pulse.bestMulti ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Who
                      player={pulse.bestMulti.player}
                      fallback={pulse.bestMulti.player.championName}
                      ally={side(pulse.bestMulti.player)}
                    />
                    <b className="font-display text-body text-lol-crimson-bright">
                      {streakLabel(pulse.bestMulti.kills)}
                    </b>
                    <span className="text-caption text-lol-text">
                      at {fmtClock(pulse.bestMulti.at)}
                    </span>
                  </div>
                  <div className="mt-2 text-caption text-lol-text">
                    All multikills this game:{" "}
                    <b className="text-lol-text-bright">{multiParts.join(" · ")}</b>
                  </div>
                </>
              ) : (
                <div className="text-body text-lol-text">No multikills reported.</div>
              )}
            </Tile>
          </div>
        </section>
      </div>
    );

  return (
    <div className="@container">
      <section className="flex flex-col gap-3">
        <MatchHeading
          title="Pulse."
          note={
            !eventsAvailable
              ? "Event feed unavailable"
              : finished
                ? "From the recorded event feed"
                : "From available events"
          }
        />
        <div className="rounded-card border border-lol-border bg-lol-card p-5">
          <h3 className="mb-2 font-display text-title font-semibold text-lol-text-bright">
            {finished ? "At match end" : "Now"}
          </h3>
          <div className="grid grid-cols-1 gap-x-4 gap-y-2 @min-[460px]:grid-cols-2 @min-[900px]:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-2">
              <Tile
                label={
                  finished
                    ? `Kills, final ${WINDOW_SEC / 60} min`
                    : `Kills, last ${WINDOW_SEC / 60} min`
                }
                hint={`Champion kills by each team in the ${finished ? "last" : "most recent"} three minutes`}
              >
                {byGroup((team) => (eventsAvailable ? (pulse.recent[team] ?? 0) : null))}
                {!neutral && (
                  <ShareBar
                    ally={pulse.recent[allyTeam] ?? 0}
                    enemy={pulse.recent[enemyTeam] ?? 0}
                  />
                )}
                <div className="mt-1.5 text-caption text-lol-text">
                  Count of reported champion kills
                </div>
              </Tile>

              <Tile label="Kill pace" hint="Champion kills per minute over the whole game so far">
                {byGroup(pace, "/min")}
                {!neutral && (
                  <ShareBar ally={pulse.total[allyTeam] ?? 0} enemy={pulse.total[enemyTeam] ?? 0} />
                )}
                <div className="mt-1.5 text-caption text-lol-text">
                  {eventsAvailable &&
                    (neutral
                      ? "Reported kills"
                      : `${pulse.total[allyTeam] ?? 0} vs ${pulse.total[enemyTeam] ?? 0} reported kills`)}
                  {pulse.busiest && (
                    <>
                      {" · "}bloodiest minute {fmtClock(pulse.busiest.minute * 60)} with{" "}
                      {pulse.busiest.kills} {pulse.busiest.kills === 1 ? "kill" : "kills"}
                    </>
                  )}
                </div>
              </Tile>
            </div>

            <Tile
              label={finished ? "Alive at the end" : "Alive now"}
              hint="Champions that are not waiting to respawn"
            >
              {byGroup(alive)}
              {!neutral && (
                <>
                  <div className="mt-2 flex flex-col gap-1.5">
                    <Roster players={teamPlayers(allyTeam)} tone={SIDE.ally} />
                    <Roster players={teamPlayers(enemyTeam)} tone={SIDE.enemy} />
                  </div>
                  <div className="mt-1.5 text-caption text-lol-text">
                    Longest reported respawn · your team {longestRespawn(allyTeam)}, enemy{" "}
                    {longestRespawn(enemyTeam)}
                  </div>
                </>
              )}
            </Tile>

            <Tile
              label="Aces and shutdowns"
              hint="Team wipes, and kills that ended a three-kill run"
            >
              <div className="flex flex-col gap-2.5">
                <div>
                  <div className="flex items-baseline justify-between text-section">
                    <span className="text-caption text-lol-text">Aces</span>
                    {!eventsAvailable
                      ? "—"
                      : neutral
                        ? byGroup((team) => pulse.aces[team] ?? 0)
                        : kd(pulse.aces[allyTeam] ?? 0, pulse.aces[enemyTeam] ?? 0)}
                  </div>
                  <div className="text-caption text-fg-subtle">Whole team wiped out</div>
                </div>
                <div>
                  <div className="flex items-baseline justify-between text-section">
                    <span className="text-caption text-lol-text">Shutdowns</span>
                    {!eventsAvailable
                      ? "—"
                      : neutral
                        ? byGroup((team) => pulse.shutdowns[team] ?? 0)
                        : kd(pulse.shutdowns[allyTeam] ?? 0, pulse.shutdowns[enemyTeam] ?? 0)}
                  </div>
                  <div className="text-caption text-fg-subtle">A run of three kills cut short</div>
                </div>
              </div>
            </Tile>

            <Tile
              label={finished ? "On a run at the end" : "On a run"}
              hint="Champions with two or more kills since their last death"
            >
              {pulse.streaks.length === 0 ? (
                <div className="text-body text-lol-text">
                  {finished
                    ? "No recorded active streak."
                    : "No active streak in the available events."}
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {pulse.streaks.slice(0, 4).map(({ player, streak }) => (
                    <div
                      key={player.riotId || player.summonerName}
                      className="flex items-center gap-2"
                    >
                      <Who player={player} fallback={player.championName} ally={side(player)} />
                      <b className="font-display text-body text-lol-crimson-bright">
                        {streak} in a row
                      </b>
                    </div>
                  ))}
                </div>
              )}
              {pulse.tally.length > 0 && (
                <div className="mt-2.5 border-t border-lol-border/40 pt-2">
                  <div className="mb-1 font-display text-label font-bold uppercase tracking-widest text-lol-text">
                    Most kills
                  </div>
                  {pulse.tally.slice(0, 3).map(({ player, kills, deaths }) => (
                    <div
                      key={player.riotId || player.summonerName}
                      className="flex flex-wrap items-center justify-between gap-x-2 py-0.5"
                    >
                      <Who
                        player={player}
                        fallback={player.championName}
                        ally={side(player)}
                        size={20}
                      />
                      <span className="whitespace-nowrap text-caption font-mono tabular-nums text-lol-text">
                        <b className="text-lol-text-bright">{kills}</b>{" "}
                        {kills === 1 ? "kill" : "kills"} · {deaths}{" "}
                        {deaths === 1 ? "death" : "deaths"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Tile>
          </div>
        </div>
      </section>
    </div>
  );
}

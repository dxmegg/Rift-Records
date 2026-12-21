import { useState } from "react";
import type { ParsedParticipant } from "../../shared/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatNumber } from "../lib/format";
import { sidesOf, teamOf } from "../lib/matchPlayers";
import ChampionIcon from "./ChampionIcon";
import { FilterChip } from "./FilterChip";
import { MatchHeading } from "./MatchHeading";
import { GROUPS, hasData } from "./MatchCompareTable";

const METRICS = GROUPS.flatMap((group) =>
  group.rows.map((row) => ({ ...row, key: `${group.title}: ${row.label}`, group: group.title })),
);

const QUICK = [
  "Damage to champions",
  "Damage taken",
  "Damage healed",
  "Gold earned",
  "Vision score",
  "Crowd control score",
];

const SIDE_BAR = ["bg-lol-assist", "bg-lol-loss"] as const;
const SIDE_RING = ["ring-lol-assist", "ring-lol-loss"] as const;
const SIDE_TEXT = ["text-lol-assist", "text-lol-loss-text"] as const;
const sideName = (i: number, count: number) =>
  i === 0 ? "Your team" : count > 2 ? `Team ${i + 1}` : "Opponents";
// Sums only make sense for amounts; levels, records and single best hits are not additive
const additive = (m: { fmt?: "k"; label: string }) =>
  m.fmt === "k" && m.label !== "Largest critical strike";

function Legend({ sides }: { sides: number[] }) {
  return (
    <div className="flex items-center gap-4 text-caption text-lol-text">
      {sides.map((side, i) => (
        <span key={side} className="flex items-center gap-1.5">
          <span className={`size-2.5 rounded-full ${SIDE_BAR[i % 2]}`} />
          {sideName(i, sides.length)}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="size-2.5 rotate-45 border border-lol-text-bright" />
        Team average
      </span>
    </div>
  );
}

const kilo = (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)));
const TICKS = [0, 0.25, 0.5, 0.75, 1];

// Damage dealt against damage taken: where a player sits says whether they fought or soaked
function Scatter({
  players,
  sides,
  focus,
}: {
  players: ParsedParticipant[];
  sides: number[];
  focus: ParsedParticipant;
}) {
  // Headroom so icons at the maximum are not cut by the edge
  const maxDealt = Math.max(1, ...players.map((p) => p.totalDamageDealtToChampions)) * 1.08;
  const maxTaken = Math.max(1, ...players.map((p) => p.totalDamageTaken)) * 1.08;
  const pos = (dealt: number, taken: number) => ({
    left: `${(dealt / maxDealt) * 100}%`,
    bottom: `${(taken / maxTaken) * 100}%`,
  });
  const averages = sides.map((side) => {
    const team = players.filter((p) => teamOf(p) === side);
    const n = Math.max(1, team.length);
    return {
      side,
      dealt: team.reduce((a, p) => a + p.totalDamageDealtToChampions, 0) / n,
      taken: team.reduce((a, p) => a + p.totalDamageTaken, 0) / n,
    };
  });
  const sideIndex = (p: ParsedParticipant) => Math.max(0, sides.indexOf(teamOf(p))) % 2;
  return (
    <div className="flex flex-col gap-3 rounded-card border border-lol-border bg-lol-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body text-lol-text">
          Up is more damage taken, right is more damage dealt
        </span>
        <Legend sides={sides} />
      </div>
      <div className="grid h-[360px] grid-cols-[56px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_28px] gap-x-2">
        <div className="relative my-4">
          {TICKS.map((t) => (
            <span
              key={t}
              className="absolute right-0 translate-y-1/2 text-caption tabular-nums text-lol-text"
              style={{ bottom: `${t * 100}%` }}
            >
              {kilo(maxTaken * t)}
            </span>
          ))}
          <span className="absolute -top-6 right-0 text-caption font-semibold text-lol-text-bright">
            Taken
          </span>
        </div>
        <div className="relative mx-4 my-4 border-b border-l border-lol-border">
          {TICKS.slice(1).map((t) => (
            <span
              key={`h${t}`}
              className="absolute inset-x-0 border-t border-dashed border-lol-border/60"
              style={{ bottom: `${t * 100}%` }}
            />
          ))}
          {TICKS.slice(1).map((t) => (
            <span
              key={`v${t}`}
              className="absolute inset-y-0 border-l border-dashed border-lol-border/60"
              style={{ left: `${t * 100}%` }}
            />
          ))}
          {averages.map((a, i) => (
            <div
              key={a.side}
              title={`${sideName(i, sides.length)} average: ${formatNumber(a.dealt)} dealt, ${formatNumber(a.taken)} taken`}
              className="absolute -translate-x-1/2 translate-y-1/2"
              style={pos(a.dealt, a.taken)}
            >
              <span
                className={`block size-3 rotate-45 border-2 bg-lol-card ${i % 2 === 0 ? "border-lol-assist" : "border-lol-loss"}`}
              />
            </div>
          ))}
          {players.map((p) => {
            const isFocus = p.participantId === focus.participantId;
            return (
              <div
                key={p.participantId}
                title={`${p.summonerName}: ${formatNumber(p.totalDamageDealtToChampions)} dealt, ${formatNumber(p.totalDamageTaken)} taken`}
                className={`absolute -translate-x-1/2 translate-y-1/2 ${isFocus ? "z-10" : ""}`}
                style={pos(p.totalDamageDealtToChampions, p.totalDamageTaken)}
              >
                <ChampionIcon
                  championId={p.championId}
                  size={isFocus ? 48 : 40}
                  className={`rounded-full ring-2 ${isFocus ? "size-12 ring-4" : "size-10"} ${SIDE_RING[sideIndex(p)]}`}
                />
              </div>
            );
          })}
        </div>
        <span />
        <div className="relative mx-4">
          {TICKS.map((t) => (
            <span
              key={t}
              className="absolute top-1.5 -translate-x-1/2 text-caption tabular-nums text-lol-text"
              style={{ left: `${t * 100}%` }}
            >
              {kilo(maxDealt * t)}
            </span>
          ))}
        </div>
      </div>
      <div className="text-right text-caption font-semibold text-lol-text-bright">
        Dealt to champions
      </div>
    </div>
  );
}

// One stat of the match for every player, the two teams side by side
export function MatchGraphs({
  players,
  home,
  focus,
  abyss,
}: {
  players: ParsedParticipant[];
  home: ParsedParticipant | undefined;
  focus: ParsedParticipant;
  abyss: boolean;
}) {
  const [key, setKey] = useState("Damage dealt: Damage to champions");
  // Only what this game recorded: Howling Abyss rows stay out of a Summoner's Rift game
  const metrics = METRICS.filter((m) => hasData(m.value, players, abyss));
  const metric = metrics.find((m) => m.key === key) ?? metrics[0] ?? METRICS[0];
  const sides = sidesOf(players, home);
  const val = (p: ParsedParticipant) => metric.value(p) ?? 0;
  const max = Math.max(1, ...players.map(val));
  const best = Math.max(...players.map(val));
  const showTotals = additive(metric);
  const quick = QUICK.map((label) => metrics.find((m) => m.label === label)).filter(
    (m): m is (typeof metrics)[number] => !!m,
  );
  const ranked = [...players].sort((a, b) => val(b) - val(a));
  const leader = ranked[0];
  const avg = (side: number) => {
    const team = players.filter((p) => teamOf(p) === side);
    return team.length ? team.reduce((a, p) => a + val(p), 0) / team.length : 0;
  };
  const averages = sides.map(avg);
  // How far the first team's average is from the second's, in per cent of the second's
  const gap = sides.length === 2 && averages[1] > 0 ? (averages[0] / averages[1] - 1) * 100 : null;
  const rank = ranked.findIndex((p) => p.participantId === focus.participantId) + 1;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <MatchHeading title="Player by player." note="Bars share one scale across both teams" />
          <Select value={metric.key} onValueChange={setKey}>
            <SelectTrigger aria-label="Statistic" className="ml-auto w-[280px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {metrics.map((m) => (
                <SelectItem key={m.key} value={m.key}>
                  {m.key}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap gap-2">
          {quick.map((m) => (
            <FilterChip key={m.key} active={m.key === metric.key} onClick={() => setKey(m.key)}>
              {m.label}
            </FilterChip>
          ))}
        </div>
        {leader && (
          <div className="grid grid-cols-1 gap-3 @min-[700px]:grid-cols-3">
            <div className="flex items-center gap-3 rounded-card border border-lol-border bg-lol-card p-4">
              <ChampionIcon
                championId={leader.championId}
                size={52}
                className="size-13 rounded-tile"
              />
              <div className="min-w-0">
                <div className="text-caption text-lol-text">Highest</div>
                <div className="truncate text-title font-semibold text-lol-text-bright">
                  {leader.summonerName}
                </div>
              </div>
              <span className="ml-auto font-display text-section font-bold tabular-nums text-lol-gold-light">
                {formatNumber(val(leader))}
              </span>
            </div>
            {gap != null && (
              <div className="flex items-center justify-between gap-3 rounded-card border border-lol-border bg-lol-card p-4">
                <div>
                  <div className="text-caption text-lol-text">Average per player</div>
                  <div className="text-title font-semibold text-lol-text-bright">
                    Your team vs opponents
                  </div>
                </div>
                <span
                  className={`font-display text-section font-bold tabular-nums ${gap >= 0 ? "text-lol-win" : "text-lol-loss-text"}`}
                >
                  {gap >= 0 ? "+" : ""}
                  {gap.toFixed(0)}%
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 rounded-card border border-lol-border bg-lol-card p-4">
              <div className="min-w-0">
                <div className="text-caption text-lol-text">Picked player</div>
                <div className="truncate text-title font-semibold text-lol-text-bright">
                  {focus.summonerName}
                </div>
              </div>
              <span className="font-display text-section font-bold tabular-nums text-lol-text-bright">
                #{rank}
                <span className="text-body font-medium text-lol-text"> of {players.length}</span>
              </span>
            </div>
          </div>
        )}
        <div className="grid grid-cols-1 items-stretch gap-5 @min-[1000px]:grid-cols-2">
          {sides.map((side, i) => {
            const team = players.filter((p) => teamOf(p) === side).sort((a, b) => val(b) - val(a));
            const total = team.reduce((a, p) => a + val(p), 0);
            return (
              <div
                key={side}
                className="flex flex-col gap-1 rounded-card border border-lol-border bg-lol-card p-4"
              >
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <span
                    className={`flex items-center gap-2 text-body font-semibold ${SIDE_TEXT[i % 2]}`}
                  >
                    <span className={`size-2 rounded-full ${SIDE_BAR[i % 2]}`} />
                    {sideName(i, sides.length)}
                  </span>
                  {showTotals && (
                    <span className="text-body tabular-nums text-lol-text">
                      Team total{" "}
                      <span className="font-semibold text-lol-text-bright">
                        {formatNumber(total)}
                      </span>
                    </span>
                  )}
                </div>
                {team.map((p) => {
                  const value = metric.value(p);
                  const isFocus = p.participantId === focus.participantId;
                  const isBest = value != null && value === best && best > 0;
                  return (
                    <div
                      key={p.participantId}
                      className={`grid h-11 items-center gap-3 rounded-tile px-2 ${
                        showTotals
                          ? "grid-cols-[28px_minmax(0,150px)_minmax(0,1fr)_76px_44px]"
                          : "grid-cols-[28px_minmax(0,150px)_minmax(0,1fr)_76px]"
                      } ${isFocus ? "bg-card-active" : ""}`}
                    >
                      <ChampionIcon
                        championId={p.championId}
                        size={36}
                        className="size-9 rounded-tile"
                      />
                      <span
                        title={p.summonerName}
                        className={`truncate text-body ${isFocus ? "font-semibold" : ""} text-lol-text-bright`}
                      >
                        {p.summonerName}
                      </span>
                      <div className="relative h-2.5 rounded-sm bg-white/[0.06]">
                        <span
                          title="Team average"
                          className="absolute -top-1 bottom-[-4px] z-10 w-0.5 rounded-full bg-lol-text-bright/70"
                          style={{ left: `${Math.min(100, (averages[i] / max) * 100)}%` }}
                        />
                        <div
                          className={`grow-x h-2.5 origin-left rounded-sm ${SIDE_BAR[i % 2]} ${isFocus || isBest ? "" : "opacity-70"}`}
                          style={{ width: `${(val(p) / max) * 100}%` }}
                        />
                      </div>
                      <span
                        className={`text-right font-mono text-body tabular-nums ${
                          isBest ? "font-semibold text-lol-gold-light" : "text-lol-text-bright"
                        }`}
                      >
                        {value == null ? "—" : formatNumber(value)}
                      </span>
                      {showTotals && (
                        <span
                          title="Share of the team total"
                          className="text-right text-caption tabular-nums text-lol-text"
                        >
                          {total > 0 ? `${Math.round((val(p) / total) * 100)}%` : "—"}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <MatchHeading
          title="Who dealt it and who took it."
          note="Fighters sit top right, soakers top left"
        />
        <Scatter players={players} sides={sides} focus={focus} />
      </section>
    </div>
  );
}

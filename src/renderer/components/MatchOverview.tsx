import type { ReactNode } from "react";
import type { MatchDetail, ParsedParticipant, TimelineData } from "../../shared/api";
import { deathInsights } from "../../shared/match-insights";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { formatNumber } from "../lib/format";
import { sidesOf, sum, teamOf } from "../lib/matchPlayers";
import ChampionIcon from "./ChampionIcon";
import { MatchHeading } from "./MatchHeading";
import { CountUp } from "./CountUp";
import { EmptyState } from "./EmptyState";
import { verdictParts } from "./MatchVerdict";
import { Panel } from "./Panel";
import { TeamObjectives } from "./TeamObjectives";
import { ordinal } from "./ScoreBreakdownTooltip";

type Card = { tone: "good" | "bad"; title: string; text: string };

const TONE = {
  good: "bg-lol-win/10 text-lol-win",
  bad: "bg-lol-loss/10 text-lol-loss-text",
} as const;

// What stood out, in cards: the best and worst part of the rating, then the deaths
function stoodOut(
  focus: ParsedParticipant,
  lobby: number,
  timeline: TimelineData | null | undefined,
  durationSeconds: number,
): Card[] {
  const cards: Card[] = [];
  const parts = verdictParts(focus, lobby);
  if (parts?.good)
    cards.push({
      tone: "good",
      title: `${parts.good.label}, ${ordinal(parts.good.rank)} of ${parts.good.size}`,
      text: "The best placing of any part of the rating.",
    });
  if (parts?.bad)
    cards.push({
      tone: "bad",
      title: `${parts.bad.label} cost the most`,
      text: `${parts.bad.lost} points short of full credit.`,
    });
  if (timeline && timeline.frames.length > 0) {
    const [first, ...rest] = deathInsights(
      timeline.events,
      focus.participantId,
      durationSeconds * 1000,
    );
    cards.push({
      tone: focus.deaths === 0 ? "good" : "bad",
      title: first.replace(/\.$/, ""),
      text: rest.join(" "),
    });
  }
  return cards;
}

const SPLIT_COLORS = ["bg-lol-gold", "bg-lol-assist", "bg-lol-text"];

const ROWS: Array<{ label: string; get: (p: ParsedParticipant) => number }> = [
  { label: "Kills", get: (p) => p.kills },
  { label: "Damage", get: (p) => p.totalDamageDealtToChampions },
  { label: "Healing", get: (p) => p.totalHeal },
  { label: "Crowd control", get: (p) => Math.round(p.timeCcOthers ?? 0) },
  { label: "Gold", get: (p) => p.goldEarned },
  { label: "CS", get: (p) => p.cs },
];

const AWARDS: Array<{ label: string; get: (p: ParsedParticipant) => number }> = [
  { label: "Most damage", get: (p) => p.totalDamageDealtToChampions },
  { label: "Best tank", get: (p) => p.totalDamageTaken },
  { label: "Most kills", get: (p) => p.kills },
  { label: "Best KDA", get: (p) => (p.kills + p.assists) / Math.max(1, p.deaths) },
  { label: "Most healing", get: (p) => p.totalHeal },
  { label: "Most control", get: (p) => p.timeCcOthers ?? 0 },
];

// Damage split by type, only when every player of the team has it (live-recorded games)
function typeSplit(team: ParsedParticipant[]) {
  const total = (get: (p: ParsedParticipant) => number | null | undefined) =>
    team.some((p) => get(p) == null) ? null : sum(team, (p) => get(p) ?? 0);
  const physical = total((p) => p.physicalDamageToChampions);
  const magic = total((p) => p.magicDamageToChampions);
  const trueDmg = total((p) => p.trueDamageToChampions);
  if (physical == null || magic == null || trueDmg == null) return null;
  const all = physical + magic + trueDmg;
  return all > 0 ? { all, parts: [physical, magic, trueDmg] } : null;
}

export function MatchOverview({
  players,
  home,
  focus,
  durationSeconds,
  timeline,
  timelineLoading,
  objectives,
  bans,
  children,
}: {
  players: ParsedParticipant[];
  home: ParsedParticipant | undefined;
  focus: ParsedParticipant;
  durationSeconds: number;
  timeline: TimelineData | null | undefined;
  timelineLoading: boolean;
  objectives: MatchDetail["teams"];
  bans: MatchDetail["bans"];
  // Post-game block of the match, when it has one
  children?: ReactNode;
}) {
  const champData = useChampionData();
  const sides = sidesOf(players, home);
  const teams = sides.map((side) => players.filter((p) => teamOf(p) === side));
  const cards = stoodOut(focus, players.length, timeline, durationSeconds);
  const twoTeams = teams.length === 2;
  const splits = teams.map(typeSplit);
  const hasTimeline = !!timeline && timeline.frames.length > 0;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-x-5 gap-y-8 @min-[1000px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          <section className="flex flex-col gap-3">
            <MatchHeading
              title="What stood out."
              note={hasTimeline ? "From the score and the deaths" : "From the score"}
            />
            {cards.length === 0 ? (
              <EmptyState
                text={
                  timelineLoading
                    ? "Loading..."
                    : "Nothing stands out here: no rating parts to rank, and no timeline saved."
                }
              />
            ) : (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(160px,100%),1fr))] gap-3">
                {cards.map((card) => (
                  <div
                    key={card.title}
                    className="rounded-card border border-lol-border bg-lol-card p-4"
                  >
                    <div
                      className={`inline-block rounded-tile px-2 py-0.5 font-display text-body font-semibold ${TONE[card.tone]}`}
                    >
                      {card.title}
                    </div>
                    {card.text && <p className="mt-2 text-body text-lol-text">{card.text}</p>}
                  </div>
                ))}
              </div>
            )}
            {!hasTimeline && !timelineLoading && (
              <p className="text-caption text-lol-text">
                No timeline saved for this game, so there is no death analysis. The app downloads it
                while the League client is open.
              </p>
            )}
          </section>

          {twoTeams && <TeamObjectives sides={sides} teams={objectives} bans={bans} />}
          {twoTeams && (
            <section className="flex flex-col gap-3">
              <MatchHeading title="Your team against theirs." note="Where it was won" />
              <Panel variant="muted" className="flex flex-col gap-7 !bg-lol-card p-6">
                {ROWS.map((row) => {
                  const [a, b] = teams.map((team) => sum(team, row.get));
                  return (
                    <div
                      key={row.label}
                      className="grid grid-cols-[84px_minmax(0,1fr)_84px] items-center gap-4"
                    >
                      <span className="font-display text-title font-semibold tabular-nums text-lol-assist">
                        <CountUp value={formatNumber(a)} />
                      </span>
                      <div>
                        <div className="mb-1.5 text-center text-body text-lol-text">
                          {row.label}
                        </div>
                        <div className="flex h-3 gap-0.5">
                          <span
                            className="grow-x block origin-right rounded-l-sm bg-lol-assist"
                            style={{ width: `${(a / Math.max(1, a + b)) * 100}%` }}
                          />
                          <span
                            className="grow-x block rounded-r-sm bg-lol-loss"
                            style={{ width: `${(b / Math.max(1, a + b)) * 100}%` }}
                          />
                        </div>
                      </div>
                      <span className="text-right font-display text-title font-semibold tabular-nums text-lol-loss-text">
                        <CountUp value={formatNumber(b)} />
                      </span>
                    </div>
                  );
                })}
              </Panel>
            </section>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          {splits.some(Boolean) && (
            <section className="flex flex-col gap-3">
              <MatchHeading title="Damage by type." />
              <div className="flex flex-col gap-4 rounded-card border border-lol-border bg-lol-card p-4">
                {teams.map((team, i) => {
                  const split = splits[i];
                  if (!split) return null;
                  return (
                    <div key={sides[i]}>
                      <div className="mb-1.5 flex justify-between text-body">
                        <span className="text-lol-text-bright">
                          {i === 0 ? "Your team" : "Opponents"}
                        </span>
                        <span className="tabular-nums text-lol-text">
                          {formatNumber(split.all)}
                        </span>
                      </div>
                      <div className="flex h-3 gap-0.5 overflow-hidden rounded-sm">
                        {split.parts.map((part, k) => (
                          <span
                            key={k}
                            title={`${["Physical", "Magic", "True"][k]}: ${formatNumber(part)} (${Math.round((part / split.all) * 100)}%)`}
                            className={`grow-x block origin-left ${SPLIT_COLORS[k]}`}
                            style={{ width: `${(part / split.all) * 100}%` }}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
                <div className="flex gap-4 text-caption text-lol-text">
                  {["Physical", "Magic", "True"].map((name, k) => (
                    <span key={name} className="flex items-center gap-1.5">
                      <span className={`size-2 rounded-full ${SPLIT_COLORS[k]}`} />
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            </section>
          )}
          <section className="flex flex-col gap-3">
            <MatchHeading title="Awards." note="Best of the match" />
            <div className="grid grid-cols-1 gap-3 @min-[460px]:grid-cols-2">
              {AWARDS.map((award) => {
                const top = [...players].sort((x, y) => award.get(y) - award.get(x))[0];
                if (!top || award.get(top) <= 0) return null;
                return (
                  <div
                    key={award.label}
                    className="flex items-center gap-3 rounded-card border border-lol-border bg-lol-card p-3"
                  >
                    <ChampionIcon
                      championId={top.championId}
                      size={48}
                      className="size-12 rounded-tile"
                    />
                    <div className="min-w-0">
                      <div className="text-caption text-lol-text">{award.label}</div>
                      <div className="truncate text-body font-semibold text-lol-text-bright">
                        {top.summonerName}
                      </div>
                      <div className="truncate text-caption text-lol-text">
                        {getChampionName(champData, top.championId)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
      {children}
    </div>
  );
}

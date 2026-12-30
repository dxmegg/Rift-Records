import { useEffect, useRef, useState } from "react";
import type { TimelineData, TimelineEvent, TimelineFrame } from "../../shared/api";
import { minimapForGameMode } from "../../shared/queues";
import { formatAxis, formatDuration, formatNumber } from "../lib/format";
import { objectiveName, type MatchMoment } from "../lib/matchMoments";
import type { parseParticipants } from "../lib/participants";
import { EmptyState } from "./EmptyState";
import { FilterChip } from "./FilterChip";
import { MatchDeaths } from "./MatchDeaths";
import { MatchHeading } from "./MatchHeading";
import { MatchPlayerTimeline } from "./MatchPlayerTimeline";
import { SmoothChart } from "./ui/chart";

type Player = ReturnType<typeof parseParticipants>[number];

const MAP_SIZE = 512;

// Game units to SVG units along one axis of the minimap
const toMap = (v: number, min: number, max: number) => ((v - min) / (max - min)) * MAP_SIZE;

// Team total minus enemy total at every frame
function teamLead(frames: TimelineFrame[], mine: Set<number>, key: "gold" | "xp" | "cs") {
  const byTime = new Map<number, number>();
  for (const f of frames) {
    const value = (f[key] ?? 0) * (mine.has(f.participant_id) ? 1 : -1);
    byTime.set(f.timestamp_ms, (byTime.get(f.timestamp_ms) ?? 0) + value);
  }
  return [...byTime].sort((a, b) => a[0] - b[0]).map(([ms, value]) => ({ ms, value }));
}

const signed = (v: number) => `${v > 0 ? "+" : ""}${formatNumber(v)}`;
const signedCompact = (v: number) => `${v > 0 ? "+" : ""}${formatAxis(v)}`;

type Moment = { ms: number; ours: boolean; text: string };

// Towers, inhibitors, epic monsters and shutdowns, each on the side of the team that got it
function keyMoments(events: TimelineEvent[], mine: Set<number>, myTeam: number | undefined) {
  return events.flatMap((e): Moment[] => {
    const at = e.timestamp_ms;
    if (e.event_type === "BUILDING_KILL") {
      // team_id is the team that lost the building
      const text = objectiveName(e);
      return text ? [{ ms: at, ours: e.team_id !== myTeam, text }] : [];
    }
    // A champion kill goes by its victim: a turret or minion kill still counts for the other team
    const ours =
      e.event_type === "CHAMPION_KILL" ? !mine.has(e.victim_id ?? 0) : mine.has(e.killer_id ?? 0);
    if (e.event_type === "ELITE_MONSTER_KILL") {
      const text = objectiveName(e);
      return text ? [{ ms: at, ours, text }] : [];
    }
    if (e.event_type === "CHAMPION_KILL" && e.shutdown_bounty) {
      return [{ ms: at, ours, text: `Shutdown ${formatNumber(e.shutdown_bounty)}g` }];
    }
    return [];
  });
}

function LeadChart({
  title,
  lead,
  moments = [],
  selectedMs,
}: {
  title: string;
  lead: ReturnType<typeof teamLead>;
  moments?: Moment[];
  selectedMs?: number;
}) {
  const peak = Math.max(1, ...lead.map((p) => Math.abs(p.value)));
  const last = lead.at(-1)?.value ?? 0;
  // Each moment goes to the first frame at or after it
  const byPoint = new Map<number, Moment[]>();
  for (const moment of moments) {
    const found = lead.findIndex((p) => p.ms >= moment.ms);
    const index = found < 0 ? lead.length - 1 : found;
    byPoint.set(index, [...(byPoint.get(index) ?? []), moment]);
  }
  const markers = [...byPoint].map(([index, list]) => ({
    index,
    color: list[0].ours ? "var(--theme-win)" : "var(--theme-loss)",
  }));
  if (selectedMs != null && lead.length > 0) {
    const index = lead.findIndex((point) => point.ms >= selectedMs);
    markers.push({
      index: index < 0 ? lead.length - 1 : index,
      color: "var(--theme-text-bright)",
    });
  }
  return (
    <div className="flex flex-col rounded-card border border-lol-border bg-lol-card p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-body font-semibold text-lol-text-bright">{title}</span>
        <span
          className={`font-display text-title font-semibold tabular-nums ${
            last >= 0 ? "text-lol-win" : "text-lol-loss-text"
          }`}
        >
          {signed(last)}
        </span>
      </div>
      <SmoothChart
        points={lead.map((p, i) => ({
          label: formatDuration(Math.round(p.ms / 1000)),
          games: 0,
          value: p.value,
          color: p.value >= 0 ? "var(--theme-win)" : "var(--theme-loss)",
          detail: [
            p.value >= 0 ? "Your team ahead" : "Your team behind",
            ...(byPoint.get(i) ?? []).map((m) => `${m.text} (${m.ours ? "yours" : "theirs"})`),
          ].join(" · "),
        }))}
        yMin={-peak}
        yMax={peak}
        ticks={[-peak, 0, peak]}
        refValue={0}
        format={signedCompact}
        tipFormat={formatNumber}
        height={150}
        markers={markers}
      />
    </div>
  );
}

export function MatchTimeline({
  data,
  players,
  gameMode,
  playerId,
  viewerTeamId,
  moment,
}: {
  playerId: number;
  viewerTeamId: number;
  data: TimelineData;
  players: Player[];
  gameMode?: string | null;
  moment?: MatchMoment;
}) {
  const minimap = minimapForGameMode(gameMode);
  const [showPath, setShowPath] = useState(false);
  const momentHeading = useRef<HTMLHeadingElement>(null);
  const selectedEvent =
    moment && data.events.find((event) => event.event_index === moment.eventIndex);
  useEffect(() => {
    momentHeading.current?.focus({ preventScroll: true });
    momentHeading.current?.scrollIntoView({ block: "nearest" });
  }, [moment]);

  const mine = new Set(
    players.filter((p) => p.teamId === viewerTeamId).map((p) => p.participantId),
  );
  const byId = new Map(players.map((p) => [p.participantId, p]));
  const name = (id: number | null) => byId.get(id ?? 0)?.summonerName ?? "Turret or minion";
  const focus = byId.get(playerId) ?? players[0];
  const kills = data.events.filter(
    (e) => e.event_type === "CHAMPION_KILL" && e.position_x != null && e.position_y != null,
  );

  // One position a minute, so the lines between them are only a guide
  const path = data.frames.filter(
    (f) => f.participant_id === focus.participantId && f.position_x != null && f.position_y != null,
  );
  const at = (x: number, y: number) =>
    minimap
      ? {
          x: toMap(x, minimap.min[0], minimap.max[0]),
          // Game coordinates grow upwards, SVG grows downwards
          y: MAP_SIZE - toMap(y, minimap.min[1], minimap.max[1]),
        }
      : { x: 0, y: 0 };
  const onPath = showPath && path.length > 0;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <MatchHeading title="Team lead." note="Above zero your team is ahead" />
        {moment && selectedEvent && (
          <h3
            ref={momentHeading}
            tabIndex={-1}
            className="flex flex-wrap gap-x-3 rounded-tile border border-lol-border bg-lol-card px-4 py-3 text-title text-lol-text-bright focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="tabular-nums">
              {formatDuration(Math.floor(selectedEvent.timestamp_ms / 1000))}
            </span>
            <span>{moment.label}</span>
          </h3>
        )}
        {data.frames.length ? (
          <div className="grid grid-cols-1 gap-5 @min-[760px]:grid-cols-3">
            <LeadChart
              title="Gold"
              lead={teamLead(data.frames, mine, "gold")}
              moments={keyMoments(data.events, mine, viewerTeamId)}
              selectedMs={selectedEvent?.timestamp_ms}
            />
            <LeadChart title="XP" lead={teamLead(data.frames, mine, "xp")} />
            <LeadChart title="CS" lead={teamLead(data.frames, mine, "cs")} />
          </div>
        ) : (
          <EmptyState text="No team lead samples were saved." />
        )}
      </section>
      <div className="grid grid-cols-1 items-start gap-x-5 gap-y-8 @min-[1100px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="flex min-w-0 flex-col gap-3">
          <MatchHeading
            title={onPath ? "Path." : "Kill map."}
            note={
              onPath
                ? `Where ${focus.summonerName} stood each minute`
                : `${kills.length} champion kills`
            }
          />
          <div className="flex flex-col gap-3 rounded-card border border-lol-border bg-lol-card p-4">
            {path.length > 0 && (
              <div className="flex gap-2">
                <FilterChip active={!onPath} onClick={() => setShowPath(false)}>
                  Kills
                </FilterChip>
                <FilterChip active={onPath} onClick={() => setShowPath(true)}>
                  Path
                </FilterChip>
              </div>
            )}
            <div
              className={`flex-wrap gap-x-5 gap-y-1 text-caption text-lol-text ${onPath ? "hidden" : "flex"}`}
            >
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-lol-win" />
                Your team's kills
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-lol-loss" />
                Enemy kills
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border-2 border-lol-text-bright" />
                {focus.summonerName}
              </span>
            </div>
            {!minimap ? (
              <EmptyState text="No map image for this game mode yet." />
            ) : (
              <svg
                viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
                className="mx-auto block w-full max-w-[560px] rounded-tile"
                role="img"
                aria-label={
                  onPath
                    ? `Map of where ${focus.summonerName} stood`
                    : `Map of ${kills.length} champion kills`
                }
              >
                <image href={minimap.image} width={MAP_SIZE} height={MAP_SIZE} />
                {onPath && (
                  <polyline
                    points={path
                      .map((f) => at(f.position_x ?? 0, f.position_y ?? 0))
                      .map((p) => `${p.x},${p.y}`)
                      .join(" ")}
                    fill="none"
                    stroke="var(--theme-text-bright)"
                    strokeOpacity={0.35}
                    strokeWidth={2}
                  />
                )}
                {onPath &&
                  path.map((f) => {
                    const p = at(f.position_x ?? 0, f.position_y ?? 0);
                    const minute = Math.round(f.timestamp_ms / 60_000);
                    return (
                      <g
                        key={f.frame_index}
                        data-tip={formatDuration(Math.round(f.timestamp_ms / 1000))}
                      >
                        <circle cx={p.x} cy={p.y} r={10} fill="var(--theme-card)" />
                        <text
                          x={p.x}
                          y={p.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={11}
                          fill="var(--theme-text-bright)"
                        >
                          {minute}
                        </text>
                      </g>
                    );
                  })}
                {(onPath ? [] : kills).map((e) => {
                  // The victim decides the colour: a turret kill still counts for the other team
                  const ours = !mine.has(e.victim_id ?? 0);
                  const involved = e.killer_id === playerId || e.victim_id === playerId;
                  return (
                    <circle
                      key={e.event_index}
                      cx={at(e.position_x ?? 0, e.position_y ?? 0).x}
                      cy={at(e.position_x ?? 0, e.position_y ?? 0).y}
                      r={involved ? 7 : 5}
                      fill={ours ? "var(--theme-win)" : "var(--theme-loss)"}
                      stroke={involved ? "var(--theme-text-bright)" : "var(--theme-card)"}
                      strokeWidth={involved ? 2 : 1}
                      data-tip={`${formatDuration(Math.round(e.timestamp_ms / 1000))} · ${name(e.killer_id)} killed ${name(e.victim_id)}`}
                    />
                  );
                })}
              </svg>
            )}
          </div>
        </section>
        <MatchPlayerTimeline data={data} players={players} playerId={playerId} />
      </div>
      <section className="flex flex-col gap-3">
        <MatchHeading title="Deaths." note="Click a death for details" />
        <MatchDeaths data={data} players={players} player={focus} bare />
      </section>
    </div>
  );
}

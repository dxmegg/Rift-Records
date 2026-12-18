import type { TimelineData, TimelineFrame } from "../../shared/api";
import { minimapForGameMode } from "../../shared/queues";
import { useIpc } from "../hooks/useIpc";
import { formatCompact, formatDuration, formatNumber } from "../lib/format";
import type { parseParticipants } from "../lib/participants";
import { LineChart } from "./LineChart";
import { MatchPlayerTimeline } from "./MatchPlayerTimeline";
import { Panel } from "./Panel";
import { Title } from "./live/shared";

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
  const points = [...byTime].sort((a, b) => a[0] - b[0]);
  return {
    values: points.map((p) => p[1]),
    labels: points.map((p) => formatDuration(Math.round(p[0] / 1000))),
  };
}

const signed = (v: number) => `${v > 0 ? "+" : ""}${formatNumber(v)}`;

function LeadChart({ title, lead }: { title: string; lead: ReturnType<typeof teamLead> }) {
  const peak = Math.max(1, ...lead.values.map(Math.abs));
  return (
    <Panel variant="tile">
      <Title aside={<span className="text-body text-lol-text">Above zero: your team ahead</span>}>
        {title}
      </Title>
      <LineChart
        values={lead.values}
        xLabels={lead.labels}
        format={signed}
        yFormat={(v) => `${v > 0 ? "+" : ""}${formatCompact(v)}`}
        yTicks={[-peak, 0, peak]}
        min={-peak}
        max={peak}
        baseline={0}
        color="var(--theme-win)"
        height={190}
      />
    </Panel>
  );
}

export function MatchTimeline({
  gameId,
  players,
  patch,
  gameMode,
  playerId,
}: {
  playerId?: number;
  gameId: number;
  players: Player[];
  patch?: string | null;
  gameMode?: string | null;
}) {
  const minimap = minimapForGameMode(gameMode);
  const { data, loading, error } = useIpc<TimelineData | null>(
    () => window.api.getTimeline(gameId),
    [gameId],
  );

  if (!data || data.frames.length === 0) {
    return (
      <p className="text-body text-lol-text">
        {loading
          ? "Loading timeline…"
          : error
            ? `Could not load the timeline: ${error}`
            : "No timeline saved for this game yet. The app downloads it while the League client is open."}
      </p>
    );
  }

  const myTeam = (players.find((p) => p.isSelf) ?? players[0])?.teamId;
  const mine = new Set(players.filter((p) => p.teamId === myTeam).map((p) => p.participantId));
  const byId = new Map(players.map((p) => [p.participantId, p]));
  const name = (id: number | null) => byId.get(id ?? 0)?.summonerName ?? "Turret or minion";
  const kills = data.events.filter(
    (e) => e.event_type === "CHAMPION_KILL" && e.position_x != null && e.position_y != null,
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <LeadChart title="Gold lead" lead={teamLead(data.frames, mine, "gold")} />
          <LeadChart title="XP lead" lead={teamLead(data.frames, mine, "xp")} />
          <LeadChart title="CS lead" lead={teamLead(data.frames, mine, "cs")} />
        </div>
        <Panel variant="tile">
          <Title
            aside={
              <span className="text-body text-lol-text">
                <span className="text-lol-win">● your team's kills</span>{" "}
                <span className="text-lol-loss-text">● enemy kills</span>
              </span>
            }
          >
            Kill map
          </Title>
          {!minimap ? (
            <p className="text-body text-lol-text">No map image for this game mode yet.</p>
          ) : (
            <svg
              viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
              className="mx-auto block w-full max-w-[640px] rounded-tile"
              role="img"
              aria-label={`Map of ${kills.length} champion kills`}
            >
              <image href={minimap.image} width={MAP_SIZE} height={MAP_SIZE} />
              {kills.map((e) => {
                // The victim decides the colour: a turret kill still counts for the other team
                const ours = !mine.has(e.victim_id ?? 0);
                return (
                  <circle
                    key={e.event_index}
                    cx={toMap(e.position_x!, minimap.min[0], minimap.max[0])}
                    // Game coordinates grow upwards, SVG grows downwards
                    cy={MAP_SIZE - toMap(e.position_y!, minimap.min[1], minimap.max[1])}
                    r={5}
                    fill={ours ? "var(--theme-win)" : "var(--theme-loss)"}
                    stroke="#000"
                    strokeWidth={1}
                  >
                    <title>
                      {`${formatDuration(Math.round(e.timestamp_ms / 1000))} · ${name(e.killer_id)} killed ${name(e.victim_id)}`}
                    </title>
                  </circle>
                );
              })}
            </svg>
          )}
        </Panel>
      </div>
      <MatchPlayerTimeline data={data} players={players} patch={patch} playerId={playerId} />
    </div>
  );
}

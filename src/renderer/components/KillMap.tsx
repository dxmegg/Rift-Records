import type { DeathSummaryFilter, KillMapMode } from "../../shared/api";
import { minimapForGameMode } from "../../shared/queues";
import { useScopedIpc } from "../hooks/useIpc";
import { useViewState } from "../hooks/useViewState";
import { formatGames, formatNumber } from "../lib/format";
import { FilterChip } from "./FilterChip";
import { Panel } from "./Panel";
import { Title } from "./live/shared";

const MAP_SIZE = 512;
const SIDES = [
  { team: 100, name: "Blue side", base: "your base is at the bottom" },
  { team: 200, name: "Red side", base: "your base is at the top" },
] as const;

type Kind = "deaths" | "kills";

function SideMap({
  mode,
  side,
  kind,
}: {
  mode: KillMapMode;
  side: (typeof SIDES)[number];
  kind: Kind;
}) {
  const minimap = minimapForGameMode(mode.gameMode);
  const games = mode.games[side.team] ?? 0;
  const cells = mode.cells.filter((cell) => cell.team === side.team && cell[kind] > 0);
  const total = cells.reduce((sum, cell) => sum + cell[kind], 0);
  const most = Math.max(1, ...cells.map((cell) => cell[kind]));
  if (!minimap) return null;
  const at = (value: number, axis: 0 | 1) =>
    ((value * mode.cellSize - minimap.min[axis]) / (minimap.max[axis] - minimap.min[axis])) *
    MAP_SIZE;
  const size = (mode.cellSize / (minimap.max[0] - minimap.min[0])) * MAP_SIZE;
  return (
    <figure className="mx-auto w-full min-w-0 max-w-[520px]">
      <figcaption className="mb-2 text-body text-lol-text">
        <b className="text-lol-text-bright">{side.name}</b> · {side.base} · {formatNumber(total)}{" "}
        {kind} in {formatGames(games)}
      </figcaption>
      <svg
        viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
        className="block w-full rounded-tile"
        role="img"
        aria-label={`Map of ${total} ${kind}, ${side.name}`}
      >
        <image href={minimap.image} width={MAP_SIZE} height={MAP_SIZE} opacity={0.7} />
        {cells.map((cell) => (
          <rect
            key={`${cell.x}:${cell.y}`}
            x={at(cell.x, 0)}
            // The map's y grows upwards, the picture's downwards
            y={MAP_SIZE - at(cell.y + 1, 1)}
            width={size}
            height={size}
            rx={2}
            fill={kind === "deaths" ? "var(--theme-loss)" : "var(--theme-win)"}
            fillOpacity={0.15 + 0.8 * (cell[kind] / most)}
            data-tip={`${formatNumber(cell[kind])} ${cell[kind] === 1 ? kind.slice(0, -1) : kind}`}
          />
        ))}
      </svg>
    </figure>
  );
}

// Where you die and where you kill, over every game with a timeline. The two sides start from
// opposite ends of the map, so each gets its own picture.
export function KillMap({ filter }: { filter: DeathSummaryFilter }) {
  const { queue, account, days, patch, championId } = filter;
  const [kind, setKind] = useViewState<Kind>("killMap.kind", "deaths");
  const [picked, setPicked] = useViewState<string | undefined>("killMap.mode", undefined);
  const { data, error } = useScopedIpc(
    () => window.api.getKillMap(filter),
    [queue, account, days ?? undefined, patch, championId ?? undefined],
  );
  const modes = (data ?? []).filter((mode) => minimapForGameMode(mode.gameMode));
  const mode = modes.find((m) => m.label === picked) ?? modes[0];
  if (data && !mode) return null;
  return (
    <Panel variant="tile">
      <Title
        aside={
          <span className="flex flex-wrap gap-1.5">
            {modes.length > 1 &&
              modes.map((m) => (
                <FilterChip key={m.label} active={m === mode} onClick={() => setPicked(m.label)}>
                  {m.label}
                </FilterChip>
              ))}
            {modes.length > 1 && <span className="mx-1 w-px bg-line" />}
            {(["deaths", "kills"] as const).map((value) => (
              <FilterChip key={value} active={kind === value} onClick={() => setKind(value)}>
                {value === "deaths" ? "Deaths" : "Kills"}
              </FilterChip>
            ))}
          </span>
        }
      >
        Where you {kind === "deaths" ? "die" : "kill"}
      </Title>
      {!mode ? (
        <p className="py-4 text-body text-lol-text">
          {error ? "Could not load the map." : "Loading…"}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {SIDES.map((side) => (
            <SideMap key={side.team} mode={mode} side={side} kind={kind} />
          ))}
        </div>
      )}
    </Panel>
  );
}

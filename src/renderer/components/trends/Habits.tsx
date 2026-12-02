import type { TrendsData } from "../../../shared/api";
import { byLength, sessionEffects } from "../../lib/trendStats";
import { RateColumns, Ring, Tile } from "./shared";

export function Habits({ data, average }: { data: TrendsData; average: number }) {
  const sessions = sessionEffects(data.timeline);
  const { winningConditions } = data;
  const conditions = [
    ["With first blood", winningConditions.firstBloodWr],
    ["KDA above 3.0", winningConditions.kda3Wr],
    ["Score 7.0 or more", winningConditions.score7Wr],
  ] as const;
  const short = (label: string) => label.replace(" game", "").replace(" and later", "+");

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
      <Tile title="Game in a sitting" note="a 2 h break starts a new one" className="xl:col-span-2">
        <RateColumns
          rows={sessions.slots.map((s) => ({ ...s, label: short(s.label) }))}
          average={average}
          height={185}
        />
      </Tile>
      <Tile title="After the previous game" note="same sitting">
        <div className="flex flex-1 items-center justify-around gap-3">
          {sessions.after.map((split) => (
            <Ring
              key={split.label}
              label={split.label}
              games={split.games}
              value={split.games ? (split.wins / split.games) * 100 : 0}
            />
          ))}
        </div>
      </Tile>
      <Tile title="Game length" className="xl:col-span-2">
        <RateColumns rows={byLength(data.timeline)} average={average} height={165} />
      </Tile>
      <Tile title="Winning conditions" note="win rate when…">
        <div className="flex flex-1 items-center justify-around gap-2">
          {conditions.map(([label, value]) =>
            value == null ? null : <Ring key={label} label={label} value={value} />,
          )}
        </div>
      </Tile>
    </div>
  );
}

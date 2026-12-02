import type { TrendsData } from "../../../shared/api";
import { isArenaQueue } from "../../../shared/queues";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import { formatDuration } from "../../lib/format";
import ChampionIcon from "../ChampionIcon";
import { PatchBars } from "../PatchBars";
import { queueLabel } from "../QueueSelect";
import { Empty, Hover, kdaOf, rate, Ring, ROW, Tile } from "./shared";

function Sessions({ sessions }: { sessions: TrendsData["recentSessions"] }) {
  const champions = useChampionData();
  return (
    <Tile title="Recent sessions" note="each square is one game" className="xl:col-span-2">
      {sessions.length === 0 ? (
        <Empty />
      ) : (
        <div className="flex flex-col gap-1.5">
          {sessions.map((s) => (
            <div key={s.date} className={`flex items-center gap-3 px-3 py-2 ${ROW}`}>
              <div className="w-20 shrink-0">
                <div className="font-display text-[14px] font-bold text-lol-text-bright">
                  {new Date(s.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </div>
                <div className="truncate text-[12px] text-lol-text">{s.queueName}</div>
              </div>
              <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                {s.results.map((game, i) => (
                  <Hover
                    key={i}
                    tip={
                      <div className="flex flex-col items-center gap-1">
                        <span className="flex items-center gap-2">
                          <ChampionIcon championId={game.championId} size={28} />
                          <b className="text-[13px]">
                            {getChampionName(champions, game.championId)}
                          </b>
                        </span>
                        <b className={game.win ? "text-lol-win" : "text-lol-loss"}>
                          {game.win ? "Victory" : "Defeat"}
                        </b>
                        <span>
                          {game.kills}/{game.deaths}/{game.assists} ·{" "}
                          {kdaOf(game.kills, game.deaths, game.assists).toFixed(2)} KDA
                          {game.score != null && ` · score ${game.score.toFixed(1)}`}
                        </span>
                        <span className="text-lol-text">{game.queueName}</span>
                      </div>
                    }
                  >
                    <i
                      className={`h-4 w-4 rounded hover:brightness-125 ${game.win ? "bg-lol-win" : "bg-lol-loss"}`}
                    />
                  </Hover>
                ))}
              </div>
              <span className="text-[13px] tabular-nums">
                <b className="text-lol-win">{s.wins}W</b>{" "}
                <b className="text-lol-loss">{s.games - s.wins}L</b>
              </span>
              <span className="w-20 text-right text-[12px] tabular-nums text-lol-text">
                {s.avgKda.toFixed(2)} KDA
              </span>
            </div>
          ))}
        </div>
      )}
    </Tile>
  );
}

function Queues({ breakdown }: { breakdown: TrendsData["queueBreakdown"] }) {
  // Arena has several queue ids; they read as one
  const queues = new Map<
    string,
    { games: number; wins: number; k: number; d: number; a: number; duration: number }
  >();
  for (const q of breakdown) {
    const label = isArenaQueue(q.queueId) ? "Arena" : queueLabel(q.queueId);
    const row = queues.get(label) ?? { games: 0, wins: 0, k: 0, d: 0, a: 0, duration: 0 };
    row.games += q.games;
    row.wins += q.wins;
    row.k += q.kills;
    row.d += q.deaths;
    row.a += q.assists;
    row.duration += q.avgDuration * q.games;
    queues.set(label, row);
  }
  return (
    <Tile title="Queues">
      <div className="flex flex-1 flex-wrap items-center justify-around gap-3">
        {[...queues.entries()]
          .sort((a, b) => b[1].games - a[1].games)
          .map(([label, q]) => (
            <div key={label} className="flex flex-col items-center text-center">
              <Ring label={label} games={q.games} value={rate(q.wins, q.games)} />
              <div className="text-[12px] text-lol-text">
                {kdaOf(q.k, q.d, q.a).toFixed(2)} KDA ·{" "}
                {formatDuration(Math.round(q.duration / q.games))} avg
              </div>
            </div>
          ))}
      </div>
    </Tile>
  );
}

export function History({ data, rangeLabel }: { data: TrendsData; rangeLabel: string }) {
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
      <Sessions sessions={data.recentSessions} />
      <Queues breakdown={data.queueBreakdown} />
      <Tile title="Win rate by patch" note={rangeLabel} className="xl:col-span-3">
        <PatchBars patches={data.patches} plotHeight={220} />
      </Tile>
    </div>
  );
}

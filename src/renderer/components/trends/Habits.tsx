import type { TrendsData } from "../../../shared/api";
import { formatNumber } from "../../lib/format";
import {
  byLength,
  sessionEffects,
  sideVerdict,
  spellShares,
  streakEffects,
  MIN_GAMES,
} from "../../lib/trendStats";
import { useActiveMode } from "../../hooks/useActiveMode";
import { useSummonerSpellData } from "../../hooks/useChampions";
import SummonerSpellIcon from "../SummonerSpellIcon";
import { TipBody } from "../TimeSeriesChart";
import { useQualityMode } from "../QualityValue";
import { rateColor } from "../TrendRate";
import { Delta, Empty, Hover, rate, RateColumns, Ring, ROW, Tile, WinLoss } from "./shared";

// A move under two points is noise, as everywhere on Trends
const NEUTRAL_PP = 2;

// Every pair of the range in a scrolling list, with its share against the period before
function Spells({ data, average }: { data: TrendsData; average: number }) {
  const quality = useQualityMode();
  const names = useSummonerSpellData();
  const pairs = spellShares(data.summonerSpells);
  const name = (id: number) => names[id]?.name ?? "Unknown";
  return (
    <Tile
      title="Summoner spells"
      info="Every pair you played in this range. Share is the part of your games with this pair; the arrow compares it with the period before. Pairs depend on the champion."
      className="xl:col-span-2"
    >
      {pairs.length === 0 ? (
        <Empty text="No summoner spells saved for this range" />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="grid grid-cols-[minmax(0,1fr)_150px_90px_70px_70px] gap-3 px-3 pb-1 text-caption font-bold  text-lol-text">
            <span>Pair</span>
            <span>Share</span>
            <span className="text-right">Games</span>
            <span className="text-right">Win rate</span>
            <span className="text-right">vs avg</span>
          </div>
          <div className="scroll-themed flex max-h-[300px] flex-col gap-1.5 overflow-y-auto pr-1">
            {pairs.map((row) => {
              const value = rate(row.wins, row.games);
              // Rounded first, so a tiny gap never reads "−0"
              const diff = Math.round(value - average);
              const thin = row.games < MIN_GAMES;
              const before = row.change == null ? null : row.share - row.change;
              const title = `${name(row.spellA)} + ${name(row.spellB)}`;
              return (
                <Hover
                  key={`${row.spellA}-${row.spellB}`}
                  tip={
                    <TipBody
                      title={title}
                      value={`${value.toFixed(0)}%`}
                      valueColor={thin ? undefined : rateColor(value, row.games, quality)}
                      compare={
                        thin ? undefined : (
                          <Delta
                            value={value}
                            to={average}
                            what="your average"
                            unit=" pp"
                            digits={1}
                            shown={`${average.toFixed(0)}%`}
                          />
                        )
                      }
                      detail={
                        <>
                          <WinLoss games={row.games} wins={row.wins} />
                          {thin ? " (too few to judge)" : ""}
                        </>
                      }
                    />
                  }
                >
                  <div
                    className={`grid grid-cols-[minmax(0,1fr)_150px_90px_70px_70px] items-center gap-3 px-3 py-2 ${ROW}`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <SummonerSpellIcon spellId={row.spellA} size={38} />
                      <SummonerSpellIcon spellId={row.spellB} size={38} />
                      <span className="truncate text-title font-semibold text-lol-text-bright">
                        {title}
                      </span>
                    </div>
                    <div className="leading-tight">
                      <b className="font-display text-title tabular-nums text-lol-text-bright">
                        {row.share.toFixed(0)}%
                      </b>
                      {before != null && row.change != null && (
                        <div className="text-body text-lol-text">
                          {Math.abs(row.change) >= NEUTRAL_PP ? (
                            <b className={row.change > 0 ? "text-lol-win" : "text-lol-loss-text"}>
                              {row.change > 0 ? "▲" : "▼"} {Math.abs(row.change).toFixed(0)} pp
                            </b>
                          ) : (
                            "no change"
                          )}
                          , was {before.toFixed(0)}%
                        </div>
                      )}
                    </div>
                    <span className="text-right text-title font-mono tabular-nums text-lol-text-bright">
                      {formatNumber(row.games)}
                    </span>
                    <b
                      className="text-right font-display text-section tabular-nums"
                      style={{
                        color: thin ? "var(--theme-text)" : rateColor(value, row.games, quality),
                      }}
                    >
                      {value.toFixed(0)}%
                    </b>
                    <span
                      className="text-right text-title font-semibold font-mono tabular-nums"
                      style={{
                        color: thin
                          ? "var(--theme-text)"
                          : diff >= 0
                            ? "var(--theme-win)"
                            : "var(--theme-loss)",
                      }}
                    >
                      {diff > 0 ? "+" : diff < 0 ? "−" : ""}
                      {Math.abs(diff)} pp
                    </span>
                  </div>
                </Hover>
              );
            })}
          </div>
        </div>
      )}
    </Tile>
  );
}

// A ring with the shared hover: win rate, the difference to the average and the games
function RateRing({
  label,
  games,
  wins,
  average,
}: {
  label: string;
  games: number;
  wins: number;
  average: number;
}) {
  const quality = useQualityMode();
  const value = rate(wins, games);
  const thin = games < MIN_GAMES;
  return (
    <Hover
      tip={
        <TipBody
          title={label}
          value={games ? `${value.toFixed(0)}%` : "—"}
          valueColor={games && !thin ? rateColor(value, games, quality) : undefined}
          compare={
            games && !thin ? (
              <Delta
                value={value}
                to={average}
                what="your average"
                unit=" pp"
                digits={1}
                shown={`${average.toFixed(0)}%`}
              />
            ) : undefined
          }
          detail={
            <>
              <WinLoss games={games} wins={wins} />
              {thin ? " (too few to judge)" : ""}
            </>
          }
        />
      }
    >
      <div className="flex justify-center">
        <Ring label={label} games={games} value={value} />
      </div>
    </Hover>
  );
}

export function Habits({ data, average }: { data: TrendsData; average: number }) {
  const sessions = sessionEffects(data.timeline);
  const streaks = streakEffects(data.timeline);
  // Wins in the top row, losses below
  const afterGames = [
    sessions.after[0],
    streaks[0],
    streaks[1],
    sessions.after[1],
    streaks[2],
    streaks[3],
  ];
  const [mode] = useActiveMode();
  const { team1, team2 } = data.sides;
  const { winningConditions } = data;
  const conditions = [
    ["With first blood", winningConditions.firstBloodWr],
    ["KDA above 3.0", winningConditions.kda3Wr],
    ["Rating 70 or more", winningConditions.score7Wr],
  ] as const;
  const verdict = sideVerdict({ label: "Blue side", ...team1 }, { label: "Red side", ...team2 });
  const short = (label: string) => label.replace(" game", "").replace(" and later", "+");

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
      <Tile
        title="Game in a sitting"
        info="Your win rate in the first, second, third… game of one sitting. A break of 2 hours starts a new sitting."
        className="xl:col-span-2"
      >
        <RateColumns
          rows={sessions.slots.map((s) => ({ ...s, label: short(s.label) }))}
          average={average}
          height={185}
        />
      </Tile>
      <Tile
        title="After the previous game"
        info="Win rate of the next game after a win, a loss or a streak, within the same sitting."
      >
        <div className="grid flex-1 grid-cols-3 content-center gap-x-3 gap-y-7">
          {afterGames.map((split) => (
            <RateRing
              key={split.label}
              label={split.label}
              games={split.games}
              wins={split.wins}
              average={average}
            />
          ))}
        </div>
      </Tile>
      <Tile
        title="Game length"
        info="Your win rate by how long the match lasted."
        className="xl:col-span-2"
      >
        <RateColumns rows={byLength(data.timeline)} average={average} height={165} />
      </Tile>
      <Tile
        title="Winning conditions"
        info="Your win rate in the games where each of these happened."
      >
        <div className="flex flex-1 items-center justify-around gap-2">
          {conditions.map(([label, value]) =>
            value == null ? null : <Ring key={label} label={label} value={value} />,
          )}
        </div>
      </Tile>
      <Spells data={data} average={average} />
      {/* Arena has no blue and red side */}
      {mode !== "arena" && (
        <Tile
          title="Blue side vs Red side"
          info="Win rate on each side of the map: blue starts at the bottom, red at the top. The verdict uses a two-proportion test at 95%: a gap that chance alone could explain is shown as no clear difference."
        >
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <div className="flex w-full items-center justify-around gap-2">
              <RateRing label="Blue side" games={team1.games} wins={team1.wins} average={average} />
              <RateRing label="Red side" games={team2.games} wins={team2.wins} average={average} />
            </div>
            <span
              className={`rounded-tile border px-3 py-1.5 font-display text-title font-bold ${
                verdict && verdict !== "No clear difference"
                  ? "border-lol-win/50 bg-lol-win/10 text-lol-win"
                  : "border-lol-border/60 bg-white/[0.04] text-lol-text-bright"
              }`}
            >
              {verdict ?? "No games yet"}
            </span>
          </div>
        </Tile>
      )}
    </div>
  );
}

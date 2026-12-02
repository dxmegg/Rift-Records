import type { TrendsData } from "../../../shared/api";
import { formatNumber } from "../../lib/format";
import {
  byLength,
  sessionEffects,
  sideVerdict,
  spellShares,
  streakEffects,
  winRateScale,
  MIN_GAMES,
} from "../../lib/trendStats";
import SummonerSpellIcon from "../SummonerSpellIcon";
import { Empty, Hover, rate, RateColumns, Ring, ROW, Tile } from "./shared";

const SPELL_ROWS = 4;
// A move under two points is noise, as everywhere on Trends
const NEUTRAL_PP = 2;

function Spells({ data, average }: { data: TrendsData; average: number }) {
  const { pairs, other } = spellShares(data.summonerSpells, SPELL_ROWS);
  const rows = [...pairs, ...(other ? [{ ...other, spellA: 0, spellB: 0 }] : [])];
  return (
    <Tile
      title="Summoner spells"
      note="most played pairs, share against the period before"
      className="xl:col-span-2"
    >
      {rows.length === 0 ? (
        <Empty text="No summoner spells saved for this range" />
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-1.5">
          {rows.map((row) => {
            const value = rate(row.wins, row.games);
            const diff = value - average;
            return (
              <Hover
                key={`${row.spellA}-${row.spellB}`}
                tip={`${row.spellA ? "" : "All other pairs: "}${formatNumber(row.games)} games, ${row.wins}W–${row.games - row.wins}L. Pairs depend on the champion.`}
              >
                <div
                  className={`grid grid-cols-[56px_minmax(0,1fr)_auto_auto] items-center gap-3 px-3 py-1.5 ${ROW}`}
                >
                  <div className="flex gap-1">
                    {row.spellA ? (
                      <>
                        <SummonerSpellIcon spellId={row.spellA} size={24} />
                        <SummonerSpellIcon spellId={row.spellB} size={24} />
                      </>
                    ) : (
                      <span className="text-[13px] font-bold text-lol-text">Other</span>
                    )}
                  </div>
                  <div className="text-[12px] text-lol-text">
                    <b className="text-lol-text-bright">{row.share.toFixed(0)}%</b> of games ·{" "}
                    {formatNumber(row.games)} games
                    {row.change != null && Math.abs(row.change) >= NEUTRAL_PP && (
                      <span className={row.change > 0 ? " text-lol-win" : " text-lol-loss"}>
                        {" "}
                        {row.change > 0 ? "▲ +" : "▼ "}
                        {Math.abs(row.change).toFixed(0)} pp
                      </span>
                    )}
                  </div>
                  <b
                    className="font-display text-[16px] tabular-nums"
                    style={{
                      color: row.games < MIN_GAMES ? "var(--theme-text)" : winRateScale(value),
                    }}
                  >
                    {value.toFixed(0)}%
                  </b>
                  <span className="w-16 text-right text-[12px] text-lol-text">
                    {diff >= 0 ? "+" : ""}
                    {diff.toFixed(0)} pp avg
                  </span>
                </div>
              </Hover>
            );
          })}
        </div>
      )}
    </Tile>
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
  const { team1, team2 } = data.sides;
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
        <div className="grid flex-1 grid-cols-3 content-center gap-3">
          {afterGames.map((split) => (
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
      <Spells data={data} average={average} />
      <Tile title="Team 1 vs Team 2" note="win rate by side of the map">
        <div className="flex flex-1 flex-col items-center justify-center gap-2">
          <div className="flex w-full items-center justify-around gap-2">
            <Ring label="Team 1" games={team1.games} value={rate(team1.wins, team1.games)} />
            <Ring label="Team 2" games={team2.games} value={rate(team2.wins, team2.games)} />
          </div>
          <p className="text-center text-[12px] text-lol-text">
            {sideVerdict({ label: "Team 1", ...team1 }, { label: "Team 2", ...team2 }) ??
              "No games yet"}
          </p>
        </div>
      </Tile>
    </div>
  );
}

import type { ChampionDetailStats } from "../../shared/api";
import { CHAMPION_COUNTERS } from "../../shared/champion-counters";
import { formatDuration, formatNumber } from "../lib/format";

type Value = number | null | undefined;
const num = (v: number) => formatNumber(Math.round(v));
const dec = (v: number) => v.toFixed(1);
const secs = (v: number) => formatDuration(Math.round(v));
const share = (v: number) => `${Math.round(v * 100)}%`;

const ROWS: Array<[string, (d: ChampionDetailStats) => [Value, Value], (v: number) => string]> = [
  [
    "Damage to objectives",
    (d) => [d.avgDamageToObjectivesInWins, d.avgDamageToObjectivesInLosses],
    num,
  ],
  ["Damage to turrets", (d) => [d.avgDamageToTurretsInWins, d.avgDamageToTurretsInLosses], num],
  [
    "Self mitigated",
    (d) => [d.avgDamageSelfMitigatedInWins, d.avgDamageSelfMitigatedInLosses],
    num,
  ],
  ["CC time on others (s)", (d) => [d.avgTimeCcOthersInWins, d.avgTimeCcOthersInLosses], num],
  ["Longest life", (d) => [d.avgLongestAliveInWins, d.avgLongestAliveInLosses], secs],
  ["First blood", (d) => [d.avgFirstBloodKillInWins, d.avgFirstBloodKillInLosses], share],
  ["Vision score", (d) => [d.avgVisionScoreInWins, d.avgVisionScoreInLosses], dec],
  ["Wards placed", (d) => [d.avgWardsPlacedInWins, d.avgWardsPlacedInLosses], dec],
  ["Wards destroyed", (d) => [d.avgWardsKilledInWins, d.avgWardsKilledInLosses], dec],
  ["Objectives stolen", (d) => [d.avgObjectivesStolenInWins, d.avgObjectivesStolenInLosses], dec],
];

// The same averages in wins and in losses; a row that is empty on both sides is left out
export function ChampionWinsLosses({
  detail,
  wins,
  losses,
}: {
  detail: ChampionDetailStats;
  wins: number;
  losses: number;
}) {
  const rows = ROWS.map(([label, get, format]) => ({ label, values: get(detail), format })).filter(
    (row) => row.values.some((v) => !!v),
  );
  if (rows.length === 0) return <p className="text-caption text-fg-subtle">Not enough data</p>;
  return (
    <table className="w-full text-body">
      <thead className="text-caption text-lol-text">
        <tr>
          <th className="py-1 text-left font-medium">Average per game</th>
          <th className="py-1 pl-3 text-right font-medium">Wins ({formatNumber(wins)})</th>
          <th className="py-1 pl-3 text-right font-medium">Losses ({formatNumber(losses)})</th>
        </tr>
      </thead>
      <tbody className="tabular-nums text-lol-text-bright">
        {rows.map((row) => (
          <tr key={row.label} className="border-t border-lol-border/40">
            <td className="py-1.5">{row.label}</td>
            {row.values.map((v, i) => (
              <td key={i} className="py-1.5 pl-3 text-right">
                {v == null ? "—" : row.format(v)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ChampionCounters({ counters }: { counters: ChampionDetailStats["counters"] }) {
  const stored = counters ?? [];
  if (stored.length === 0) return <p className="text-caption text-fg-subtle">Not enough data</p>;
  return (
    <dl className="flex flex-col text-body">
      {Object.entries(CHAMPION_COUNTERS).map(([key, label]) => {
        const row = stored.find((c) => c.key === key);
        if (!row) return null;
        return (
          <div
            key={key}
            className="flex justify-between gap-3 border-t border-lol-border/40 py-1.5"
          >
            <dt className="text-lol-text">{label}</dt>
            <dd className="tabular-nums text-lol-text-bright">
              {row.avg >= 100 ? num(row.avg) : dec(row.avg)}
              <span className="ml-2 text-caption text-lol-text">
                {formatNumber(row.games)} {row.games === 1 ? "game" : "games"}
              </span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

import type { ComparisonMetrics } from "../../../shared/api";
import { formatNumber } from "../../lib/format";
import { patchWinRateChange, rate } from "../../lib/trendStats";
import { Tile } from "./shared";

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const points = new Intl.NumberFormat("en-GB", {
  signDisplay: "exceptZero",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function ComparisonWinRateChange({
  rows,
}: {
  rows: [ComparisonMetrics, ComparisonMetrics];
}) {
  const change = patchWinRateChange(...rows);
  return (
    <p className="text-body text-lol-text">
      Win rate change (B minus A):{" "}
      <strong className="tabular-nums text-lol-text-bright">
        {change == null ? "—" : `${points.format(change)} pp`}
      </strong>
    </p>
  );
}

export function ComparisonStats({
  title,
  row,
  note,
  empty,
}: {
  title: string;
  row: ComparisonMetrics;
  note?: string;
  empty: string;
}) {
  const first = row.firstPlayed == null ? null : date.format(row.firstPlayed);
  const last = row.lastPlayed == null ? null : date.format(row.lastPlayed);
  const metrics = [
    { label: "Games", value: formatNumber(row.games) },
    { label: "Record", value: `${formatNumber(row.wins)}W ${formatNumber(row.games - row.wins)}L` },
    { label: "Win rate", value: `${rate(row.wins, row.games).toFixed(1)}%` },
    {
      label: "Average Rift Rating",
      value: row.avgScore?.toFixed(1) ?? "—",
      note: `${formatNumber(row.ratedGames)} of ${formatNumber(row.games)} rated`,
    },
  ];
  return (
    <Tile title={title} note={note}>
      {row.games > 0 ? (
        <>
          {first && last && (
            <p className="mb-3 text-caption text-lol-text">
              Saved games: {first === last ? first : `${first} – ${last}`}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-3">
            {metrics.map((metric) => (
              <div key={metric.label} className="rounded-tile border border-line p-3">
                <dt className="text-caption text-lol-text">{metric.label}</dt>
                <dd className="mt-1 text-title font-semibold tabular-nums text-lol-text-bright">
                  {metric.value}
                </dd>
                {metric.note && <dd className="text-caption text-lol-text">{metric.note}</dd>}
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className="text-body text-lol-text">{empty}</p>
      )}
    </Tile>
  );
}

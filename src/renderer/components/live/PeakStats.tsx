import { useEffect, useState } from "react";
import type { ElectronAPI, LiveStatRecord } from "../../../shared/api";
import { PEAK_GROUPS, PEAK_ROWS, formatPeak, penetrationPercent } from "../../lib/liveStats";
import { StatIcon } from "./shared";

// Sustain has only a few rows, so it shares its column: the four columns end up about equally long
const COLUMNS = [["offense"], ["defense"], ["sustain", "utility"], ["score"]];
type StatPeaks = Awaited<ReturnType<ElectronAPI["getGameStatPeaks"]>>;

// The stats you ended one game with, the peak where it was higher, and your best peak on that champion
// so a new record stands out.
export function PeakStats({
  gameId,
  championId,
  recordedPeaks,
}: {
  gameId: number;
  championId?: number;
  recordedPeaks?: StatPeaks | null;
}) {
  const [fetchedPeaks, setPeaks] = useState<StatPeaks | null>(null);
  const [failed, setFailed] = useState(false);
  const [records, setRecords] = useState<Map<string, LiveStatRecord>>(new Map());
  const peaks = recordedPeaks === undefined ? fetchedPeaks : recordedPeaks;

  useEffect(() => {
    if (recordedPeaks !== undefined) return;
    let cancelled = false;
    setPeaks(null);
    setFailed(false);
    // Saved from the first sample of the game on, so an empty answer after it is final
    window.api.getGameStatPeaks(gameId).then(
      (rows) => {
        if (!cancelled) setPeaks(rows);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [gameId, recordedPeaks]);

  useEffect(() => {
    if (championId === undefined || !peaks?.length) return;
    let cancelled = false;
    window.api
      .getStatRecords({ championId })
      .then((rows) => {
        if (!cancelled) setRecords(new Map(rows.map((r) => [r.stat, r])));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [championId, gameId, peaks]);

  if (failed)
    return (
      <p role="status" className="text-body text-lol-text">
        Could not load recorded stats.
      </p>
    );
  if (!peaks) return <p className="text-body text-lol-text">Loading stats…</p>;
  const peakBy = new Map(peaks.map((r) => [r.stat, r.peak]));
  const finalBy = new Map(peaks.map((r) => [r.stat, r.final]));
  if (peakBy.size === 0) {
    return (
      <p className="text-body text-lol-text">
        Not recorded for this game. Stats are saved while a game is played with the app open.
      </p>
    );
  }

  return (
    <div className="@container">
      <div className="grid gap-x-6 gap-y-4 @min-[560px]:grid-cols-2 @min-[1000px]:grid-cols-4">
        {COLUMNS.map((column) => (
          <div key={column[0]} className="flex min-w-0 flex-col gap-4">
            {PEAK_GROUPS.filter((group) => column.includes(group.id)).map((group) => {
              const rows = PEAK_ROWS.filter(
                (r) =>
                  r.group === group.id &&
                  peakBy.has(r.key) &&
                  // A stat that was never above zero says nothing
                  (r.penetration
                    ? penetrationPercent(finalBy.get(r.key) ?? 1) !== 0
                    : peakBy.get(r.key) !== 0 || finalBy.get(r.key) !== 0),
              );
              if (rows.length === 0) return null;
              return (
                <section
                  key={group.id}
                  className="flex min-w-0 flex-col"
                  // Rows share the column's height, so all four columns end on one line
                  style={{ flexGrow: rows.length }}
                >
                  <h3 className="mb-1 border-b border-lol-border/60 pb-1.5 font-display text-title font-bold text-lol-text-bright">
                    {group.label}
                  </h3>
                  <dl className="flex flex-1 flex-col divide-y divide-line">
                    {rows.map((r) => {
                      const rec = records.get(r.key);
                      const value = r.penetration
                        ? formatPeak(penetrationPercent(finalBy.get(r.key) ?? 1), r.fmt)
                        : formatPeak(finalBy.get(r.key) ?? 0, r.fmt);
                      const peak = formatPeak(peakBy.get(r.key) ?? 0, r.fmt);
                      const showPeak = !r.penetration && peak !== value;
                      // The record row is this very game, so it either is the record or ties it
                      const isRecord = !r.penetration && rec?.gameId === gameId;
                      const best = !r.penetration && rec && !isRecord ? rec : null;
                      return (
                        <div key={r.key} className="flex min-h-16 flex-1 items-center gap-3 py-2">
                          <span className="flex size-12 shrink-0 items-center justify-center rounded-tile border border-lol-border/50 bg-white/[0.04]">
                            <StatIcon iconKey={r.key} label={r.label} size={34} />
                          </span>
                          <dt className="min-w-0 flex-1 text-title leading-tight text-lol-text">
                            {r.label}
                            {(showPeak || best) && (
                              <span className="block text-body tabular-nums text-fg-subtle">
                                {showPeak && `peak ${peak}`}
                                {showPeak && best && " · "}
                                {best && (
                                  <span title={`Your best on this champion, game ${best.gameId}`}>
                                    best {formatPeak(best.peak, r.fmt)}
                                  </span>
                                )}
                              </span>
                            )}
                          </dt>
                          {isRecord && (
                            <span className="rounded-item bg-lol-gold px-2 py-0.5 text-caption font-bold text-lol-dark">
                              Record
                            </span>
                          )}
                          <dd className="text-section font-bold tabular-nums text-lol-text-bright">
                            {value}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </section>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

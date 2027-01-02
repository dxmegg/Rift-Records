import { Check } from "lucide-react";
import { useScopedIpc } from "../hooks/useIpc";
import { formatNumber } from "../lib/format";
import { weeklyMissions } from "../lib/missions";

// Tasks for the running week, worked out from the saved games alone
export function WeeklyMissions({ account, queue }: { account?: string; queue?: number }) {
  const { data, error } = useScopedIpc(
    () => window.api.getRecapGames(queue, account),
    [queue, account],
  );
  if (!data)
    return (
      <p role="status" className="text-body text-lol-text">
        {error ? "Could not read the missions of this week." : "Loading…"}
      </p>
    );
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 @max-[720px]/missions:gap-2 xl:@max-[720px]/missions:grid-cols-2">
      {weeklyMissions(data, Date.now(), formatNumber).map((mission) => (
        <li
          key={mission.key}
          className="min-w-0 rounded-tile border border-line bg-black/25 p-3 @max-[720px]/missions:p-2"
        >
          <div className="flex items-start justify-between gap-2 text-body font-semibold text-lol-text-bright @max-[720px]/missions:leading-snug">
            <span>{mission.text}</span>
            {mission.done && <Check size={18} className="shrink-0 text-lol-win" />}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className={`h-full rounded-item ${mission.done ? "bg-lol-win" : "bg-lavender"}`}
              style={{ width: `${Math.min(100, (mission.value / mission.target) * 100)}%` }}
            />
          </div>
          <div className="mt-1.5 text-caption tabular-nums text-lol-text">
            {formatNumber(mission.value)} of {formatNumber(mission.target)}
          </div>
        </li>
      ))}
    </ul>
  );
}

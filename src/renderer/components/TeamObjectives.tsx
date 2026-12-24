import type { MatchDetail, MatchTeamRecord } from "../../shared/api";
import ChampionIcon from "./ChampionIcon";
import { MatchHeading } from "./MatchHeading";

type Count = Exclude<keyof MatchTeamRecord, "team_id" | "win">;
const ROWS: Array<{ label: string; count?: Count; first?: Count }> = [
  { label: "First blood", first: "first_blood" },
  { label: "Towers", count: "tower_kills", first: "first_tower" },
  { label: "Inhibitors", count: "inhibitor_kills" },
  { label: "Dragons", count: "dragon_kills", first: "first_dragon" },
  { label: "Void grubs", count: "horde_kills" },
  { label: "Heralds", count: "rift_herald_kills", first: "first_herald" },
  { label: "Barons", count: "baron_kills", first: "first_baron" },
  { label: "Atakhan", count: "atakhan_kills" },
];

// Team objectives and bans; a row neither team touched is left out, so each mode shows its own
export function TeamObjectives({
  sides,
  teams,
  bans,
}: {
  // Team ids, yours first
  sides: number[];
  teams: MatchDetail["teams"];
  bans: MatchDetail["bans"];
}) {
  const records = sides.map((side) => teams?.find((t) => t.team_id === side));
  const [mine, theirs] = records;
  if (!mine || !theirs) return null;
  const rows = ROWS.filter((row) =>
    records.some((t) => (row.count && t?.[row.count]) || (row.first && t?.[row.first])),
  );
  const banned = sides.map((side) => bans?.filter((b) => b.team_id === side) ?? []);
  const hasBans = banned.some((list) => list.length > 0);
  if (rows.length === 0 && !hasBans) return null;

  const cell = (team: MatchTeamRecord, row: (typeof ROWS)[number]) => {
    const first = row.first && team[row.first] ? "first" : "";
    if (!row.count) return first ? "✓" : "—";
    return first ? `${team[row.count]} · first` : String(team[row.count]);
  };

  return (
    <section className="flex flex-col gap-3">
      <MatchHeading title="Objectives." note="Your team on the left" />
      <div className="flex flex-col gap-2 rounded-card border border-lol-border bg-lol-card p-4 text-body">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            <span className="tabular-nums text-lol-assist">{cell(mine, row)}</span>
            <span className="text-lol-text">{row.label}</span>
            <span className="text-right tabular-nums text-lol-loss-text">{cell(theirs, row)}</span>
          </div>
        ))}
        {hasBans && (
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            {[0, 1].map((i) => (
              <div
                key={sides[i]}
                className={`flex flex-wrap gap-1 ${i === 0 ? "order-1" : "order-3 justify-end"}`}
              >
                {banned[i].map((ban, n) => (
                  <ChampionIcon key={n} championId={ban.champion_id} size={24} />
                ))}
              </div>
            ))}
            <span className="order-2 text-lol-text">Bans</span>
          </div>
        )}
      </div>
    </section>
  );
}

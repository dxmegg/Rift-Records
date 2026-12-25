import { useState } from "react";
import type { ReactNode } from "react";
import { FilterChip } from "./FilterChip";
import { MatchHeading } from "./MatchHeading";
import type { MatchDetail, ParsedParticipant } from "../../shared/api";
import { formatNumber } from "../lib/format";
import { getChampionName, useChampionData } from "../hooks/useChampions";

type Data = Record<string, any>;

// Renders nothing without rows, so an empty table never shows
function Table({
  title,
  columns,
  rows,
}: {
  title: string;
  columns: string[];
  rows: { key: string; cells: ReactNode[] }[];
}) {
  if (rows.length === 0) return null;
  return (
    <div className="min-w-0 overflow-x-auto rounded-panel bg-lol-card px-6 py-4 [overflow-wrap:anywhere]">
      <table className="w-full text-body">
        <caption className="mb-2 text-left text-title font-semibold text-lol-text-bright">
          {title}
        </caption>
        <thead className="text-caption text-lol-text">
          <tr>
            {columns.map((column, i) => (
              <th key={column} className={`py-1 ${i === 0 ? "text-left" : "pl-3 text-right"}`}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums text-lol-text-bright">
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-lol-border/40">
              {row.cells.map((cell, i) => (
                <td key={columns[i]} className={`py-2 ${i === 0 ? "" : "pl-3 text-right"}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// What the client only offers after a game: grades, mastery, honor, challenges
export function MatchPostGame({
  data,
  accountXp,
  players,
}: {
  data: Record<string, unknown> | undefined;
  accountXp?: MatchDetail["accountXp"];
  players: ParsedParticipant[];
}) {
  const champData = useChampionData();
  const [open, setOpen] = useState(false);
  const post = (data ?? {}) as Data;
  const mastery = post.mastery_updates;
  const honor: Data[] = post.honor ?? [];
  const challenges: Data[] = post.challenge_changes ?? [];
  const counters: Data[] = post.counters ?? [];
  const statstones = Object.entries((post.statstones ?? {}) as Data).filter(
    ([, v]) => Array.isArray(v) && v.length > 0,
  );

  const summary: string[] = [];
  if (mastery) {
    summary.push(
      `Grade ${mastery.grade || "—"}`,
      `+${formatNumber(mastery.pointsGained ?? 0)} points`,
      `Mastery level ${mastery.level}`,
      `Marks earned: ${mastery.tokensEarned ?? 0}`,
      `Points to next level: ${mastery.pointsUntilNextLevelAfterGame}`,
    );
  }
  // The mastery frames list every champion; only the played one is compared
  const change = (post.mastery_changes as Data[] | undefined)?.find(
    (c) => c.after && c.after.championId === mastery?.championId,
  );
  if (change?.before && change.before.championLevel !== change.after.championLevel) {
    summary.push(`Mastery level up ${change.before.championLevel} → ${change.after.championLevel}`);
  }
  if (accountXp) {
    summary.push(`+${formatNumber(accountXp.earned)} account XP`);
    if (accountXp.level > accountXp.levelBefore) {
      summary.push(`Account level up ${accountXp.levelBefore} → ${accountXp.level}`);
    }
  }
  if (post.honor_profile) summary.push(`Honor level ${post.honor_profile.honorLevel}`);

  // Everyone with a team grade, plus anyone who honored you
  const grades = new Map<string, Data>(
    (mastery?.memberGrades ?? []).map((g: Data) => [g.puuid, g]),
  );
  const honored = new Set<string>(honor.map((h) => h.puuid));
  const playerRows = [...new Set([...grades.keys(), ...honored])].map((puuid) => {
    const player = players.find((p) => p.puuid === puuid);
    const championId = grades.get(puuid)?.championId ?? player?.championId;
    return {
      key: puuid,
      cells: [
        player?.summonerName ?? "Unknown player",
        championId == null ? "—" : getChampionName(champData, championId),
        grades.get(puuid)?.grade || "—",
        honored.has(puuid) ? "✓" : "",
      ],
    };
  });
  const progressRows = [
    ...challenges.map((c) => ({
      key: `challenge-${c.id}`,
      cells: [
        c.name,
        `+${formatNumber(c.after - c.before)}`,
        c.level !== c.levelBefore ? `${c.level} (new)` : c.level,
      ],
    })),
    ...counters.map((c) => ({
      key: `counter-${c.name}`,
      cells: [c.name.replace("KIWI ", ""), formatNumber(c.value), "—"],
    })),
    ...statstones.map(([key, value]) => ({
      key: `statstone-${key}`,
      cells: [`Statstones: ${key}`, (value as unknown[]).length, "—"],
    })),
  ];

  if (summary.length === 0 && playerRows.length === 0 && progressRows.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <MatchHeading title="After the game.">
        <FilterChip onClick={() => setOpen((v) => !v)}>{open ? "Hide" : "Show"}</FilterChip>
      </MatchHeading>
      {open && (
        <>
          {summary.length > 0 && (
            <p className="text-body font-semibold tabular-nums text-lol-text-bright">
              {summary.join(" · ")}
            </p>
          )}
          <Table
            title="Players"
            columns={["Player", "Champion", "Team grade", "Honored you"]}
            rows={playerRows}
          />
          <Table
            title="Challenges and Mayhem counters"
            columns={["Name", "Gain / value", "Level"]}
            rows={progressRows}
          />
        </>
      )}
    </section>
  );
}

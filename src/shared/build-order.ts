// What every player of a champion builds: the order of finished items, the order skills are maxed
// in, and which items show up more against a certain kind of enemy team
import type { ChampionBuilds, ChampionMetaRow, EnemyTeamType, TimelineEvent } from "./api";
import { purchaseOrder, skillOrder } from "./match-build.ts";
import { TIER_MIN_GAMES } from "./tiers.ts";

export type BuildEvent = Pick<
  TimelineEvent,
  "event_type" | "timestamp_ms" | "participant_id" | "item_id" | "skill_slot" | "level_up_type"
>;

const SLOTS = 3;
const SHOWN = 4;
const MAX_RANK = 5;

// The basic skills in the order they were maxed, such as "QEW"; null when the game ended before
// the order was settled
export function maxOrder(skills: string[]): string | null {
  const points: Record<string, number> = { Q: 0, W: 0, E: 0 };
  const maxed: string[] = [];
  for (const skill of skills) {
    if (!(skill in points)) continue;
    if (++points[skill] === MAX_RANK) maxed.push(skill);
  }
  const rest = Object.keys(points)
    .filter((skill) => !maxed.includes(skill))
    .sort((a, b) => points[b] - points[a]);
  if (maxed.length === 0 || (rest.length > 1 && points[rest[0]] === points[rest[1]])) return null;
  return [...maxed, ...rest].join("");
}

// `finished` maps every finished item to the id its copies are counted under
export function buildOrder(
  picks: { win: number; participantId: number; events: BuildEvent[] }[],
  finished: Record<number, number>,
): ChampionBuilds["order"] {
  const slots = Array.from({ length: SLOTS }, () => ({
    games: 0,
    ms: 0,
    items: new Map<number, ChampionMetaRow & { ms: number }>(),
  }));
  const skills = new Map<string, { order: string; games: number; wins: number }>();
  let skillGames = 0;
  for (const { win, participantId, events } of picks) {
    const seen = new Set<number>();
    for (const { itemId, ms, sold } of purchaseOrder(events, participantId)) {
      const id = finished[itemId];
      if (sold || !id || seen.has(id)) continue;
      const slot = slots[seen.size];
      seen.add(id);
      const row = slot.items.get(id) ?? { id, games: 0, wins: 0, ms: 0 };
      slot.games++;
      slot.ms += ms;
      row.games++;
      row.wins += win;
      row.ms += ms;
      slot.items.set(id, row);
      if (seen.size === SLOTS) break;
    }
    const order = maxOrder(skillOrder(events, participantId));
    if (!order) continue;
    skillGames++;
    const row = skills.get(order) ?? { order, games: 0, wins: 0 };
    row.games++;
    row.wins += win;
    skills.set(order, row);
  }
  const byGames = (a: { games: number; wins: number }, b: { games: number; wins: number }) =>
    b.games - a.games || b.wins - a.wins;
  return {
    slots: slots.map(({ games, ms, items }) => ({
      games,
      avgMs: games > 0 ? ms / games : 0,
      items: [...items.values()]
        .sort(byGames)
        .slice(0, SHOWN)
        .map(({ ms: total, ...row }) => ({ ...row, avgMs: total / row.games })),
    })),
    skillGames,
    skills: [...skills.values()].sort(byGames).slice(0, SHOWN),
  };
}

export const ENEMY_TEAM_TYPES: EnemyTeamType[] = [
  "tanky",
  "magic",
  "physical",
  "healing",
  "crowdControl",
];

// A team is of a type when it is in the top quarter of all teams for that number. A tie at the
// line leaves the team out, so a number nobody has (all zero) makes no type.
export function teamTypes(
  teams: (Record<EnemyTeamType, number | null> & { key: string })[],
): Map<string, EnemyTeamType[]> {
  const types = new Map<string, EnemyTeamType[]>();
  for (const type of ENEMY_TEAM_TYPES) {
    const values = teams.flatMap((team) => team[type] ?? []).sort((a, b) => a - b);
    const line = values[Math.floor(values.length * 0.75) - 1] ?? Infinity;
    for (const team of teams) {
      if ((team[type] ?? 0) > line) types.set(team.key, [...(types.get(team.key) ?? []), type]);
    }
  }
  return types;
}

export const ENEMY_TYPE_MIN_GAMES = 10;
// Points of share an item must gain to be more than a coin toss between two samples
const MIN_LIFT = 5;

export function itemsByEnemyType(
  picks: { items: number[]; types: EnemyTeamType[] }[],
): ChampionBuilds["enemyTypes"] {
  const count = (rows: typeof picks) => {
    const items = new Map<number, number>();
    for (const { items: owned } of rows)
      for (const id of owned) items.set(id, (items.get(id) ?? 0) + 1);
    return items;
  };
  const usual = count(picks);
  return ENEMY_TEAM_TYPES.map((type) => {
    const rows = picks.filter((pick) => pick.types.includes(type));
    if (rows.length < ENEMY_TYPE_MIN_GAMES) return { type, games: rows.length, items: [] };
    const items = [...count(rows)]
      .map(([id, games]) => ({
        id,
        games,
        share: (games / rows.length) * 100,
        usual: ((usual.get(id) ?? 0) / picks.length) * 100,
      }))
      .filter((item) => item.games >= TIER_MIN_GAMES && item.share - item.usual >= MIN_LIFT)
      .sort((a, b) => b.share - b.usual - (a.share - a.usual) || b.games - a.games)
      .slice(0, SHOWN);
    return { type, games: rows.length, items };
  });
}

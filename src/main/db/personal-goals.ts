import { randomUUID } from "node:crypto";
import {
  localGoalDay,
  PERSONAL_GOAL_LIMIT,
  PERSONAL_GOAL_TARGET_LIMIT,
  type PersonalGoal,
  type PersonalGoalInput,
  type PersonalGoalsState,
} from "../../shared/personal-goals";
import { hasSavedStats, QUEUE_SCOPE_IDS } from "../../shared/queues";
import { db } from "../db";
import { statsSource } from "./filters";
import { getSetting, setSetting } from "./settings";
import { comparisonScope } from "./stats/patch-comparison";

export const PERSONAL_GOALS_KEY = "personal_goals";
type GoalStore = { version: 1; goals: PersonalGoal[]; deleted: string[] };
const emptyStore = (): GoalStore => ({ version: 1, goals: [], deleted: [] });
const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id);
const HOUR_MS = 3_600_000;
function validDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function validBoundary(day: string, timestamp: number, daysAfter = 0): boolean {
  // The goal may come from another time zone, so compare against the possible UTC offsets.
  const utcMidnight = Date.parse(`${day}T00:00:00Z`) + daysAfter * 24 * HOUR_MS;
  return Number.isSafeInteger(timestamp) && Math.abs(utcMidnight - timestamp) <= 14 * HOUR_MS;
}

function parseInput(value: unknown): PersonalGoalInput | null {
  if (!value || typeof value !== "object") return null;
  const { metric, target, account, queue, championId, lastDay } =
    value as Partial<PersonalGoalInput>;
  if (
    (metric !== "games" && metric !== "wins") ||
    typeof target !== "number" ||
    !Number.isSafeInteger(target) ||
    target < 1 ||
    target > PERSONAL_GOAL_TARGET_LIMIT ||
    typeof account !== "string" ||
    !account.trim() ||
    account.length > 128 ||
    (queue !== null &&
      (typeof queue !== "number" ||
        !Number.isSafeInteger(queue) ||
        !(Object.hasOwn(QUEUE_SCOPE_IDS, queue) || (queue > 0 && hasSavedStats(queue))))) ||
    (championId !== null &&
      (typeof championId !== "number" || !Number.isSafeInteger(championId) || championId < 1)) ||
    !validDay(lastDay)
  )
    return null;
  return { metric, target, account, queue, championId, lastDay };
}

function parseStore(raw: unknown): GoalStore | null {
  if (typeof raw !== "string") return null;
  try {
    const state = JSON.parse(raw) as Partial<GoalStore> | null;
    if (state?.version !== 1 || !Array.isArray(state.goals) || !Array.isArray(state.deleted))
      return null;
    if (!state.deleted.every(validId)) return null;
    const deleted = [...new Set(state.deleted)];
    const known = new Set(deleted);
    const goals: PersonalGoal[] = [];
    for (const goal of state.goals) {
      const input = parseInput(goal);
      if (
        !input ||
        !validId(goal.id) ||
        known.has(goal.id) ||
        !validDay(goal.startDay) ||
        goal.lastDay < goal.startDay ||
        !validBoundary(goal.startDay, goal.startsAt) ||
        !validBoundary(goal.lastDay, goal.endsAt, 1) ||
        goal.endsAt <= goal.startsAt
      )
        return null;
      known.add(goal.id);
      goals.push({
        ...input,
        id: goal.id,
        startDay: goal.startDay,
        startsAt: goal.startsAt,
        endsAt: goal.endsAt,
      });
    }
    return { version: 1, goals, deleted };
  } catch {
    return null; // An unsupported or damaged setting must not replace local goals on import.
  }
}

function loadGoals(): GoalStore {
  const raw = getSetting(PERSONAL_GOALS_KEY);
  if (raw === null) return emptyStore();
  const saved = parseStore(raw);
  if (!saved) throw new Error("Saved goals could not be read.");
  return saved;
}

export function mergePersonalGoals(local: string | null, incoming: unknown): string {
  const current = local === null ? emptyStore() : parseStore(local);
  const imported = parseStore(incoming);
  if (!current || !imported) return local ?? JSON.stringify(emptyStore());
  const known = new Set([...current.goals.map(({ id }) => id), ...current.deleted]);
  // Keep the local version, including a deletion. Imported deletions apply only to unknown IDs.
  return JSON.stringify({
    version: 1,
    goals: [...current.goals, ...imported.goals.filter(({ id }) => !known.has(id))],
    deleted: [...current.deleted, ...imported.deleted.filter((id) => !known.has(id))],
  });
}

export function getPersonalGoals(): PersonalGoalsState {
  const { goals } = loadGoals();
  const accounts = db
    .prepare(`
    SELECT puuid, game_name AS name, tag_line AS tag
    FROM visible_summoner ORDER BY last_seen DESC, puuid LIMIT 10000
  `)
    .all() as { puuid: string; name: string | null; tag: string | null }[];
  const visible = new Set(accounts.map(({ puuid }) => puuid));
  return {
    accounts: accounts.map(({ puuid, name, tag }) => ({
      puuid,
      label: name ? [name, tag].filter(Boolean).join("#") : "Saved account",
    })),
    goals: goals.map((goal) => {
      const { account, championId, queue, startsAt, endsAt, metric } = goal;
      if (account !== "all" && !visible.has(account)) return { ...goal, progress: null };
      const source = statsSource(account, championId === null ? "game" : "champion");
      const scope = comparisonScope(account, queue ?? undefined, source, championId ?? undefined);
      // Use the same representative appearance as Trends and count wins after choosing it.
      const { progress } = db
        .prepare(`
        SELECT COUNT(*) AS progress
        ${scope.from}
        WHERE ${scope.where} AND g.game_creation >= ? AND g.game_creation < ?
        ${metric === "wins" ? "AND ps.win = 1" : ""}
        LIMIT 1
      `)
        .get(...scope.params, startsAt, endsAt) as { progress: number };
      return { ...goal, progress };
    }),
  };
}

export function savePersonalGoal(id: unknown, value: unknown): void {
  if (id !== undefined && !validId(id)) throw new Error("Invalid goal ID.");
  const input = parseInput(value);
  if (!input) throw new Error("Choose a valid target, scope and last day.");
  if (
    input.account !== "all" &&
    !db.prepare("SELECT 1 FROM visible_summoner WHERE puuid = ? LIMIT 1").get(input.account)
  ) {
    throw new Error("Choose an available account.");
  }
  const state = loadGoals();
  const index = id === undefined ? -1 : state.goals.findIndex((goal) => goal.id === id);
  const previous = state.goals[index];
  if (id !== undefined && !previous) throw new Error("This goal is no longer available.");
  if (!previous && state.goals.length >= PERSONAL_GOAL_LIMIT)
    throw new Error("Remove a goal before adding another.");
  const today = new Date(Date.now());
  const startDay = previous?.startDay ?? localGoalDay(today);
  const startsAt = previous?.startsAt ?? today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(`${input.lastDay}T00:00:00`);
  const endsAt =
    previous?.lastDay === input.lastDay
      ? previous.endsAt
      : tomorrow.setDate(tomorrow.getDate() + 1);
  if (input.lastDay < startDay || !Number.isFinite(endsAt) || endsAt <= startsAt) {
    throw new Error("The last day must be on or after the start day.");
  }
  const goal = { ...input, id: previous?.id ?? randomUUID(), startDay, startsAt, endsAt };
  if (previous) state.goals[index] = goal;
  else state.goals.push(goal);
  setSetting(PERSONAL_GOALS_KEY, JSON.stringify(state));
}

export function deletePersonalGoal(id: unknown): void {
  if (!validId(id)) throw new Error("Invalid goal ID.");
  const state = loadGoals();
  const goals = state.goals.filter((goal) => goal.id !== id);
  if (goals.length === state.goals.length) return;
  setSetting(
    PERSONAL_GOALS_KEY,
    JSON.stringify({ ...state, goals, deleted: [...state.deleted, id] }),
  );
}

export const PERSONAL_GOAL_LIMIT = 12;
export const PERSONAL_GOAL_TARGET_LIMIT = 10000;

export interface PersonalGoalInput {
  metric: "games" | "wins";
  target: number;
  account: string;
  queue: number | null;
  championId: number | null;
  lastDay: string;
}

export interface PersonalGoal extends PersonalGoalInput {
  id: string;
  startDay: string;
  startsAt: number;
  endsAt: number;
}

export interface PersonalGoalsState {
  goals: (PersonalGoal & { progress: number | null })[];
  accounts: { puuid: string; label: string }[];
}

export function localGoalDay(date: Date): string {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

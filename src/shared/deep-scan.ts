// The deep scan's comparisons: what the stored raw game says against the rows built from it.
// No imports, so a script can test this; the worker parses the raw game and hands in plain values.

export type DeepCheckId = "deep-participants" | "deep-teams" | "deep-owner-win" | "deep-timeline";

export type DeepFinding = { check: DeepCheckId; gameId: number; detail: string };

export const DEEP_CHECKS: Record<DeepCheckId, { label: string; text: string }> = {
  "deep-participants": {
    label: "Players vs stored game",
    text: "The player rows differ from the players in the stored game",
  },
  "deep-teams": {
    label: "Teams vs stored game",
    text: "Team results or bans differ from the stored game",
  },
  "deep-owner-win": {
    label: "Your win vs stored game",
    text: "Your stat line's result differs from the stored game",
  },
  "deep-timeline": {
    label: "Timeline vs stored timeline",
    text: "The saved timeline rows differ from the stored timeline",
  },
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

type PlayerRow = { participant_id: number; puuid: string | null };

// Compared slot by slot. The owner's row may carry the saved account's form of the id instead of
// the stored game's (the app aligns it on purpose), so a slot holding the owner's id agrees.
export function participantsMismatch(
  gameId: number,
  fromRaw: readonly PlayerRow[],
  stored: readonly PlayerRow[],
  owner: string | null,
): DeepFinding | null {
  if (fromRaw.length !== stored.length) {
    return {
      check: "deep-participants",
      gameId,
      detail: `${plural(fromRaw.length, "player")} in the stored game, ${plural(stored.length, "row")}`,
    };
  }
  const bySlot = new Map(stored.map((row) => [row.participant_id, row.puuid]));
  const differs = fromRaw.filter((row) => {
    const saved = bySlot.get(row.participant_id);
    return saved !== row.puuid && (owner === null || saved !== owner);
  }).length;
  return differs === 0
    ? null
    : {
        check: "deep-participants",
        gameId,
        detail: `${differs} ${differs === 1 ? "player differs" : "players differ"} from the stored game`,
      };
}

type TeamSide = {
  teams: readonly { team_id: number; win: number | null }[];
  bans: readonly { team_id: number; pick_turn: number; champion_id: number }[];
};

const result = (win: number | null) => (win === null ? "has no result" : win ? "won" : "lost");

export function teamsMismatch(
  gameId: number,
  fromRaw: TeamSide,
  stored: TeamSide,
): DeepFinding | null {
  // A stored game without teams has nothing to say; the quick Teams check counts missing rows
  if (fromRaw.teams.length === 0) return null;
  const finding = (detail: string): DeepFinding => ({ check: "deep-teams", gameId, detail });
  if (fromRaw.teams.length !== stored.teams.length) {
    return finding(
      `${plural(fromRaw.teams.length, "team")} in the stored game, ${plural(stored.teams.length, "row")}`,
    );
  }
  for (const team of fromRaw.teams) {
    const row = stored.teams.find((other) => other.team_id === team.team_id);
    if (!row) return finding(`team ${team.team_id} has no row`);
    if (row.win !== team.win) {
      return finding(`team ${team.team_id} ${result(team.win)} in the stored game`);
    }
  }
  if (fromRaw.bans.length !== stored.bans.length) {
    return finding(
      `${plural(fromRaw.bans.length, "ban")} in the stored game, ${plural(stored.bans.length, "row")}`,
    );
  }
  const key = (ban: TeamSide["bans"][number]) =>
    `${ban.team_id}:${ban.pick_turn}:${ban.champion_id}`;
  const keys = new Set(stored.bans.map(key));
  const differs = fromRaw.bans.filter((ban) => !keys.has(key(ban))).length;
  return differs === 0
    ? null
    : finding(`${differs} ${differs === 1 ? "ban differs" : "bans differ"} from the stored game`);
}

export function ownerWinMismatch(
  gameId: number,
  fromRaw: number | null,
  stored: number | null,
): DeepFinding | null {
  if (fromRaw === null || stored === null || Boolean(fromRaw) === Boolean(stored)) return null;
  const word = (win: number) => (win ? "a win" : "a loss");
  return {
    check: "deep-owner-win",
    gameId,
    detail: `${word(fromRaw)} in the stored game, ${word(stored)} in your stats`,
  };
}

// frame_count holds participant frame rows, as insertTimeline saves them
export function timelineMismatch(
  gameId: number,
  fromRaw: number,
  stored: number,
): DeepFinding | null {
  return fromRaw === stored
    ? null
    : {
        check: "deep-timeline",
        gameId,
        detail: `${fromRaw} frame rows in the stored timeline, ${stored} saved`,
      };
}

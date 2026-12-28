// A break longer than this starts a new playing session, everywhere in the app
export const SESSION_GAP_MS = 2 * 60 * 60 * 1000;

type SessionTime = { game_creation: number; game_duration: number };

// Creation precedes the loading screen, so this is an estimate of the end time.
export function gameEndedAt(game: SessionTime): number {
  return game.game_creation + game.game_duration * 1000;
}

export function inSameSession(earlier: SessionTime, later: SessionTime): boolean {
  return later.game_creation - gameEndedAt(earlier) <= SESSION_GAP_MS;
}

export function summarizeSession(
  games: readonly { game_duration: number; is_remake: number; win: number; score: number | null }[],
) {
  let wins = 0;
  let losses = 0;
  let playedSec = 0;
  let ratedGames = 0;
  let scoreSum = 0;
  for (const game of games) {
    playedSec += game.game_duration;
    if (game.is_remake) continue;
    if (game.win) wins++;
    else losses++;
    if (game.score != null) {
      ratedGames++;
      scoreSum += game.score;
    }
  }
  return {
    games: games.length,
    wins,
    losses,
    playedSec,
    ratedGames,
    avgScore: ratedGames ? scoreSum / ratedGames : null,
  };
}

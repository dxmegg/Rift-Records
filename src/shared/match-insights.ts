// Plain sentences about when and how often one player died, from the saved match timeline

export interface DeathSourceEvent {
  event_type: string;
  victim_id: number | null;
  timestamp_ms: number;
}

const clock = (ms: number) =>
  `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

const THIRDS = ["first", "middle", "last"] as const;

// When one player's first pentakill happened, from their kills: five different victims, the second
// to fourth kill within 10 s of the one before, the fifth within 30 s
export function pentakillMs(
  kills: { timestamp_ms: number; victim_id: number | null }[],
): number | null {
  let chain: (number | null)[] = [];
  let last = 0;
  for (const kill of [...kills].sort((a, b) => a.timestamp_ms - b.timestamp_ms)) {
    const inTime = kill.timestamp_ms - last <= (chain.length === 4 ? 30_000 : 10_000);
    // A victim killed again starts the count anew from after their earlier death
    chain = inTime ? chain.slice(chain.indexOf(kill.victim_id) + 1) : [];
    chain.push(kill.victim_id);
    last = kill.timestamp_ms;
    if (chain.length === 5) return last;
  }
  return null;
}

export function deathInsights(
  events: DeathSourceEvent[],
  participantId: number,
  durationMs: number,
): string[] {
  const times = events
    .filter((e) => e.event_type === "CHAMPION_KILL" && e.victim_id === participantId)
    .map((e) => e.timestamp_ms)
    .sort((a, b) => a - b);
  const n = times.length;
  if (n === 0) return ["Never died."];

  const out = [
    `Died ${n} ${n === 1 ? "time" : "times"}${
      n > 1 && durationMs > 0
        ? `, about once every ${(durationMs / 60_000 / n).toFixed(1)} min`
        : ""
    }.`,
  ];
  if (times[0] < 240_000) out.push(`First death came early, at ${clock(times[0])}.`);
  const quick = times.filter((t, i) => i > 0 && t - times[i - 1] < 45_000).length;
  if (quick > 0) out.push(`${quick} of ${n} deaths came within 45 s of the one before.`);
  if (n >= 4 && durationMs > 0) {
    const counts = [0, 0, 0];
    for (const t of times) counts[Math.min(2, Math.floor((t / durationMs) * 3))]++;
    const top = counts.indexOf(Math.max(...counts));
    if (counts[top] * 2 >= n)
      out.push(
        `${counts[top]} of ${n} deaths fell in the ${THIRDS[top]} third of the game (${clock((durationMs / 3) * top)} to ${clock((durationMs / 3) * (top + 1))}).`,
      );
  }
  return out;
}

// Who is on which side, and the one sentence under the team score of the match page
export interface SidePlayer {
  teamId: number;
  playerSubteamId: number | null;
  kills: number;
  assists: number;
  totalDamageDealtToChampions: number;
}

// Arena puts players in subteams; every other mode uses the plain team
export const teamOf = (p: SidePlayer) => p.playerSubteamId || p.teamId;

// Team ids with the home team first
export function sidesOf<T extends SidePlayer>(players: T[], home: T | undefined) {
  const homeTeam = home ? teamOf(home) : undefined;
  return [...new Set(players.map(teamOf))].sort((a, b) =>
    a === homeTeam ? -1 : b === homeTeam ? 1 : a - b,
  );
}

export const sum = <T>(players: T[], get: (p: T) => number) =>
  players.reduce((n, p) => n + get(p), 0);

// Who dealt more damage and how many of the kills the picked player was in
export function heroSentence<T extends SidePlayer>(
  players: T[],
  home: T | undefined,
  focus: T,
  championName: string,
): string | null {
  const sides = sidesOf(players, home);
  if (sides.length !== 2) return null;
  const [mine, other] = sides.map((side) => players.filter((p) => teamOf(p) === side));
  const dmg = (list: T[]) => sum(list, (p) => p.totalDamageDealtToChampions);
  const [a, b] = [dmg(mine), dmg(other)];
  const edge = Math.round((Math.max(a, b) / Math.max(1, Math.min(a, b)) - 1) * 100);
  const lead = a >= b ? "Your team" : "The other team";
  const first =
    edge >= 5 ? `${lead} dealt ${edge}% more damage.` : "Damage was even between the teams.";
  const own = teamOf(focus) === sides[0] ? mine : other;
  const kills = sum(own, (p) => p.kills);
  return kills > 0
    ? `${first} ${championName} had a hand in ${focus.kills + focus.assists} of the ${kills} kills.`
    : first;
}

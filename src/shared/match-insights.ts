// Plain sentences about when and how often one player died, from the saved match timeline

export interface DeathSourceEvent {
  event_type: string;
  victim_id: number | null;
  timestamp_ms: number;
}

const clock = (ms: number) =>
  `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

const THIRDS = ["first", "middle", "last"] as const;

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

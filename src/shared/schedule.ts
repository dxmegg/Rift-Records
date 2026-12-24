// Connect ticks to sit out after failed attempts: League is usually just closed, and every attempt
// spawns PowerShell. Three quick tries, then one tick longer each time, up to 6 ticks (30 s).
export function connectSkips(failures: number): number {
  return Math.min(5, Math.max(0, failures - 3));
}

const REPAIR_EVERY_MS = 7 * 24 * 60 * 60_000;

export const repairStamp = (version: string, now: number) => `${version}@${now}`;

// The startup rating repair reads every match, so it runs after an app update or once a week
export function repairDue(stamp: string | null, version: string, now: number): boolean {
  const [stampVersion, at] = (stamp ?? "").split("@");
  const age = now - Number(at);
  return !(stampVersion === version && age >= 0 && age < REPAIR_EVERY_MS);
}

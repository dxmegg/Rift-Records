import * as dragon from "./dragon";
import { getDbPath } from "./db/connection";
import { runWorker } from "./scan-job";
import { jobs } from "./jobs";
import type { StaticDataState } from "../shared/api";
import { STATIC_SETS, unknownIds } from "../shared/static-data";

// The static data panel: each set's copy on disk, the ids stored games use that it does not know,
// and a job that downloads every set again (nothing is written to the database)

export async function staticDataState(): Promise<StaticDataState> {
  // Groups every stored player's ids: in the worker, so the window does not wait on it
  const got: { used?: Record<string, Array<{ id: number; games: number }>> } = {};
  const reading = runWorker(
    { task: "used-ids", dbPath: getDbPath() },
    new AbortController().signal,
    (message) => {
      if (message.type === "used-ids") got.used = message.used;
    },
  );
  const [known] = await Promise.all([dragon.knownStaticIds(), reading]);
  const used = got.used;
  if (!used) throw new Error("The worker sent no ids");
  const files = dragon.staticDataFiles();
  return {
    championVersion: files.championVersion,
    sets: STATIC_SETS.map((id) => {
      const inGames = used[id] ?? [];
      const games = new Map(inGames.map((u) => [u.id, u.games]));
      return {
        id,
        ...files[id],
        unknown: unknownIds(
          inGames.map((u) => u.id),
          known[id],
        ).map((unknownId) => ({ id: unknownId, games: games.get(unknownId) ?? 0 })),
      };
    }),
  };
}

export function refreshStaticData(): { ok: true } | { ok: false; message: string } {
  const started = jobs.start({
    kind: "static",
    title: "Refresh static data",
    phases: STATIC_SETS.map((id) => ({ id, label: id })),
    writes: false,
    logFile: "database-manager",
    run: async (ctx) => {
      for (const [index, id] of STATIC_SETS.entries()) {
        await ctx.checkpoint();
        ctx.phase(index, `Downloading ${id}`);
        const before = dragon.staticDataFiles()[id].savedAt;
        await dragon.refreshStaticSet(id);
        const after = dragon.staticDataFiles()[id];
        ctx.log(
          after.savedAt !== before && after.savedAt ? "info" : "warn",
          after.savedAt !== before && after.savedAt
            ? `${id}: ${after.entries ?? 0} entries`
            : `${id}: not downloaded, the old copy stays`,
        );
        ctx.progress({ done: index + 1, total: STATIC_SETS.length });
      }
    },
  });
  return started.started ? { ok: true } : { ok: false, message: started.by };
}

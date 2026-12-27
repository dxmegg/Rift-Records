# Technical documentation

Use the relevant rows as entry points. Follow imports, registrations, UI callers, and tests for the target revision before describing behavior.

| Topic                               | Owning sources and what to verify                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack and entry points              | `package.json` and `electron.vite.config.ts` define the Windows packaging, Electron, React 19, TypeScript, Vite, Tailwind CSS v4 and SQLite with `better-sqlite3`. Check `components.json` and `src/renderer/components/ui/` for shadcn/ui.                                                                                                                                                                                                                                                                                                                                                     |
| Four Electron layers                | `src/main/index.ts` starts the window and registers IPC. `src/preload/index.ts` exposes the bridge. `src/shared/` holds types and logic, with the public bridge contract in `src/shared/api.ts`. `src/renderer/` owns UI and routes. Trace a call from the renderer through preload to `src/main/ipc-handlers.ts`, and trace emitted events back to the UI.                                                                                                                                                                                                                                     |
| SQLite and data lifecycle           | Start with `src/main/db/schema.ts`, `src/main/db/connection.ts`, and `src/main/db/ingest.ts`. Compare fresh schema with migration paths and verify columns, constraints, and backfills. Read `src/main/db/transfer.ts` for export/import format and compatibility. Use `src/main/backup.ts`, `src/main/paths.ts` and `src/main/storage.ts` for snapshots, recovery and paths. Check `scripts/check-transfer.mjs` and `scripts/check-storage.mjs`.                                                                                                                                               |
| LoL sources and queues              | Start with `src/shared/queues.ts`, `src/main/db/filters.ts`, and `src/shared/source-capabilities.ts`. Check ARAM Mayhem, ARAM, Summoner's Rift, Arena, and LCU handling of custom games, tutorials and Practice Tool. Distinguish capture, visibility, eligibility for statistics, and historical recovery. Check live, post-game, and backfill limits per source, queue, and data kind.                                                                                                                                                                                                        |
| Capture, history and static data    | `src/main/lcu/capture.ts` and `src/main/lcu/polling.ts` handle local LCU capture. `src/main/lcu/live.ts` reads the local Live Client Data API on port 2999. `src/main/lcu/historyService.ts` and `src/main/lcu/bulkDownload.ts` handle SGP. `src/main/riot-api.ts` and `src/shared/proxy.ts` route Riot API calls through Cloudflare Workers. Check source choice and fallbacks in `src/main/data-download.ts`. For Data Dragon and CommunityDragon, trace `src/main/dragon.ts`, `src/main/dragon-assets.ts`, and `src/main/static-data-job.ts`. Describe what each source can actually supply. |
| Background jobs and the Tools pages | Trace `src/main/jobs/engine.ts`, `src/main/jobs/index.ts`, `src/shared/jobs.ts`, and the handler for the operation. Verify task states, progress, pause/resume/stop support and confirmation or backup gates per job. Check entry points and labels in `src/renderer/App.tsx`, `src/renderer/pages/Settings.tsx`, and `src/renderer/pages/database-manager/`. Verify Live Game and other navigation labels in `src/renderer/components/Sidebar.tsx`.                                                                                                                                            |
| Scoring and quality                 | Read `src/shared/opScore.ts` and `src/main/db/scoring.ts` for score selection, calculation, storage, and recomputation. For grades, start with `src/renderer/lib/quality.ts` and `src/renderer/components/QualityValue.tsx`. Trace queue-to-mode mapping in `src/shared/queues.ts` and any shared quality module that exists at the target revision. Verify thresholds, units, boundary comparisons, minimum sample and smoothing rules at the call site.                                                                                                                                       |
| Visual system                       | Use `DESIGN.md` for The Obsidian Archive and `src/renderer/global.css`, the later `theme-experiment.css` import and `src/renderer/lib/appearance.ts` for implementation. Verify the shipped Dark and Light cascades, shared Motion block and `lib/motion.ts`, header Art picker, Geist and IBM Plex Mono. Match scopes share the accent selected in Appearance. Separate shipped defaults, user overrides and design intent.                                                                                                                                                                                      |

## Technical outline

```markdown
# <Subsystem>

## Scope and version

<Revision and what the subsystem owns>

## Data flow and interfaces

<Caller → contract → implementation → persistence or output>

## Limits and failure handling

<Source or mode limits, empty states, retries, or recovery as applicable>

## Verification

<Source links and owning checks>
```

For changes between revisions, trace which contracts, stored data, and user-facing behavior moved. Update the explanation at the owning location and link to it from other docs. Prefer relative source links that resolve at the documented revision.

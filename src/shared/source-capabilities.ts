// What each download source can give, for which games and how far back. One table feeds the
// downloader's "What each source can do" panel, the smart fill order and the plan's notes.
// Type imports only, so a script can test this.
import type { DataSource, DownloadStep } from "./data-download";

export type DataKind = "game" | "challenges" | "timeline" | "skill-order" | "pings" | "augments";

export type SourceCapability = {
  source: DataSource;
  gives: DataKind[];
  queues: "all" | { except: number[] };
  history: string;
  limits: string;
  needsClient: boolean;
  note: string | null;
};

export const DATA_KIND_LABELS: Record<DataKind, string> = {
  game: "New games",
  challenges: "Challenges",
  timeline: "Timeline",
  "skill-order": "Skill order",
  pings: "Pings",
  augments: "Augments",
};

// Same ids as MAYHEM_QUEUE_IDS and QUEUE_ID_MAYHEM_CUSTOM in queues.ts (the test holds them equal)
const MAYHEM = [2400, 2450];
const MAYHEM_CUSTOM = 3270;

const SGP_LIMITS = "No published limits: one request at a time, 0.5 s apart";
const RIOT_LIMITS_TEXT = "Riot key: 20 per 1 s, 100 per 2 min, used at 80%";

export const SOURCE_CAPABILITIES: Record<DataSource, SourceCapability> = {
  // SUMMARY + DETAILS of the account's list (inventory §4, checked live): challenges, pings,
  // augments and the full timeline. The list holds no custom Mayhem (0 ids for q_3270,
  // listGamesMissingFullData). 100 games of DETAILS ≈ 107 MB (inventory §4).
  "sgp-bulk": {
    source: "sgp-bulk",
    gives: ["challenges", "timeline", "skill-order", "pings", "augments"],
    queues: { except: [MAYHEM_CUSTOM] },
    history: "Last 1000 games of the account",
    limits: `${SGP_LIMITS}; 100 games ≈ 107 MB`,
    needsClient: true,
    note: "Fills stored games only",
  },
  // The same data one game at a time by id (inventory §4: works for any game id); custom Mayhem
  // is left out like for the list (64 of 94 stored custom games were set aside after asking)
  "sgp-single": {
    source: "sgp-single",
    gives: ["challenges", "timeline", "skill-order", "pings", "augments"],
    queues: { except: [MAYHEM_CUSTOM] },
    history: "Any game by id; how far back not measured yet",
    limits: SGP_LIMITS,
    needsClient: true,
    note: "Fills stored games only",
  },
  // /lol-match-history/v1/games/{gameId}: participants carry playerAugment1–6 but no challenge
  // counters or pings (per lcu.kebs.dev, not checked live). The ids come from the service's
  // list, so the reach is the list's. Custom Mayhem games in the database all came from the client.
  "lcu-details": {
    source: "lcu-details",
    gives: ["game", "augments"],
    queues: "all",
    history: "Games on the service's list (last 1000)",
    limits: SGP_LIMITS,
    needsClient: true,
    note: "Adds games not stored yet",
  },
  // /lol-match-history/v1/game-timelines/{gameId} (per lcu.kebs.dev, not checked live). Stored client timelines of
  // Mayhem have no skill order (listGamesMissingFullData). Whether it holds custom Mayhem is not
  // known: the code asks for them, 0 of 94 stored have a timeline.
  "lcu-timeline": {
    source: "lcu-timeline",
    gives: ["timeline"],
    queues: "all",
    history: "Not measured yet",
    limits: SGP_LIMITS,
    needsClient: true,
    note: "No skill order; custom Mayhem not known",
  },
  // Match-V5 answers 403 for Mayhem (checked 2026-12-04); the participants carry
  // challenges and pings (scanner fixes); Fill gaps also asks for the timeline
  "match-v5": {
    source: "match-v5",
    gives: ["game", "challenges", "timeline", "skill-order", "pings"],
    queues: { except: [...MAYHEM, MAYHEM_CUSTOM] },
    history: "Not measured yet",
    limits: RIOT_LIMITS_TEXT,
    needsClient: false,
    note: "New games come without a timeline",
  },
  // The same API listed to the end (up to 10 000 ids), compared with the service's list
  "match-v5-ids": {
    source: "match-v5-ids",
    gives: ["game", "challenges", "pings"],
    queues: { except: [...MAYHEM, MAYHEM_CUSTOM] },
    history: "Not measured yet",
    limits: RIOT_LIMITS_TEXT,
    needsClient: false,
    note: "Adds games not stored yet, without a timeline",
  },
};

export function canFill(source: DataSource, queueId: number): boolean {
  const { queues } = SOURCE_CAPABILITIES[source];
  return queues === "all" || !queues.except.includes(queueId);
}

// Decision D1 of stage 3b: Match-V5 before the client's timeline, which lacks the skill order
export const SMART_FILL_ORDER: readonly DataSource[] = [
  "sgp-bulk",
  "sgp-single",
  "match-v5",
  "lcu-timeline",
];

export function smartFillSteps(): DownloadStep[] {
  return SMART_FILL_ORDER.map((source) => ({ source, mode: "missing" }));
}

// fallback: games planned for an earlier source that this one can still take if that one fails
export type SmartFillPlan = {
  bySource: Array<{ source: DataSource; games: number; fallback: number }>;
  unrecoverable: Array<{ reason: string; games: number }>;
  total: number;
};

// Which source a smart fill reaches each missing game with: the first in SMART_FILL_ORDER that
// takes it. SGP bulk only gets games on the service's list; Match-V5 only steps in when the
// service fails, so it gets no game up front.
export function splitSmartFill(
  games: Array<{ game_id: number; queue_id: number }>,
  listedOnSgp: Set<number>,
  setAside: number,
): SmartFillPlan {
  const bySource = SMART_FILL_ORDER.map((source) => ({ source, games: 0, fallback: 0 }));
  let noSource = 0;
  for (const game of games) {
    const first = bySource.find(
      ({ source }) =>
        source !== "match-v5" &&
        (source !== "sgp-bulk" || listedOnSgp.has(game.game_id)) &&
        canFill(source, game.queue_id),
    );
    if (!first) {
      noSource++;
      continue;
    }
    first.games++;
    const v5 = bySource.find(({ source }) => source === "match-v5");
    if (v5 && bySource.indexOf(first) < bySource.indexOf(v5) && canFill("match-v5", game.queue_id))
      v5.fallback++;
  }
  const unrecoverable = [
    { reason: "A source answered earlier that it does not have them", games: setAside },
    { reason: "No source takes this game mode", games: noSource },
  ].filter((line) => line.games > 0);
  return { bySource, unrecoverable, total: games.length + setAside };
}

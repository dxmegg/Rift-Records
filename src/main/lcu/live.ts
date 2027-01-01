import https from "https";
import * as db from "../db";
import { currentTransfer } from "../activity";
import { encodeLiveRecording } from "./encode-live-recording";
import type { LiveFull, LiveSeriesPoint, StoredLiveBody, LiveSessionData } from "../../shared/api";
import { MAYHEM_QUEUE_IDS, QUEUE_ID_MAYHEM_CUSTOM, QUEUE_LABELS } from "../../shared/queues";
import {
  normalizeLiveSnapshot,
  sessionChampionId,
  type LiveSessionMetadata,
} from "../../shared/live-snapshot";
import { livePlayerKey } from "../../shared/live-identity";
import { skillCap } from "../../shared/skills";
import { loadItemData, refreshStaticSet } from "../dragon";
import {
  status,
  isClientConnected,
  lcuRequest,
  getCurrentSummoner,
  fetchGameflowPhase,
} from "./connection";
import { fetchClientProfile } from "./profile";

// Live Client Data API on 127.0.0.1:2999 uses a self-signed cert. This is a
// localhost-only service so skipping verification here is acceptable.
function liveClientGet(path: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const req = https.get(
      { host: "127.0.0.1", port: 2999, path, rejectUnauthorized: false, timeout: 1500 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`status ${res.statusCode}`));
          return;
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve(body));
        // A connection cut halfway through the body is reported here, not on the request
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("timeout"));
    });
  });
}

// ---- Full live snapshot ----

export const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

export const num = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

export const rec = (v: unknown): Record<string, any> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {};

const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);

// The gameflow session knows ids and puuids the Live Client API leaves out (champion id, summoner spell
// ids, puuid), so players are matched to it by name. It is only reachable while the LCU is connected.
async function readGameSession(): Promise<LiveSessionMetadata> {
  const empty = { phase: null, queueId: null, gameId: null, roster: [] };
  if (!isClientConnected()) return empty;
  try {
    const session = rec(await lcuRequest("/lol-gameflow/v1/session"));
    const gameData = rec(session.gameData);
    return {
      phase: session.phase ? str(session.phase) : null,
      queueId: typeof rec(gameData.queue).id === "number" ? rec(gameData.queue).id : null,
      gameId: gameData.gameId ? num(gameData.gameId) : null,
      roster: [...list(gameData.teamOne), ...list(gameData.teamTwo)].map(rec),
      // Everything the client says about the game, minus the lobby password and the spectator key
      data: Object.fromEntries(
        Object.entries(gameData).filter(([k]) => k !== "password" && k !== "spectatorKey"),
      ),
    };
  } catch {
    // The client may disconnect between the connection check and this request.
    return empty;
  }
}

const LIVE_SAMPLE_TTL_MS = 1_000;
let pendingLiveSample: Promise<LiveFull> | null = null;
let lastLiveSample: { value: LiveFull; at: number } | null = null;

export function fetchLiveFull(reuseRecent = false): Promise<LiveFull> {
  if (
    reuseRecent &&
    status === "ingame" &&
    lastLiveSample &&
    performance.now() - lastLiveSample.at < LIVE_SAMPLE_TTL_MS
  )
    return Promise.resolve(lastLiveSample.value);
  pendingLiveSample ??= readLiveFull()
    .then((value) => {
      lastLiveSample = value.state === "in-game" ? { value, at: performance.now() } : null;
      return value;
    })
    .finally(() => {
      pendingLiveSample = null;
    });
  return pendingLiveSample;
}

async function readLiveFull(): Promise<LiveFull> {
  const noGame: LiveFull = {
    fetchedAt: Date.now(),
    state: "no-game",
    gameflowPhase: null,
    game: null,
    me: null,
    players: [],
    events: [],
    raw: null,
  };

  let raw: Record<string, unknown>;
  try {
    raw = rec(JSON.parse(await liveClientGet("/liveclientdata/allgamedata")));
  } catch (err) {
    // A closed port means no match and 404 a match still loading; anything else is a failed read
    const readFailed = rec(err).code !== "ECONNREFUSED" && rec(err).message !== "status 404";
    const session = await readGameSession();
    return {
      ...noGame,
      // The session can disappear before the Live view sees the post-game screen.
      gameflowPhase: session.phase ?? (isClientConnected() ? await fetchGameflowPhase() : null),
      gameflowGameId: session.gameId,
      readFailed,
    };
  }
  const fetchedAt = Date.now();
  const session = await readGameSession();
  const items = await loadItemData().catch(() => null);
  return normalizeLiveSnapshot(raw, session, fetchedAt, (id) => {
    // An item from a patch newer than the list in memory: fetch it again, once per item
    if (items && !items[id] && !askedItems.has(id)) {
      askedItems.add(id);
      void refreshStaticSet("items").catch(() => {
        // The list in use stays; the next start tries again
      });
    }
    return items?.[id]?.price;
  });
}

const askedItems = new Set<number>();

const CHECKPOINT_MS = 30_000;

// Consecutive samples without a game before it counts as over (a few seconds, not one dropped request)
const MISSES_BEFORE_END = 3;

// Momentary readings that say nothing about how strong the champion is
const SKIP_STATS = new Set(["currentHealth", "resourceValue", "resourceType"]);

// Game seconds between two points of the stored flow series
const SERIES_STEP_SEC = 5;

type Recording = db.LiveStatRecording & {
  lastSaveAttempt: number;
  dirty: boolean;
  misses: number;
  // The latest full snapshot and the flow series, written with the peaks so they end up with the match
  snapshot: LiveFull | null;
  series: LiveSeriesPoint[];
  firstSampleSec: number | null;
  playerIds: string[];
  itemLog: NonNullable<StoredLiveBody["itemLog"]>;
  skillLog: NonNullable<StoredLiveBody["skillLog"]>;
  statSeries: NonNullable<StoredLiveBody["statSeries"]>;
  spellLog: NonNullable<StoredLiveBody["spellLog"]>;
  champSelect: StoredLiveBody["champSelect"];
  // Last seen state, to turn snapshots into change logs
  prevItems: Map<string, Map<number, number>>;
  prevSkills: Record<string, number>;
  prevSpells: Map<string, string>;
};

// The last champion select seen by the lobby poll, attached to the game that follows it
let lastChampSelect: { at: number; value: NonNullable<LiveSessionData["champSelect"]> } | null =
  null;

const CHAMP_SELECT_MAX_AGE_MS = 30 * 60_000;

const STAT_SERIES_STEP_SEC = 5;

// Turns one snapshot into the per-player series point, inventory changes, skill order and stat series
function collectExtras(rec: Recording, snap: LiveFull, t: number, sample: Record<string, number>) {
  rec.firstSampleSec ??= t;
  if (rec.playerIds.length === 0) rec.playerIds = snap.players.map(livePlayerKey);

  for (const p of snap.players) {
    const key = livePlayerKey(p);
    if (
      !p.missing?.includes("items") &&
      p.items.every((item) => !item.missing?.includes("count"))
    ) {
      const now = new Map<number, number>();
      for (const it of p.items) now.set(it.id, (now.get(it.id) ?? 0) + it.count);
      const before = rec.prevItems.get(key) ?? new Map<number, number>();
      for (const id of new Set([...now.keys(), ...before.keys()])) {
        const d = (now.get(id) ?? 0) - (before.get(id) ?? 0);
        if (d !== 0) {
          rec.itemLog.push({ t, p: key, id, d });
          rec.dirty = true;
        }
      }
      rec.prevItems.set(key, now);
    }

    for (const [slot, spell] of [
      [1, p.spellOne],
      [2, p.spellTwo],
    ] as const) {
      const id = `${key}|${slot}`;
      const seen = spell.key || spell.name;
      if (!seen || rec.prevSpells.get(id) === seen) continue;
      rec.prevSpells.set(id, seen);
      rec.spellLog.push({ t, p: key, slot, name: spell.name, key: spell.key ?? "" });
      rec.dirty = true;
    }
  }

  // prevSkills holds the highest rank seen per key: the client's readings flicker, so only a new
  // maximum (within the rank cap) counts as a level-up
  for (const a of snap.me?.abilities ?? []) {
    if (a.key === "Passive" || a.rankKnown === false) continue;
    const have = rec.prevSkills[a.key] ?? 0;
    const target = Math.min(a.level, skillCap(a.key));
    for (let rank = have + 1; rank <= target; rank++) {
      rec.skillLog.push({ t, key: a.key, level: rank });
      rec.dirty = true;
    }
    rec.prevSkills[a.key] = Math.max(have, target);
  }

  const lastStat = rec.statSeries[rec.statSeries.length - 1];
  if (!lastStat || t < lastStat.t || t - lastStat.t >= STAT_SERIES_STEP_SEC) {
    // Momentary readings are left out of the peaks but kept in the series
    const stats = { ...sample };
    for (const key of ["currentHealth", "resourceValue"]) {
      const value = snap.me?.stats[key];
      if (typeof value === "number") stats[key] = value;
    }
    rec.statSeries.push({ t, stats });
  }
}

let recording: Recording | null = null;
const pendingFinalRecordings = new Map<number, Recording>();
let recordingWrites = Promise.resolve();

let recordBusy = false;

export function isRecording(): boolean {
  return recording !== null;
}

// The game running now, or null; read by the Live games report
export function currentGame() {
  const snap = recording?.snapshot;
  if (!recording || !snap || recording.misses > 0) return null;
  const { puuid: uploaderPuuid, championId, queueId, gameId } = recording;
  if (championId == null || queueId == null) return null;
  return {
    uploaderPuuid,
    championId,
    queueId,
    gameId,
    gameTime: Math.floor(snap.game?.timeSec ?? 0),
  };
}

function queueRecordingWrite(
  rec: Recording,
  final: boolean,
  onFinal?: (gameId: number) => void,
): Promise<void> {
  const save = async () => {
    if (final && pendingFinalRecordings.get(rec.gameId) !== rec) return;
    if (!rec.snapshot) return;
    rec.lastSaveAttempt = Date.now();
    const duration = Math.round(rec.snapshot.game?.timeSec ?? 0);
    const payload = await encodeLiveRecording(
      {
        snapshot: rec.snapshot,
        series: rec.series,
        firstSampleSec: rec.firstSampleSec ?? undefined,
        playerIds: rec.playerIds,
        itemLog: rec.itemLog,
        skillLog: rec.skillLog,
        statSeries: rec.statSeries,
        spellLog: rec.spellLog,
        champSelect: rec.champSelect,
      },
      final,
    );
    db.saveLiveRecording(rec, duration, payload, final);
    rec.dirty = false;
    if (final) {
      pendingFinalRecordings.delete(rec.gameId);
      onFinal?.(rec.gameId);
    }
  };
  recordingWrites = recordingWrites.then(save).catch((err: unknown) => {
    console.log("Saving live stats failed:", err);
  });
  return recordingWrites;
}

async function finishRecording(onFinal?: (gameId: number) => void): Promise<void> {
  if (!recording) return;
  const finished = recording;
  pendingFinalRecordings.set(finished.gameId, finished);
  recording = null;
  await queueRecordingWrite(finished, true, onFinal);
}

export async function flushFinishedRecordings(): Promise<boolean> {
  for (const pending of pendingFinalRecordings.values()) await queueRecordingWrite(pending, true);
  return pendingFinalRecordings.size === 0;
}

export function discardFinishedRecordings(): void {
  pendingFinalRecordings.clear();
}

export async function persistRecording(): Promise<void> {
  await flushFinishedRecordings();
  if (recording) await queueRecordingWrite(recording, false);
}

// An app restart (or a few missed samples) mid-game starts a new recording. It carries on from what
// was saved, or the next checkpoint would overwrite it
function restoreRecording(into: Recording) {
  for (const { stat, peak, final } of db.getGameStatPeaks(into.gameId)) {
    into.peaks[stat] = peak;
    into.finals[stat] = final;
  }
  const saved = db.getLiveGameData(into.gameId);
  if (!saved) return;
  into.series = saved.series;
  into.firstSampleSec = saved.firstSampleSec ?? null;
  into.playerIds = saved.playerIds ?? [];
  into.itemLog = saved.itemLog ?? [];
  into.skillLog = saved.skillLog ?? [];
  into.statSeries = saved.statSeries ?? [];
  into.spellLog = saved.spellLog ?? [];
  into.champSelect = saved.champSelect ?? into.champSelect;
  for (const { p, id, d } of into.itemLog) {
    const items = into.prevItems.get(p) ?? new Map<number, number>();
    const count = (items.get(id) ?? 0) + d;
    if (count) items.set(id, count);
    else items.delete(id);
    into.prevItems.set(p, items);
  }
  for (const { key, level } of into.skillLog) {
    into.prevSkills[key] = Math.max(into.prevSkills[key] ?? 0, level);
  }
  for (const { p, slot, name, key } of into.spellLog)
    into.prevSpells.set(`${p}|${slot}`, key || name);
}

// What the recorder has of the running game, for a screen that was opened after it began
export function getLiveHistory(hydratedGameId?: number) {
  if (!recording) return null;
  const me = recording.snapshot?.players.find((p) => p.isMe);
  const mine = me ? livePlayerKey(me) : null;
  return {
    gameId: recording.gameId,
    log: {
      skills: recording.skillLog,
      items: recording.itemLog.filter((e) => e.p === mine),
      from: recording.series[0]?.t,
    },
    peaks: recording.peaks,
    series:
      recording.gameId === hydratedGameId
        ? []
        : recording.series.map(({ t, ORDER, CHAOS }) => ({ t, ORDER, CHAOS })),
  };
}

function statSample(snap: LiveFull): Record<string, number> | null {
  const me = snap.me;
  if (!me) return null;
  const row = snap.players.find((p) => p.isMe);
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(me.stats)) {
    if (typeof value === "number" && !SKIP_STATS.has(key)) out[key] = value;
  }
  if ("maxHealth" in out && "armor" in out) {
    out.effectiveHpPhysical = out.maxHealth * (1 + out.armor / 100);
  }
  if ("maxHealth" in out && "magicResist" in out) {
    out.effectiveHpMagic = out.maxHealth * (1 + out.magicResist / 100);
  }
  if (!me.missing?.includes("level")) out.level = me.level;
  if (!me.missing?.includes("currentGold")) out.gold = me.currentGold;
  for (const key of [
    "kills",
    "deaths",
    "assists",
    "creepScore",
    "wardScore",
    "itemValue",
  ] as const) {
    if (row && !row.missing?.includes(key)) out[key] = row[key];
  }
  return out;
}

export async function recordTick(
  stopped: () => boolean = () => false,
  onFinal?: (gameId: number) => void,
) {
  // Nothing to do outside a game, unless a finished one still has to be written out
  if (
    recordBusy ||
    (status !== "ingame" && !isRecording() && pendingFinalRecordings.size === 0) ||
    currentTransfer() === "Restore" ||
    currentTransfer() === "Folder move"
  )
    return;
  recordBusy = true;
  try {
    for (const pending of pendingFinalRecordings.values()) {
      if (currentTransfer() === "Restore" || currentTransfer() === "Folder move") return;
      if (Date.now() - pending.lastSaveAttempt >= CHECKPOINT_MS)
        await queueRecordingWrite(pending, true, onFinal);
    }
    if (status !== "ingame" && !recording) return;
    const snap = await fetchLiveFull();
    if (stopped() || currentTransfer() === "Restore" || currentTransfer() === "Folder move") return;
    const gameId = snap.game?.gameId ?? null;
    const sample = snap.state === "in-game" && gameId != null ? statSample(snap) : null;

    if (!sample || gameId == null) {
      // The game still answers but the client does not say which one: not an end, or the next
      // recording of the same game would overwrite what is saved so far
      if (snap.state === "in-game" && gameId == null) return;
      if (
        recording &&
        snap.gameflowGameId === recording.gameId &&
        (snap.gameflowPhase === "InProgress" || snap.gameflowPhase === "Reconnect")
      )
        return;
      if (recording && ++recording.misses >= MISSES_BEFORE_END) {
        await finishRecording(onFinal);
      }
      return;
    }

    if (recording && recording.gameId !== gameId) {
      await finishRecording(onFinal);
      if (stopped() || currentTransfer() === "Restore" || currentTransfer() === "Folder move")
        return;
    }
    if (!recording) {
      // A reconnect can resume a game whose final write failed.
      const pending = pendingFinalRecordings.get(gameId);
      if (pending) {
        pendingFinalRecordings.delete(gameId);
        recording = pending;
      }
    }
    if (!recording) {
      const row = snap.players.find((p) => p.isMe);
      const puuid = row?.puuid ?? (await getCurrentSummoner().catch(() => null))?.puuid;
      if (
        !puuid ||
        stopped() ||
        currentTransfer() === "Restore" ||
        currentTransfer() === "Folder move"
      )
        return;
      const started: Recording = {
        gameId,
        puuid,
        championId: row?.championId ?? null,
        championName: row?.championName ?? "",
        queueId: snap.game?.queueId ?? null,
        peaks: {},
        finals: {},
        lastSaveAttempt: 0,
        dirty: false,
        misses: 0,
        snapshot: null,
        series: [],
        firstSampleSec: null,
        playerIds: [],
        itemLog: [],
        skillLog: [],
        statSeries: [],
        spellLog: [],
        prevSpells: new Map(),
        champSelect:
          lastChampSelect && Date.now() - lastChampSelect.at < CHAMP_SELECT_MAX_AGE_MS
            ? lastChampSelect.value
            : null,
        prevItems: new Map(),
        prevSkills: {},
      };
      restoreRecording(started);
      recording = started;
      // Belongs to this game only: the next one must not inherit it
      lastChampSelect = null;
    }
    recording.misses = 0;
    recording.snapshot = snap;
    if (!recording.queueId && snap.game?.queueId) recording.queueId = snap.game.queueId;
    recording.championId ??= sessionChampionId(snap.session, recording.puuid);
    const t = snap.game?.timeSec ?? 0;
    collectExtras(recording, snap, t, sample);
    const lastPoint = recording.series[recording.series.length - 1];
    const hasTotals =
      ["ORDER", "CHAOS"].every((team) => snap.players.some((p) => p.team === team)) &&
      snap.players.every(
        (p) =>
          ["ORDER", "CHAOS"].includes(p.team) &&
          !p.missing?.some((key) => ["kills", "creepScore", "itemValue"].includes(key)),
      );
    if (hasTotals && (!lastPoint || t < lastPoint.t || t - lastPoint.t >= SERIES_STEP_SEC)) {
      const team = (name: string) => {
        const ps = snap.players.filter((p) => p.team === name);
        return {
          kills: ps.reduce((s, p) => s + p.kills, 0),
          cs: ps.reduce((s, p) => s + p.creepScore, 0),
          itemValue: ps.reduce((s, p) => s + p.itemValue, 0),
        };
      };
      recording.series.push({
        t,
        ORDER: team("ORDER"),
        CHAOS: team("CHAOS"),
        gold: snap.me?.currentGold ?? 0,
        players: recording.playerIds.map((id) => {
          const p = snap.players.find((x) => livePlayerKey(x) === id);
          return p
            ? [
                p.kills,
                p.deaths,
                p.assists,
                p.creepScore,
                p.itemValue,
                p.level,
                p.wardScore,
                Number(p.isDead),
                p.respawnTimer,
              ]
            : [0, 0, 0, 0, 0, 0, 0, 0, 0];
        }),
      });
      recording.dirty = true;
    }
    for (const [key, value] of Object.entries(sample)) {
      recording.finals[key] = value;
      if (!(key in recording.peaks) || value > recording.peaks[key]) {
        recording.peaks[key] = value;
        recording.dirty = true;
      }
    }
    if (recording.dirty && Date.now() - recording.lastSaveAttempt >= CHECKPOINT_MS) {
      await queueRecordingWrite(recording, false);
    }
  } catch (err) {
    console.log("Live stat recording failed:", err);
  } finally {
    recordBusy = false;
  }
}

const QUEUE_LABEL_BY_ID: Record<number, string> = {
  400: "Normal Draft",
  420: "Ranked Solo",
  430: "Normal Blind",
  440: "Ranked Flex",
  450: "ARAM",
  480: "Swiftplay",
  700: "Clash",
  720: "ARAM Clash",
  1700: "Arena",
  1740: "Arena",
  1750: "Arena",
  2400: "ARAM Mayhem",
  2450: "ARAM Mayhem",
  [QUEUE_ID_MAYHEM_CUSTOM]: "ARAM Mayhem - Custom game",
};

// The champions Mayhem offers this player, in the client's order. The endpoint is undocumented and
// missing in some client versions, so any failure only means there is no list to show.
async function offeredChampions(): Promise<number[]> {
  try {
    const offered = list(
      await lcuRequest("/lol-lobby-team-builder/champ-select/v1/subset-champion-list"),
    );
    return offered.map((item) => num(rec(item).championId ?? item)).filter((id) => id > 0);
  } catch {
    return [];
  }
}

export async function fetchLiveSessionData(): Promise<LiveSessionData | null> {
  if (!isClientConnected()) {
    return null;
  }

  let phase = "None";
  try {
    const raw = (await lcuRequest("/lol-gameflow/v1/gameflow-phase")) as unknown;
    phase = typeof raw === "string" ? raw : "None";
  } catch {
    phase = "None";
  }

  let queueId: number | null = null;
  try {
    const session = (await lcuRequest("/lol-gameflow/v1/session")) as {
      gameData?: { queue?: { id?: unknown } };
    };
    const qid = session?.gameData?.queue?.id;
    if (typeof qid === "number") queueId = qid;
  } catch {
    queueId = null;
  }

  let lobbySize: number | null = null;
  let lobbyMaxSize: number | null = null;
  let gameMode: string | null = null;
  let mapId: number | null = null;
  let isCustom = false;
  let canStart: boolean | null = null;
  let members: LiveSessionData["members"] = [];
  let search: LiveSessionData["search"] = null;
  let readyCheck: LiveSessionData["readyCheck"] = null;
  if (phase === "Lobby" || phase === "Matchmaking" || phase === "ReadyCheck") {
    try {
      const lobby = rec(await lcuRequest("/lol-lobby/v2/lobby"));
      const config = rec(lobby.gameConfig);
      const localPuuid = str(rec(lobby.localMember).puuid);
      members = list(lobby.members).map((m) => ({
        name: str(m.summonerName) || str(m.gameName) || "Player",
        puuid: str(m.puuid),
        isLeader: Boolean(m.isLeader),
        ready: Boolean(m.ready),
        isMe: !!localPuuid && str(m.puuid) === localPuuid,
      }));
      lobbySize = members.length;
      lobbyMaxSize = typeof config.maxLobbySize === "number" ? config.maxLobbySize : null;
      gameMode = config.gameMode ? str(config.gameMode) : null;
      mapId = typeof config.mapId === "number" ? config.mapId : null;
      isCustom = Boolean(config.isCustom);
      canStart =
        typeof rec(lobby.localMember).allowedStartActivity === "boolean"
          ? Boolean(rec(lobby.localMember).allowedStartActivity)
          : null;
      if (queueId == null && typeof config.queueId === "number") queueId = config.queueId;
    } catch {
      // Lobby endpoint may fail in transitional phases.
    }

    if (phase === "Matchmaking" || phase === "ReadyCheck") {
      try {
        const s = rec(await lcuRequest("/lol-matchmaking/v1/search"));
        const low = rec(s.lowPriorityData);
        const rc = rec(s.readyCheck);
        search = {
          state: str(s.searchState),
          estimatedSec: typeof s.estimatedQueueTime === "number" ? s.estimatedQueueTime : null,
          elapsedSec: typeof s.timeInQueue === "number" ? s.timeInQueue : null,
          penaltySec: num(low.penaltyTimeRemaining) > 0 ? num(low.penaltyTimeRemaining) : null,
          dodgeWarning: rc.dodgeWarning && rc.dodgeWarning !== "None" ? str(rc.dodgeWarning) : null,
        };
        if (phase === "ReadyCheck") {
          readyCheck = {
            response: str(rc.playerResponse),
            timerSec: typeof rc.timer === "number" ? rc.timer : null,
            state: str(rc.state),
          };
        }
      } catch {
        // Search resource only exists while the player is queued.
      }
    }
  }

  let champSelect: LiveSessionData["champSelect"] = null;
  if (phase === "ChampSelect") {
    try {
      const session = (await lcuRequest("/lol-champ-select/v1/session")) as {
        localPlayerCellId?: unknown;
        myTeam?: Array<{
          summonerId?: unknown;
          cellId?: unknown;
          championId?: unknown;
        }>;
        benchChampions?: Array<{ championId?: unknown }>;
        actions?: Array<
          Array<{
            actorCellId?: unknown;
            type?: unknown;
            completed?: unknown;
            isInProgress?: unknown;
          }>
        >;
        gameData?: { queue?: { id?: unknown } };
      };
      if (session) {
        const localCellId = Number(session.localPlayerCellId ?? -1);
        const myTeam = Array.isArray(session.myTeam)
          ? session.myTeam.map((member) => ({
              summonerName:
                str(rec(member).gameName) ||
                str(rec(member).summonerName) ||
                String(member.summonerId ?? member.cellId ?? ""),
              championId: Number(member.championId ?? 0),
              isMe: Number(member.cellId) === localCellId,
            }))
          : [];
        const bench = Array.isArray(session.benchChampions)
          ? session.benchChampions.map((entry) => ({ championId: Number(entry.championId ?? 0) }))
          : [];
        const me = session.myTeam?.find((member) => Number(member.cellId) === localCellId);
        const myChampionId = me ? Number(me.championId ?? 0) : null;

        let isMyTurn = false;
        for (const group of session.actions ?? []) {
          for (const action of group ?? []) {
            if (
              Number(action.actorCellId) === localCellId &&
              action.type === "pick" &&
              !action.completed
            ) {
              isMyTurn = action.isInProgress === true;
            }
          }
        }

        if (typeof session.gameData?.queue?.id === "number") {
          queueId = session.gameData.queue.id;
        }
        const timer = rec((session as { timer?: unknown }).timer);
        const bans = rec((session as { bans?: unknown }).bans);
        const toIds = (v: unknown) =>
          list(v)
            .map(num)
            .filter((id) => id > 0);
        const rerolls = (session as { rerollsRemaining?: unknown }).rerollsRemaining;
        const offered =
          queueId != null && MAYHEM_QUEUE_IDS.includes(queueId) ? await offeredChampions() : [];
        champSelect = {
          myChampionId,
          myTeam,
          bench,
          ...(offered.length > 0 && { offered }),
          isMyTurn,
          timeLeftMs: num(timer.adjustedTimeLeftInPhase) || null,
          timerPhase: timer.phase ? str(timer.phase) : null,
          bans: { mine: toIds(bans.myTeamBans), theirs: toIds(bans.theirTeamBans) },
          rerollsRemaining: typeof rerolls === "number" ? rerolls : null,
        };
        lastChampSelect = { at: Date.now(), value: champSelect };
      }
    } catch {
      // Champ-select endpoint may be unavailable during a transition.
    }
  }

  return {
    phase,
    queueId,
    queueLabel:
      queueId != null
        ? (QUEUE_LABEL_BY_ID[queueId] ?? QUEUE_LABELS[queueId] ?? `Queue ${queueId}`)
        : null,
    lobbySize,
    lobbyMaxSize,
    gameMode,
    mapId,
    isCustom,
    members,
    canStart,
    search,
    readyCheck,
    champSelect,
    profile: await fetchClientProfile(),
  };
}

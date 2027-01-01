import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Renderer and Electron bundles resolve extensionless imports. Node's TS loader needs the suffix.
function resolveTypeScript(specifier, context, next) {
  const relativeTypeScript =
    specifier.startsWith(".") && !specifier.endsWith(".ts") && context.parentURL?.endsWith(".ts");
  return next(relativeTypeScript ? `${specifier}.ts` : specifier, context);
}

const loader = registerHooks({ resolve: resolveTypeScript });
const { livePlayerKey } = await import("../src/shared/live-identity.ts");
const { normalizeLiveSnapshot, sessionChampionId } = await import("../src/shared/live-snapshot.ts");
const {
  advanceLiveSession,
  initialLiveSession,
  findScoutingHistory,
  leadReadings,
  playerTotal,
  withRecorded,
} = await import("../src/renderer/lib/liveSession.ts");
const {
  findPlayer,
  summarizeTeams,
  statGroups,
  isZeroRow,
  newBests,
  skillPriority,
  teamOfBuilding,
  turretLabel,
  inhibLabel,
} = await import("../src/renderer/lib/live.ts");
const { PEAK_ROWS, formatPeak, penetrationPercent, showEmptyRecord } =
  await import("../src/renderer/lib/liveStats.ts");
const { makeDemoHistory, makeDemoSnapshot } = await import("../src/renderer/lib/liveDemo.ts");
loader.deregister();

test("only dormant peaks stay off the empty record list", () => {
  assert.deepEqual(
    PEAK_ROWS.filter(({ key }) => !showEmptyRecord(key))
      .map(({ key }) => key)
      .sort(),
    ["magicLethality", "physicalVamp", "spellVamp"],
  );
  for (const { key } of PEAK_ROWS) {
    assert.equal(showEmptyRecord(`raw_${key}`), showEmptyRecord(key), key);
  }
});

test("building names of both client formats give side and lane", () => {
  for (const [name, team, label] of [
    ["Turret_T1_C_05_A", "ORDER", "Mid Outer Turret"],
    ["Turret_TOrder_L1_P3_2250400266_0", "ORDER", "Mid Outer Turret"],
    ["Turret_TChaos_L2_P4", "CHAOS", "Nexus Turret"],
    ["Turret_T2_L_03_A", "CHAOS", "Top Outer Turret"],
    ["Turret_T1_C_01_A", "ORDER", "Nexus Turret"],
    ["Obelisk", null, "Turret"],
  ]) {
    assert.equal(teamOfBuilding(name), team, name);
    assert.equal(turretLabel(name), label, name);
  }
  assert.equal(inhibLabel("Inhib_TChaos_L1_P1"), "Mid Inhibitor");
});

test("zero stats fold away and a new best needs an earlier game to beat", () => {
  for (const [value, peak, zero] of [
    ["0", undefined, true],
    ["0%", undefined, true],
    ["0%", "12%", false],
    ["0.8", undefined, false],
  ])
    assert.equal(isZeroRow({ label: "", value, peak }), zero, value);
  const earlier = [
    { stat: "abilityPower", peak: 500 },
    { stat: "armor", peak: 100 },
    { stat: "gold", peak: 1 },
  ];
  const bests = newBests(
    { abilityPower: 450, armor: 100, gold: 9 },
    { abilityPower: 600 },
    earlier,
  );
  assert.deepEqual([...bests], ["abilityPower"]);
  assert.equal(newBests({ abilityPower: 450 }, {}, []).size, 0, "a first game beats nothing");
});

test("live and recorded percentages use the stat's unit across the 100% mark", () => {
  for (const [key, raw, recorded, live = recorded] of [
    ["omnivamp", 0.8, "80%"],
    ["omnivamp", 1, "100%"],
    ["omnivamp", 1.219, "122%", "121.9%"],
    ["lifeSteal", 1.1, "110%"],
    ["physicalVamp", 1.2, "120%"],
    ["spellVamp", 1.2, "120%"],
    ["healShieldPower", 1.25, "125%"],
    ["critChance", 0.25, "25%"],
    ["critDamage", 200, "200%"],
    ["tenacity", 5, "5%"],
    ["armorPenetrationPercent", 0.992, "1%", "0.8%"],
  ]) {
    const row = PEAK_ROWS.find((r) => r.key === key);
    const value = row.penetration ? penetrationPercent(raw) : raw;
    assert.equal(formatPeak(value, row.fmt), recorded, key);
    const rows = statGroups({ [key]: raw }).flatMap((group) => group.rows);
    assert.equal(rows.find((r) => r.icon === key)?.value, live, key);
  }
});

test("recorded points fill in only what came before the screen's own", () => {
  const at = (...times) => times.map((t) => ({ t }));
  assert.deepEqual(withRecorded(at(10, 15), at(0, 5, 10, 20)), at(0, 5, 10, 15));
  assert.deepEqual(withRecorded([], at(0, 5)), at(0, 5));
});

test("item value uses the full shop price, not the last combine cost", () => {
  const item = (itemID, price) => ({
    itemID,
    price,
    count: 1,
    slot: 0,
    consumable: false,
    canUse: false,
  });
  const session = { phase: null, queueId: null, gameId: null, roster: [] };
  const value = (items) =>
    normalizeLiveSnapshot(
      { gameData: { gameTime: 1 }, activePlayer: {}, allPlayers: [{ items }] },
      session,
      0,
      (id) => ({ 3031: 3450 })[id],
    ).players[0];
  assert.equal(value([item(3031, 725), item(220013, 0)]).itemValue, 3450);
  assert.ok(value([item(9999, 500)]).missing.includes("itemValue"));
});

test("players whose name the game hides stay apart", () => {
  const { players } = snapshot({
    ...rawGame(1),
    allPlayers: ["Ahri", "Jinx"].map((championName) => ({ riotId: "#", championName })),
  });
  assert.deepEqual(players.map(livePlayerKey), ["|Ahri", "|Jinx"]);
});

test("unresolved ability name templates are blanked, keeping the ability", () => {
  const abilities = {
    Passive: { displayName: "{{ Spell_ApheliosP_Name }}" },
    Q: { displayName: "{{ Spell_ApheliosQ_Name_@f7@ }}", abilityLevel: 1 },
    W: { displayName: "Phase", abilityLevel: 1 },
  };
  const { me } = snapshot({ ...rawGame(1), activePlayer: { abilities } });
  assert.deepEqual(
    me.abilities.map((a) => [a.key, a.name]),
    [
      ["Passive", ""],
      ["Q", ""],
      ["W", "Phase"],
    ],
  );
});

test("Game Flow leaves holes in the timeline and preserves which team is ahead", () => {
  const sample = (t, allyKills, enemyKills) => ({
    t,
    ORDER: { kills: allyKills },
    CHAOS: { kills: enemyKills },
  });
  const history = [sample(5, 0, 3), sample(10, 4, 3), sample(15, null, 3), sample(30, 8, 3)];
  assert.deepEqual(
    leadReadings(history, "ORDER", "kills").map(({ t, value }) => [t, value]),
    [
      [5, -3],
      [10, 1],
      [15, null],
      [22.5, null],
      [30, 5],
    ],
  );
  assert.equal(leadReadings(history, "CHAOS", "kills")[0].value, 3);
});

test("Game Flow demo fills its time range and ends at the sample scoreboard", () => {
  const demo = makeDemoSnapshot();
  const history = makeDemoHistory(demo);
  assert.equal(history.at(-1).t - history[0].t, 180);
  const teams = summarizeTeams(demo);
  for (const metric of ["kills", "cs", "itemValue"]) {
    const points = leadReadings(history, "ORDER", metric);
    assert.ok(
      points.every(
        (point, index) => point.value !== null && (!index || point.t - points[index - 1].t === 5),
      ),
    );
    assert.equal(points.at(-1).value, teams[0][metric] - teams[1][metric]);
  }
});

const roster = [
  {
    riotId: "Same Name#ONE",
    summonerName: "Same Name",
    team: "ORDER",
    championName: "Ahri",
    scores: { creepScore: 17, kills: 0 },
    items: [],
  },
  { riotId: "Same Name#TWO", summonerName: "Same Name", team: "CHAOS", scores: { kills: 8 } },
];
const rawGame = (time) => ({
  gameData: { gameTime: time, mapNumber: 12, gameMode: "KIWI" },
  activePlayer: { riotId: "Same Name#ONE", currentGold: 0 },
  allPlayers: roster,
  events: {
    Events: [
      { EventID: 1, EventTime: 9, EventName: "ChampionKill", KillerName: "Same Name#TWO" },
      { EventID: 2, EventTime: 10, EventName: "FutureEvent", FutureField: { seen: true } },
    ],
  },
  futureSection: { untouched: true },
});

function snapshot(raw, gameId = 10, phase = "InProgress") {
  return normalizeLiveSnapshot(
    raw,
    {
      gameId,
      phase,
      queueId: 2400,
      roster: [
        { riotIdGameName: "Same Name", riotIdTagLine: "ONE", puuid: "id-one", championId: 103 },
        { riotIdGameName: "Same Name", riotIdTagLine: "TWO", puuid: "id-two", championId: 22 },
      ],
    },
    1_000,
  );
}

test("live samples preserve scoreboard values, event data and player identity", () => {
  const raw = rawGame(25);
  const live = snapshot(raw);
  assert.equal(live.players[0].creepScore, 17);
  assert.equal(live.players[0].isMe, true);
  assert.equal(live.players[0].puuid, "id-one");
  assert.equal(live.players[1].isMe, false);
  assert.equal(live.me.currentGold, 0);
  assert.equal(live.me.missing.includes("currentGold"), false);
  assert.equal(playerTotal([live.players[0]], "kills"), 0);
  assert.equal(playerTotal([live.players[1]], "creepScore"), null);
  assert.equal(findPlayer(live.players, "Same Name"), undefined);
  assert.equal(findPlayer(live.players, "Same Name#TWO"), live.players[1]);
  assert.equal(
    snapshot({ ...raw, activePlayer: { summonerName: "Same Name" } }).players.some(
      (row) => row.isMe,
    ),
    false,
  );
  const [blue, red] = summarizeTeams(live);
  assert.equal(blue.kills, 0);
  assert.equal(red.kills, 8);
  assert.equal(live.events.filter((event) => event.name === "ChampionKill").length, 1);
  assert.equal(live.events[1].name, "FutureEvent");
  assert.deepEqual(live.events[1].extra, { FutureField: { seen: true } });
  assert.deepEqual(live.raw.futureSection, { untouched: true });

  const defense = statGroups({ armor: 0 }).find((group) => group.title === "Defense");
  assert.equal(defense.rows.find((row) => row.label === "Armor").value, "0");
  assert.equal(defense.rows.find((row) => row.label === "Effective HP (physical)").value, "—");

  // Riot sends the stolen flag in two forms. A PUUID outranks a matching Riot ID.
  const objectiveSample = snapshot({
    ...rawGame(25),
    activePlayer: { riotId: "Same Name#ONE", puuid: "id-one" },
    allPlayers: [roster[0], { ...roster[0], puuid: "id-one" }],
    events: {
      Events: [true, false, "true", "false"].map((Stolen, EventID) => ({
        EventID,
        EventName: "DragonKill",
        EventTime: 20 + EventID,
        Stolen,
      })),
    },
  });
  assert.deepEqual(
    objectiveSample.events.map((event) => event.stolen),
    [true, false, true, false],
  );
  assert.deepEqual(
    objectiveSample.players.map((player) => player.isMe),
    [false, true],
  );

  // Local history can use a stable ID or an unambiguous full Riot ID.
  const own = live.players[0];
  assert.equal(findScoutingHistory([{ name: "Same Name#TWO", puuid: null }], own), undefined);
  assert.equal(
    findScoutingHistory([{ name: "Same Name#ONE", puuid: "someone-else" }], own),
    undefined,
  );
  assert.equal(findScoutingHistory([{ name: "Same Name", puuid: null }], own), undefined);
  assert.equal(
    findScoutingHistory([{ name: "Different Name#ONE", puuid: own.puuid }], own)?.puuid,
    own.puuid,
  );
  assert.equal(
    findScoutingHistory([{ name: "Same Name#ONE" }, { name: "Same Name#ONE" }], {
      ...own,
      puuid: null,
    }),
    undefined,
  );
  const multi = snapshot({
    ...rawGame(12),
    allPlayers: roster.map((p, index) => ({ ...p, team: index + 3 })),
  });
  assert.deepEqual(
    summarizeTeams(multi).map((team) => team.team),
    ["3", "4"],
  );
});

test("a live session handles partial samples, reconnect, pause, match end and rollover", () => {
  const waiting = advanceLiveSession(initialLiveSession, snapshot({}), false);
  assert.equal(waiting.status, "waiting");
  const partial = advanceLiveSession(waiting, snapshot({ gameData: { gameTime: 0 } }), false);
  assert.equal(partial.snapshot.game.timeSec, 0);
  const live = advanceLiveSession(partial, snapshot(rawGame(50)), false);
  const disconnected = advanceLiveSession(live, snapshot({}, null, null), false);
  assert.equal(disconnected.status, "reconnecting");
  assert.equal(disconnected.snapshot, live.snapshot);
  const paused = advanceLiveSession(disconnected, snapshot(rawGame(60)), true);
  assert.equal(paused.status, "paused");
  assert.equal(paused.snapshot, live.snapshot);
  assert.equal(advanceLiveSession(paused, snapshot({}, 99, "EndOfGame"), true), paused);
  const ended = advanceLiveSession(paused, snapshot({}, 10, "EndOfGame"), true);
  assert.equal(ended.status, "ended");
  assert.equal(ended.snapshot, live.snapshot);
  const last = { ...snapshot(rawGame(55), 10, "EndOfGame"), fetchedAt: 2000 };
  assert.equal(advanceLiveSession(live, last, false).snapshot, last);
  assert.equal(advanceLiveSession(live, last, true).snapshot, live.snapshot);
  assert.equal(advanceLiveSession(initialLiveSession, last, false).snapshot, last);
  const stale = { ...snapshot(rawGame(45), 10, "EndOfGame"), fetchedAt: 900 };
  assert.equal(advanceLiveSession(live, stale, false), live);
  const earlyNext = { ...snapshot(rawGame(2), 99), fetchedAt: 900 };
  assert.equal(advanceLiveSession(live, earlyNext, false), live);

  const next = advanceLiveSession(ended, snapshot(rawGame(2), 11), true);
  assert.equal(next.status, "live");
  assert.equal(next.gameId, 11);
  assert.equal(next.generation, ended.generation + 1);

  const noId = advanceLiveSession(initialLiveSession, snapshot(rawGame(400), null), false);
  const rollback = advanceLiveSession(noId, snapshot(rawGame(10), null), false);
  assert.equal(rollback.status, "waiting");
  assert.equal(rollback.snapshot, null);
  const recovered = advanceLiveSession(rollback, snapshot(rawGame(12), null), false);
  assert.equal(recovered.status, "live");
});

test("the main-process recorder saves from the game endpoint without a renderer", async () => {
  const saves = [];
  let response = rawGame(25);
  let discoveryCalls = 0;
  let discoveryAvailable = true;
  let activeCredentials = { puuid: "local-fixture" };
  const fixtures = new Map([
    ["https", `export default globalThis.__liveRecorderFixture.https`],
    [
      "../db",
      `export const getGameStatPeaks = () => [{ stat: "abilityPower", peak: 9999, final: 1 }];
      export const getLiveGameData = () => ({
        series: [{ t: 1, ORDER: {}, CHAOS: {}, gold: 0, players: [] }],
        itemLog: [{ t: 1, p: "gone", id: 1001, d: 1 }],
      });
      export const saveLiveRecording = (rec, _duration, body, final) => {
        globalThis.__liveRecorderFixture.save(rec.gameId, rec.puuid, body, final);
        globalThis.__liveRecorderFixture.peaks = { ...rec.peaks };
      };
      export const upsertSummoner = ({ puuid }) => puuid;
      export const setRiotSyncState = () => {};`,
    ],
    [
      "league-connect",
      `export const authenticate = () => globalThis.__liveRecorderFixture.discover();
      export class ClientElevatedPermsError extends Error {}
      export class ClientNotFoundError extends Error {}`,
    ],
    [
      "./lockfile",
      "export const lockfileCredentials = () => globalThis.__liveRecorderFixture.lockfile;",
    ],
    ["../last-success", "export const markSuccess = () => {}"],
    [
      "../dragon",
      `export const loadItemData = async () => ({});
      export const refreshStaticSet = async (id) => globalThis.__liveRecorderFixture.refreshed.push(id);`,
    ],
    ["../logger", "export const logNetwork = () => {}"],
    ["./profile", `export const fetchClientProfile = async () => null;`],
    [
      "./encode-live-recording",
      `export const encodeLiveRecording = async (data) => structuredClone(data);`,
    ],
    [
      "./lcu-http",
      `export const requestLcu = async (url, method, credentials) => {
      const answer = await globalThis.__liveRecorderFixture.request({ url, method }, credentials);
      return { status: answer.status ?? (answer.ok ? 200 : 500), body: answer.ok ? JSON.stringify(await answer.json()) : "" };
    };`,
    ],
  ]);
  globalThis.__liveRecorderFixture = {
    https: {
      get(_options, receive) {
        const request = new EventEmitter();
        queueMicrotask(() => {
          if (!response) {
            const { errorCode: code } = globalThis.__liveRecorderFixture;
            request.emit("error", Object.assign(new Error("no game endpoint"), { code }));
            return;
          }
          const stream = Object.assign(new EventEmitter(), { statusCode: 200, setEncoding() {} });
          receive(stream);
          if (response === "cut") {
            stream.emit("data", "{");
            stream.emit("error", Object.assign(new Error("aborted"), { code: "ECONNRESET" }));
            return;
          }
          stream.emit("data", JSON.stringify(response));
          stream.emit("end");
        });
        return request;
      },
    },
    refreshed: [],
    save: (...args) => {
      saves.push(args);
    },
    discover: async () => {
      discoveryCalls++;
      if (!discoveryAvailable) throw new Error("Client process not found while in game");
      return activeCredentials;
    },
    request: async ({ url }, credentials) => {
      if (credentials !== activeCredentials) return { ok: false, status: 401 };
      const payloads = {
        "/lol-gameflow/v1/session": {
          phase: "InProgress",
          gameData: { gameId: 10, queue: { id: 2400 } },
        },
        "/lol-summoner/v1/current-summoner": { puuid: credentials.puuid },
        "/lol-login/v1/session": { platformId: "EUW1" },
        "/lol-gameflow/v1/gameflow-phase": "InProgress",
      };
      assert.ok(url in payloads, `Unexpected LCU request: ${url}`);
      return { ok: true, status: 200, json: async () => payloads[url] };
    },
  };
  const recorderLoader = registerHooks({
    resolve(specifier, context, next) {
      const isRecorderModule = /\/main\/lcu\/(live|connection)\.ts$/.test(context.parentURL ?? "");
      const fixture = isRecorderModule && fixtures.get(specifier);
      if (fixture) return next(`data:text/javascript,${encodeURIComponent(fixture)}`, context);
      return resolveTypeScript(specifier, context, next);
    },
  });
  try {
    const {
      applyGameflowPhase,
      connect,
      forgetCredentials,
      getCurrentSummoner,
      leagueBusy,
      lcuRequest,
      refreshGameflowPhase,
      setStatus,
    } = await import("../src/main/lcu/connection.ts");
    assert.equal((await getCurrentSummoner()).puuid, "local-fixture");

    // No client process: a lockfile counts only once the client behind it has answered
    const fixture = globalThis.__liveRecorderFixture;
    const originalRequest = fixture.request;
    let finishPhase;
    fixture.request = () => new Promise((resolve) => (finishPhase = resolve));
    setStatus("connected");
    const oldPhase = refreshGameflowPhase();
    await Promise.resolve();
    applyGameflowPhase(undefined, "InProgress");
    finishPhase({ ok: true, status: 200, json: async () => "None" });
    assert.equal(await oldPhase, "InProgress");
    assert.equal(leagueBusy(), true, "an older HTTP answer cannot reopen background sync");
    fixture.request = async () => ({ ok: true, status: 200, json: async () => "None" });
    assert.equal(await refreshGameflowPhase(), "None");
    assert.equal(leagueBusy(), false, "an up-to-date HTTP answer recovers a missed socket event");
    fixture.request = originalRequest;
    const { discover } = fixture;
    const { ClientNotFoundError } = await import(
      `data:text/javascript,${encodeURIComponent(fixtures.get("league-connect"))}`
    );
    fixture.discover = async () => {
      throw new ClientNotFoundError();
    };
    fixture.lockfile = { puuid: "crashed-client" };
    forgetCredentials();
    await assert.rejects(connect(), ClientNotFoundError);
    await assert.rejects(lcuRequest("/lol-login/v1/session"), ClientNotFoundError);
    fixture.lockfile = activeCredentials;
    assert.equal(await connect(), activeCredentials);
    fixture.discover = discover;

    discoveryAvailable = false;
    setStatus("ingame");

    const { recordTick, persistRecording, getLiveHistory, isRecording, flushFinishedRecordings } =
      await import("../src/main/lcu/live.ts");
    await recordTick();
    assert.equal(saves[0][0], 10);
    assert.equal(saves[0][1], "local-fixture");
    assert.equal(discoveryCalls, 1, "the recorder uses working credentials without rediscovery");
    assert.equal(saves[0][2].snapshot.players[0].creepScore, 17);
    // A recording started mid-game carries on from the saved one instead of replacing it
    assert.equal(saves[0][2].series[0].t, 1);
    assert.equal(saves[0][2].itemLog[0].p, "gone");
    // The live view gets only your own purchases, not the whole lobby's
    assert.ok(getLiveHistory().log.items.every((e) => e.p !== "gone"));
    assert.equal(getLiveHistory().series[0].t, 1);
    assert.deepEqual(getLiveHistory(10).series, []);
    assert.deepEqual(getLiveHistory(10).log, getLiveHistory().log);
    assert.equal(getLiveHistory(10).log.from, 1);
    assert.deepEqual(getLiveHistory(9).series, getLiveHistory().series);
    assert.equal(globalThis.__liveRecorderFixture.peaks.abilityPower, 9999);
    // An item the list does not know asks for a fresh list, once however often it is seen
    response = rawGame(25);
    response.allPlayers[0].items = [{ itemID: 424242, count: 1, price: 10, slot: 0 }];
    await recordTick();
    await recordTick();
    assert.deepEqual(globalThis.__liveRecorderFixture.refreshed, ["items"]);
    assert.ok(
      getLiveHistory().log.items.some((e) => e.id === 424242),
      "your purchase is listed",
    );
    response = null;
    for (let attempt = 0; attempt < 4; attempt++) await recordTick();
    assert.equal(saves.length, 1, "LCU still identifies this match during the timeout");
    await persistRecording();
    assert.equal(saves[1][2].snapshot.players[0].creepScore, 17);

    // Client unreachable mid-game: the game still answers, so the recording must stay open
    response = rawGame(30);
    activeCredentials = { puuid: "gone" };
    for (let attempt = 0; attempt < 4; attempt++) await recordTick();
    await persistRecording();
    assert.equal(saves.length, 3, "the recording survives a lost client");

    discoveryAvailable = true;
    activeCredentials = { puuid: "reconnected-fixture" };
    assert.equal((await getCurrentSummoner()).puuid, "reconnected-fixture");
    assert.equal(discoveryCalls, 2, "stale credentials trigger one rediscovery");

    const { fetchLiveFull } = await import("../src/main/lcu/live.ts");
    response = null;
    for (const [code, failed] of [
      ["ECONNREFUSED", false],
      ["ECONNRESET", true],
    ]) {
      globalThis.__liveRecorderFixture.errorCode = code;
      assert.equal((await fetchLiveFull()).readFailed, failed, code);
    }
    // The game closed halfway through its answer: a failed read, not one that never ends
    response = "cut";
    const late = new Promise((resolve) => setTimeout(resolve, 5_000).unref());
    assert.equal((await Promise.race([fetchLiveFull(), late]))?.readFailed, true);

    // The view keeps its last sample through a broken read and resumes on the next good one.
    response = rawGame(50);
    const live = advanceLiveSession(initialLiveSession, await fetchLiveFull(), false);
    response = "cut";
    const interrupted = advanceLiveSession(live, await fetchLiveFull(), false);
    assert.equal(interrupted.status, "reconnecting");
    assert.equal(interrupted.snapshot, live.snapshot);
    response = rawGame(55);
    const resumed = advanceLiveSession(interrupted, await fetchLiveFull(), false);
    assert.equal(resumed.status, "live");
    assert.equal(resumed.snapshot.game.timeSec, 55);
    assert.equal(resumed.generation, live.generation);

    // League can briefly say Reconnect after the game process exits, then lose the session.
    response = null;
    fixture.errorCode = "ECONNREFUSED";
    fixture.request = async (args, credentials) =>
      args.url === "/lol-gameflow/v1/session"
        ? { ok: true, json: async () => ({ phase: "Reconnect", gameData: { gameId: 10 } }) }
        : originalRequest(args, credentials);
    const finishing = advanceLiveSession(resumed, await fetchLiveFull(), false);
    assert.equal(finishing.status, "reconnecting");
    fixture.request = async ({ url }) =>
      url === "/lol-gameflow/v1/session"
        ? { ok: false, status: 404 }
        : { ok: true, json: async () => "None" };
    const noSession = await fetchLiveFull();
    assert.equal(noSession.gameflowPhase, "None");
    const finished = advanceLiveSession(finishing, noSession, false);
    assert.equal(finished.status, "ended");
    assert.equal(finished.snapshot, resumed.snapshot);
    assert.equal(advanceLiveSession(finished, noSession, false).status, "ended");
    assert.equal(advanceLiveSession(initialLiveSession, noSession, false).status, "waiting");

    const originalSave = fixture.save;
    fixture.save = () => {
      throw new Error("fixture write failed");
    };
    const savedBeforeFailure = saves.length;
    const finalized = [];
    const tick = () =>
      recordTick(
        () => false,
        (gameId) => finalized.push(gameId),
      );
    for (let attempt = 0; attempt < 3; attempt++) await tick();
    assert.equal(saves.length, savedBeforeFailure);
    assert.deepEqual(finalized, []);
    assert.equal(isRecording(), false);
    assert.equal(await flushFinishedRecordings(), false);
    fixture.save = originalSave;
    const realNow = Date.now;
    const retryAt = realNow() + 31_000;
    Date.now = () => retryAt;
    try {
      await tick();
    } finally {
      Date.now = realNow;
    }
    assert.equal(await flushFinishedRecordings(), true);
    assert.deepEqual(finalized, [10]);
    assert.equal(saves.length, savedBeforeFailure + 1);
    assert.equal(saves.at(-1)[3], true, "the final recording survives a failed write");
  } finally {
    recorderLoader.deregister();
    delete globalThis.__liveRecorderFixture;
  }
});

test("skill max order merges full orders by priority", () => {
  const rows = skillPriority([
    { order: "1,2,3,1,1,4,1,3,1,4,3,3,3,4,2", picks: 2 },
    { order: "1,3,2,1,1,4,1,3,1,4,3,3,3,4,2", picks: 1 },
    { order: "2,1,3,2,2,4,2,1,2,4,1,1,1,4,3", picks: 1 },
  ]);
  assert.deepEqual(rows, [
    { order: "Q > E > W", picks: 3 },
    { order: "W > Q > E", picks: 1 },
  ]);
  // Only Q maxed: the other two go by points. Udyr levels slot 4 like a basic ability
  assert.equal(skillPriority([{ order: "1,1,1,1,1,3,3,2,3", picks: 1 }])[0].order, "Q > E > W");
  assert.equal(skillPriority([{ order: "4,4,4,4,4,1,1,2", picks: 1 }])[0].order, "R > Q > W > E");
});

test("lockfile gives the client's address while its window process is closed", async () => {
  const { parseLockfile, installPath } = await import("../src/main/lcu/lockfile.ts");
  const cases = [
    ["LeagueClient:12:5000:secret:https\n", [12, 5000, "secret"]],
    ["Riot Client:12:5000:secret:https", null],
    ["LeagueClient:12:5000", null],
    ["LeagueClient:-12:5000:secret:https", null],
    ["LeagueClient:12:65536:secret:https", null],
    ["LeagueClient:12:5000:secret:http", null],
    ["", null],
  ];
  for (const [text, expected] of cases) {
    const found = parseLockfile(text);
    assert.deepEqual(found && [found.pid, found.port, found.password], expected);
  }
  const yaml = 'locale: "x"\r\nproduct_install_full_path: "D:/Riot Games/League of Legends"\r\n';
  assert.equal(installPath(yaml), "D:/Riot Games/League of Legends");
  assert.equal(installPath("locale: x"), null);
});

test("the own champion comes from the gameflow session by puuid", () => {
  const data = {
    teamOne: [{ puuid: "a", championId: 0 }],
    playerChampionSelections: [{ puuid: "a", championId: 350 }],
  };
  assert.equal(sessionChampionId(data, "a"), 350);
  assert.equal(sessionChampionId(data, "b"), null);
  assert.equal(sessionChampionId(undefined, "a"), null);
});

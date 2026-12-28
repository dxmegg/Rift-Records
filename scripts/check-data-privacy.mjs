import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  fillPlaceholders,
  ignoreStreamErrors,
  logFileFor,
  logLine,
  redact,
} from "../src/shared/log-format.ts";
import { redactRiotPath } from "../src/shared/redact-riot-path.ts";
import { anonymizeRaw } from "../src/shared/anonymize-raw.ts";
import {
  isLadderRecords,
  LADDER_RECORD_STATS,
  isLeaderboard,
  ladderAction,
  ownStandings,
  riotIdKey,
} from "../src/shared/ladder.ts";
import { browseSql, maskPlayerIds, cellText } from "../src/shared/table-browser.ts";
import { hasMatchPngBorder } from "../src/shared/match-png.ts";

{
  const width = 8;
  const height = 8;
  const pixels = new Uint8Array(width * height * 4);
  const color = 0x112233;
  assert.equal(hasMatchPngBorder(pixels, width, height, 1, color), false);
  for (const [x, y] of [
    [1, 1],
    [6, 1],
    [1, 6],
    [6, 6],
  ]) {
    pixels.set([0x33, 0x22, 0x11, 0xff], (y * width + x) * 4);
  }
  assert.equal(hasMatchPngBorder(pixels, width, height, 1, color), true);
  assert.equal(hasMatchPngBorder(pixels, width, height, 1, 0x445566), false);
  pixels[(6 * width + 6) * 4 + 3] = 0;
  assert.equal(hasMatchPngBorder(pixels, width, height, 1, color), false);
}

// Log formatting and redaction
assert.equal(logFileFor("[sync x] Match 1 skipped"), "sync");
assert.equal(logFileFor("[lcu-watcher] connected"), "sync");
assert.equal(logFileFor("[backfill] page 0"), "sync");
assert.equal(logFileFor("[backfill-tracked] done"), "database");
assert.equal(logFileFor("[db] importData done"), "database");
assert.equal(logFileFor("[update] could not clean up"), "app");

const secret = "Bearer abc.def-123 puuid=759d5397-2900-5db2-b7f8-41b90c4a3706 " + "K".repeat(78);
assert.equal(redact(secret), "Bearer <token> puuid=<id> <id>");
assert.equal(redact("resolved KFsHjYayHkgf... (len=78)"), "resolved <id> (len=78)");
assert.equal(redact("Added 3 games"), "Added 3 games");
for (const [args, expected] of [
  [
    ["key `%s` in %s", "a", "List", "more"],
    ["key `a` in List", "more"],
  ],
  [["%o %c%s", { puuid: "x" }, "color: red"], ["[object Object] %s"]],
  [
    ["100% done", 1],
    ["100% done", 1],
  ],
])
  assert.deepEqual(fillPlaceholders(args), expected);

assert.equal(
  logLine("WARN", "[sync] x", new Date(2026, 0, 5, 7, 8, 9)),
  "2026-01-05 07:08:09 WARN [sync] x\n",
);
// An "error" event nobody listens to throws
const stream = new EventEmitter();
ignoreStreamErrors(stream);
stream.emit("error", Object.assign(new Error("broken pipe"), { code: "EPIPE" }));

// Riot request path redaction
{
  // redactRiotPath: no player id survives, the endpoint stays
  const puuid = "AbC-123_xyz";
  const cases = [
    `https://proxy.example/proxy/lol/summoner/v4/summoners/by-puuid/${puuid}?platform=eun1`,
    `https://europe.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent("Zażółć Gęś")}/${encodeURIComponent("EUNE")}`,
    `https://eun1.api.riotgames.com/lol/league/v4/entries/by-summoner/SUMM-ID-42`,
    `https://eun1.api.riotgames.com/lol/champion-mastery/v4/scores/by-puuid/${puuid}`,
  ];
  const redacted = cases.map(redactRiotPath);
  for (const text of redacted) {
    for (const secret of [puuid, "Za%C5%BC", "EUNE", "SUMM-ID-42"]) {
      assert.ok(!text.includes(secret), `${secret} left in ${text}`);
    }
  }
  assert.equal(
    redacted[0],
    "https://proxy.example/proxy/lol/summoner/v4/summoners/by-puuid/<puuid>?platform=eun1",
  );
  assert.equal(
    redacted[1],
    "https://europe.api.riotgames.com/riot/account/v1/accounts/by-riot-id/<riot-id>",
  );
  assert.equal(
    redacted[2],
    "https://eun1.api.riotgames.com/lol/league/v4/entries/by-summoner/<summoner>",
  );
  const plain = "https://europe.api.riotgames.com/lol/match/v5/matches/EUN1_123";
  assert.equal(redactRiotPath(plain), plain);
}

// Raw match anonymization
{
  // Match-V5 shape: metadata list first, then the players with Riot ids
  const v5 = {
    metadata: { matchId: "EUN1_1", participants: ["puuid-a", "puuid-b"] },
    info: {
      gameId: 1,
      participants: [
        {
          participantId: 1,
          puuid: "puuid-a",
          riotIdGameName: "Alpha",
          riotIdTagline: "EUNE",
          summonerId: "sum-a",
          kills: 3,
        },
        {
          participantId: 2,
          puuid: "puuid-b",
          riotIdGameName: "Bravo",
          riotIdTagline: "EUNE",
          riotIdName: "Bravo-old",
          summonerId: "sum-b",
          kills: 5,
        },
      ],
    },
  };
  // LCU shape: identities apart from the stats, numeric account ids, a history link
  const lcu = {
    gameId: 2,
    ownerPuuid: "owner-long-id",
    _ownerPuuid: "saved-owner-id",
    participantIdentities: [
      {
        participantId: 1,
        player: {
          puuid: "puuid-c",
          accountId: 111,
          currentAccountId: 111,
          summonerId: 222,
          summonerName: "Charlie",
          gameName: "Charlie",
          tagLine: "EUW",
          matchHistoryUri: "/v1/stats/player_history/EUW1/111",
        },
      },
      {
        participantId: 2,
        player: {
          puuid: "puuid-d",
          accountId: 333,
          currentAccountId: 333,
          summonerId: 444,
          summonerName: "",
          gameName: "Delta",
          tagLine: "EUW",
          matchHistoryUri: "/v1/stats/player_history/EUW1/333",
        },
      },
    ],
    participants: [{ participantId: 1, stats: { kills: 7 } }],
  };

  const originals = {
    v5: ["puuid-a", "puuid-b", "Alpha", "Bravo", "EUNE", "sum-a", "sum-b", "Bravo-old"],
    lcu: [
      "puuid-c",
      "puuid-d",
      "111",
      "222",
      "333",
      "444",
      "Charlie",
      "Delta",
      "EUW",
      "player_history",
      "saved-owner-id",
      "owner-long-id",
    ],
  };

  const outV5 = anonymizeRaw(v5);
  const outLcu = anonymizeRaw(lcu);
  for (const value of originals.v5) assert.ok(!JSON.stringify(outV5).includes(value), value);
  for (const value of originals.lcu) assert.ok(!JSON.stringify(outLcu).includes(value), value);

  // The same player is the same number in the metadata list and in the player's row
  assert.equal(outV5.metadata.participants[0], outV5.info.participants[0].puuid);
  assert.equal(outV5.info.participants[1].puuid, "Player 2");
  assert.equal(outV5.info.participants[1].riotIdGameName, "Player 2");
  assert.equal(outLcu.participantIdentities[1].player.accountId, "Player 2");

  // The app's owner field: the saved account's id, which LCU games do not use for the player
  assert.equal(outLcu._ownerPuuid, "Your account");
  assert.equal(anonymizeRaw({ ...v5, _ownerPuuid: "puuid-b" })._ownerPuuid, "Player 2");

  // Game data and empty names stay as they are, and the input is not changed
  assert.equal(outV5.info.participants[0].kills, 3);
  assert.equal(outV5.metadata.matchId, "EUN1_1");
  assert.equal(outLcu.participantIdentities[1].player.summonerName, "");
  assert.equal(outLcu.participants[0].stats.kills, 7);
  assert.equal(v5.info.participants[0].puuid, "puuid-a");
}

// Table query validation and masking
{
  const schema = {
    games: { columns: ["game_id", "puuid", "raw_gz"], indexed: ["game_id", "puuid"], rowid: true },
    match_timeline_events: {
      columns: ["game_id", "ts", "type"],
      indexed: ["game_id"],
      rowid: false,
    },
  };

  // Unknown table or column: refused, nothing from the window reaches the SQL text
  assert.throws(() => browseSql(schema, { table: "sqlite_master; DROP TABLE games" }), /table/);
  assert.throws(() => browseSql(schema, { table: "games", columns: ["nope"] }), /column/);

  // Sort and filter only by rowid or an indexed column
  assert.throws(
    () => browseSql(schema, { table: "match_timeline_events", sort: { column: "type" } }),
    /index/,
  );
  assert.throws(
    () =>
      browseSql(schema, {
        table: "match_timeline_events",
        filter: { column: "type", op: "contains", value: "x" },
      }),
    /index/,
  );
  assert.throws(() =>
    browseSql(schema, { table: "match_timeline_events", sort: { column: "rowid" } }),
  );

  // The filter value is a parameter; LIKE wildcards in it are literal
  const q = browseSql(schema, {
    table: "games",
    columns: ["game_id"],
    filter: { column: "puuid", op: "contains", value: "a%b'" },
    sort: { column: "game_id", desc: true },
    page: 2,
    pageSize: 5000,
  });
  assert.equal(
    q.sql,
    String.raw`SELECT "game_id" FROM "games" WHERE "puuid" LIKE ? ESCAPE '\' ORDER BY "game_id" DESC LIMIT ? OFFSET ?`,
  );
  assert.deepEqual(q.params, [String.raw`%a\%b'%`, 200, 400]);

  // Defaults: every column, rowid order where there is one, 50 a page
  assert.deepEqual(browseSql(schema, { table: "games" }), {
    sql: `SELECT "game_id", "puuid", "raw_gz" FROM "games" ORDER BY rowid LIMIT ? OFFSET ?`,
    params: [50, 0],
    columns: ["game_id", "puuid", "raw_gz"],
  });
  assert.equal(
    browseSql(schema, {
      table: "match_timeline_events",
      filter: { column: "game_id", op: "equals", value: "7" },
    }).sql,
    `SELECT "game_id", "ts", "type" FROM "match_timeline_events" WHERE "game_id" = ? LIMIT ? OFFSET ?`,
  );

  // Masking: player id columns become Player N, the same value the same number
  const rows = [
    { game_id: 1, puuid: "p-a", game_name: "Alice" },
    { game_id: 2, puuid: "p-b", game_name: null },
    { game_id: 3, puuid: "p-a", game_name: "Alice" },
  ];
  assert.deepEqual(maskPlayerIds(rows, "match_participants"), [
    { game_id: 1, puuid: "Player 1", game_name: "Player 2" },
    { game_id: 2, puuid: "Player 3", game_name: null },
    { game_id: 3, puuid: "Player 1", game_name: "Player 2" },
  ]);

  // Settings: ids in keys and in the values that hold accounts
  const id = "0a1b2c3d-1111-2222-3333-444455556666";
  assert.deepEqual(
    maskPlayerIds(
      [
        { key: `backfill_complete_${id}`, value: "1" },
        { key: "active_account", value: id },
        { key: "riot_accounts", value: '[{"gameName":"Someone"}]' },
        { key: "ladder_token", value: "secret" },
        { key: "theme", value: "dark" },
      ],
      "settings",
    ),
    [
      { key: "backfill_complete_Player 1", value: "1" },
      { key: "active_account", value: "hidden" },
      { key: "riot_accounts", value: "hidden" },
      { key: "ladder_token", value: "hidden" },
      { key: "theme", value: "dark" },
    ],
  );

  // BLOBs as their size, never their content
  assert.equal(cellText(new Uint8Array(12)), "12 bytes");
  assert.equal(cellText(null), "NULL");
  assert.equal(cellText(5), "5");
}

// Diagnostic reports: what is cleaned before it leaves, and when an error report is due
{
  const { sanitizeLog, compactLog, dropNoise, tailLines, errorReportDue, ERROR_REPORT_GAP_MS } =
    await import("../src/shared/report-format.ts");
  const cases = [
    ["Saved C:\\Users\\Jan Kowalski\\AppData\\Roaming\\x", "Saved %USER%\\AppData\\Roaming\\x"],
    ["Opened c:/Users/jan/x.db", "Opened %USER%/x.db"],
    ["Lookup Zażółć#EUNE failed", "Lookup <riot-id> failed"],
    ["Added 3 games #1", "Added 3 games #1"],
    ["Cannot open D:\\Jan Kowalski\\gry\\x.db: busy", "Cannot open %DIR%/x.db: busy"],
    ["at E:/Gry/rr/index.js:12:3", "at %DIR%/index.js:12:3"],
    ["Folder D:\\Jan", "Folder %DIR%"],
    ["See https://example.com/a.png", "See https://example.com/a.png"],
    ["merged a into b (Jan Kowalski#EUW)", "merged a into b (<riot-id>)"],
    ["Lookup Jan#ŻÓŁ failed", "Lookup <riot-id> failed"],
    ["Backfilled League game 8078105890", "Backfilled League game <game>"],
    ["No timeline EUN1_4030158133.", "No timeline EUN1_<game>."],
    ["2026-12-17 16:32:30 took 1234 ms", "2026-12-17 16:32:30 took 1234 ms"],
    ["same key, `Jan Kowalski`. Keys `a`", "same key, `<key>`. Keys `a`"],
    ["same key, `42`. Keys", "same key, `42`. Keys"],
  ];
  cases.push(
    ["copy \\\\NAS\\Jan Kowalski\\db\\matches.db failed", "copy %DIR%/matches.db failed"],
    ["player: Some Long Name#EUW1 left", "player: <riot-id> left"],
  );
  for (const [input, expected] of cases) assert.equal(sanitizeLog(input), expected);
  const at = "2026-12-17 16:00:00 ERROR ";
  const log = [
    `${at}[dragon-assets] 404 after 1 attempts`,
    "    at x",
    `${at}(node:1) DeprecationWarning`,
    `${at}real`,
  ];
  assert.equal(dropNoise([...log, "    at y"].join("\n")), `${at}real\n    at y`);
  const fault = `${at}[dragon-assets] unexpected asset error:`;
  assert.equal(dropNoise(fault), fault);
  assert.equal(tailLines("a\nbb\nccc", 7), "bb\nccc");
  const stack = [
    `${at}boom`,
    "    at a",
    "    at b",
    "    at c",
    "    at d",
    "    at e",
    "  code: 1",
  ];
  assert.equal(
    compactLog([...stack, ""].join("\n")),
    [...stack.slice(0, 4), "  code: 1", "    ... 2 more frames"].join("\n"),
  );
  assert.equal(
    compactLog("    at x (%USER%\\AppData\\Rift Records\\resources\\app.asar\\out\\index.js:1:2)"),
    "    at x (app/out\\index.js:1:2)",
  );
  const again = "2026-12-17 16:05:00 ERROR real";
  assert.equal(
    compactLog(`${at}real\n${again}`),
    `${at}real\n    (repeated 1 more times, last at 2026-12-17 16:05:00)`,
  );
  assert.equal(errorReportDue(0, ERROR_REPORT_GAP_MS), true);
  assert.equal(errorReportDue(1, ERROR_REPORT_GAP_MS), false);
}

// Online ranking: what an answer to an upload means
{
  const cases = [
    [201, "created"],
    [200, "duplicate"],
    [400, "rejected"],
    [413, "rejected"],
    [401, "reset-token"],
    [403, "stop"],
    [429, "stop"],
    [500, "skip"],
    [503, "skip"],
  ];
  for (const [status, action] of cases) assert.equal(ladderAction(status), action, `${status}`);
}

// Online ranking: only a well formed leaderboard reaches the page
{
  const player = {
    gameName: "Player",
    tagLine: "TAG",
    profileIcon: 1,
    games: 1,
    totalGames: 1,
    score: 1,
    winRate: 1,
    kda: 1,
    kp: 1,
    dpm: 1,
    damageShare: 1,
    multikills: { triple: 0, quadra: 0, penta: 0 },
  };
  const board = { minGames: 10, players: [player], pending: [] };
  const cases = [
    [board, true],
    [{ ...board, matches: 0 }, true],
    [{ ...board, matches: 12 }, true],
    [{ ...board, matches: -1 }, false],
    [{ ...board, matches: 1.5 }, false],
    [{ ...board, matches: "12" }, false],
    [null, false],
    [{ error: "invalid parameter" }, false],
    [{ ...board, pending: undefined }, false],
    [{ ...board, players: [{ ...player, score: "1" }] }, false],
    [{ ...board, players: [{ ...player, multikills: null }] }, false],
  ];
  for (const [body, ok] of cases) assert.equal(isLeaderboard(body), ok, JSON.stringify(body));

  // Fields a newer server adds: absent passes (above), present must have the right shape
  const breakdown = Object.fromEntries(
    "win kda kp damage frontline support cc turrets multikills".split(" ").map((key) => [key, 1]),
  );
  const extra = [
    [
      {
        valor: 1,
        rank: { tier: "GOLD", division: 2 },
        wins: 1,
        streak: -2,
        championId: 1,
        lastGameMs: 1,
        recent: [{ win: false, rv: -3 }],
        breakdown,
      },
      true,
    ],
    [{ rank: null, recent: [] }, true],
    [{ rank: { tier: "NEW", division: null } }, true],
    [{ rank: { tier: "GOLD", division: 5 } }, false],
    [{ rank: { division: 1 } }, false],
    [{ lastGameMs: "1" }, false],
    [{ streak: null }, false],
    [{ recent: [{ win: 1, rv: 1 }] }, false],
    [{ recent: {} }, false],
    [{ breakdown: { ...breakdown, cc: undefined } }, false],
  ];
  for (const [fields, ok] of extra) {
    const body = { ...board, pending: [{ ...player, ...fields }] };
    assert.equal(isLeaderboard(body), ok, JSON.stringify(fields));
  }

  const entry = {
    gameName: "Player",
    tagLine: "TAG",
    profileIcon: 1,
    championId: 1,
    value: 1.5,
    playedMs: 1,
    platform: "euw1",
    gameId: 1,
    kills: 4,
    deaths: 0,
    assists: 6,
    win: true,
  };
  assert.equal(new Set(LADDER_RECORD_STATS).size, 100);
  for (const key of ["fastestLoss", "fastestWin", "flawless", "shutdown"])
    assert.ok(!LADDER_RECORD_STATS.includes(key));
  const totals = { totalGames: 1, multikills: { doubles: 2, triples: 1, quadras: 0, pentas: 0 } };
  const game = {
    platform: "euw1",
    gameId: 1,
    playedMs: 1,
    value: 900,
    participants: Array(10).fill({ gameName: "", championId: 1 }),
  };
  const records = [
    [{ ...totals, records: {} }, true],
    [{ ...totals, records: {}, previous: { kills: entry }, longestGames: [game] }, true],
    [
      {
        ...totals,
        records: {},
        shortestGames: Array.from({ length: 6 }, (_, index) => ({ ...game, gameId: index + 1 })),
        accountRecords: { bestWinRate: [{ ...entry, games: 25 }] },
        partialSources: ["longestSession"],
      },
      true,
    ],
    [
      { ...totals, records: {}, accountRecords: { bestWinRate: [{ ...entry, games: "25" }] } },
      false,
    ],
    [{ ...totals, records: {}, previous: { kills: { ...entry, id: "1" } } }, false],
    [{ ...totals, records: {}, longestGames: [{ ...game, participants: [] }] }, false],
    [{ ...totals, records: {}, longestGames: [{ ...game, platform: "invalid" }] }, false],
    [{ ...totals, records: { points: [entry], pentas: [], raw_omnivamp: [entry] } }, true],
    [{ ...totals, records: { winStreak: [{ ...entry, since: "1" }] } }, false],
    [{ ...totals, records: { raw_armor: [{ ...entry, value: null }] } }, false],
    [{ ...totals, records: { comeback: [{ ...entry, platform: "invalid" }] } }, false],
    [{ records: {} }, false],
    [null, false],
    [{ error: "invalid parameter" }, false],
    [{ ...totals, records: { points: {} } }, false],
    [{ ...totals, records: { cc: [{ ...entry, value: "1" }] } }, false],
    [{ ...totals, records: { gold: [{ ...entry, tagLine: undefined }] } }, false],
  ];
  for (const [body, ok] of records) assert.equal(isLadderRecords(body), ok, JSON.stringify(body));
}

// Own places on the ladder
{
  const p = (gameName, score, totalGames = 20) => ({ gameName, tagLine: "EUW", score, totalGames });
  const board = {
    minGames: 10,
    players: [p("Ann", 90), p("Bob", 70), p("Cid", 70)],
    pending: [p("Dee", 5, 9)],
  };
  for (const [names, expected] of [
    [["ann"], [{ place: 1, gap: 20 }]],
    [
      ["BOB", "Cid"],
      [
        { place: 2, gap: 20 },
        { place: 2, gap: 0 },
      ],
    ],
    [["dee"], [{ gamesNeeded: 1 }]],
    [["nobody"], []],
  ]) {
    const own = new Set(names.map((name) => riotIdKey(name, "euw")));
    const found = ownStandings(board, own).map(({ player: _player, ...rest }) => rest);
    assert.deepEqual(found, expected, names.join());
  }
  const alone = { minGames: 10, players: [p("Ann", 90)], pending: [] };
  assert.equal(ownStandings(alone, new Set(["ann#euw"]))[0].gap, null);
}

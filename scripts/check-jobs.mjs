import assert from "node:assert/strict";
import { filterLogs, isActive, jobStats, newlyEnded } from "../src/shared/jobs.ts";
import { createJobEngine } from "../src/main/jobs/engine.ts";
import { isBusy, onBusyChange, tracked } from "../src/main/activity.ts";
import { createConfirmRegistry } from "../src/main/confirm-registry.ts";
import { connectSkips, repairDue, repairStamp } from "../src/shared/schedule.ts";

// Connect backoff: three quick tries, then slower, never more than 30 s (6 ticks of 5 s)
assert.deepEqual([1, 3, 4, 5, 8, 100].map(connectSkips), [0, 0, 1, 2, 5, 5]);

// Startup rating repair: due after an update, after a week, or with no or a future stamp
const week = 7 * 24 * 60 * 60_000;
const stamp = repairStamp("1.2.0", 1000);
for (const [saved, version, now, due] of [
  [null, "1.2.0", 1000, true],
  [stamp, "1.2.0", 1000 + week - 1, false],
  [stamp, "1.2.0", 1000 + week, true],
  [stamp, "1.3.0", 1001, true],
  [stamp, "1.2.0", 999, true],
]) {
  assert.equal(repairDue(saved, version, now), due, `${saved} ${version} ${now}`);
}

// Job lifecycle and progress
const job = {
  id: "job-1",
  kind: "test",
  title: "Test",
  state: "running",
  phases: [],
  phaseIndex: 0,
  step: "",
  done: 0,
  total: null,
  phaseDone: 0,
  phaseTotal: null,
  counters: [],
  startedAt: 0,
  endedAt: null,
  waitUntil: null,
  finishAt: null,
  error: null,
};

// Percent only when the total is known, never past 100
assert.equal(jobStats(job, 1).percent, null);
assert.equal(jobStats({ ...job, done: 50, total: 200 }, 1).percent, 25);
assert.equal(jobStats({ ...job, done: 250, total: 200 }, 1).percent, 100);

// 10 done in a minute, 90 to go
const running = jobStats({ ...job, done: 10, total: 100 }, 60_000);
assert.equal(running.perMinute, 10);
assert.equal(running.etaMs, 540_000);
assert.equal(
  jobStats({ ...job, state: "done", done: 10, total: 100, endedAt: 60_000 }, 99_999).etaMs,
  null,
);
assert.equal(jobStats({ ...job, done: 0, total: 100 }, 60_000).etaMs, null);
// A job that knows when it ends (a run paced by the Riot limits) is not guessed from its speed
assert.equal(jobStats({ ...job, done: 10, total: 100, finishAt: 90_000 }, 60_000).etaMs, 30_000);
assert.equal(jobStats({ ...job, done: 10, total: 100, finishAt: 50_000 }, 60_000).etaMs, 0);
assert.equal(
  jobStats({ ...job, state: "cancelled", endedAt: 1, finishAt: 90_000 }, 60_000).etaMs,
  null,
);

const logs = [
  { jobId: "a", at: 1, level: "info", text: "Started abc" },
  { jobId: "a", at: 2, level: "warn", text: "429, waiting" },
  { jobId: "a", at: 3, level: "error", text: "Failed" },
  { jobId: "a", at: 4, level: "warn", text: "ABC again" },
];
assert.deepEqual(
  filterLogs(logs, { level: "warn", text: "" }).map((l) => l.at),
  [2, 4],
);
assert.deepEqual(
  filterLogs(logs, { level: "all", text: "ABC" }).map((l) => l.at),
  [1, 4],
);
assert.deepEqual(filterLogs(logs, { level: "all", text: "" }), logs);

for (const [state, active] of [
  ["queued", true],
  ["running", true],
  ["paused", true],
  ["done", false],
  ["failed", false],
  ["cancelled", false],
]) {
  assert.equal(isActive({ ...job, state }), active, state);
}

// The engine, with a hand-turned clock and timer
function setup({ busy = null, maxLogs = 1000 } = {}) {
  const emits = [];
  const written = [];
  const timers = [];
  let clock = 1_000;
  const engine = createJobEngine({
    now: () => clock,
    emit: (update) => emits.push(update),
    writeLog: (file, level, text) => written.push({ file, level, text }),
    busy: () => busy,
    setTimer: (fn) => (timers.push(fn), fn),
    clearTimer: () => {},
    maxLogs,
  });
  return { engine, emits, written, tick: (ms) => (clock += ms) };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const spec = (run, extra = {}) => ({
  kind: "test",
  title: "Test job",
  phases: [
    { id: "a", label: "First" },
    { id: "b", label: "Writing" },
  ],
  writes: true,
  logFile: "database-manager",
  run,
  ...extra,
});
const jobOf = (engine, id) => engine.state().jobs.find((j) => j.id === id);
const untilStopped = (ctx) =>
  new Promise((_, reject) => ctx.signal.addEventListener("abort", () => reject(ctx.signal.reason)));

{
  const { engine, tick } = setup();
  const started = engine.start(spec(async () => tick(500)));
  assert.equal(started.started, true);
  await settle();
  const done = jobOf(engine, started.id);
  assert.equal(done.state, "done");
  assert.equal(done.endedAt, 1_500);
}

{
  const { engine } = setup();
  const failed = engine.start(
    spec(async () => {
      throw new Error("boom");
    }),
  );
  await settle();
  assert.equal(jobOf(engine, failed.id).state, "failed");
  assert.equal(jobOf(engine, failed.id).error, "boom");
  assert.equal(engine.start(spec(async () => {})).started, true);
}

{
  // A stop during a 429 wait ends as cancelled, not failed
  const { engine } = setup();
  const started = engine.start(
    spec(async (ctx) => {
      ctx.waitUntil(99_000);
      await untilStopped(ctx);
    }),
  );
  await settle();
  assert.deepEqual(engine.start(spec(async () => {}, { title: "Second" })), {
    started: false,
    reason: "busy",
    by: "Test job",
  });
  // One that does not write may run alongside
  assert.equal(engine.start(spec(async () => {}, { writes: false })).started, true);
  engine.stop(started.id);
  await settle();
  assert.equal(jobOf(engine, started.id).state, "cancelled");
  assert.equal(jobOf(engine, started.id).waitUntil, null);
  assert.equal(jobOf(engine, started.id).error, null);
}

{
  // A writer outside holds back writing jobs only
  const { engine } = setup({ busy: "Timeline backfill" });
  assert.deepEqual(engine.start(spec(async () => {})), {
    started: false,
    reason: "busy",
    by: "Timeline backfill",
  });
  assert.equal(engine.start(spec(async () => {}, { writes: false })).started, true);
}

{
  // A restore closes the database, so it holds back reading jobs too
  const { engine } = setup({ busy: "Restore" });
  assert.equal(engine.start(spec(async () => {}, { writes: false })).started, false);
}

{
  // writer() names the writing job while it runs, for the writers outside the engine
  const { engine } = setup();
  assert.equal(engine.writer(), null);
  const reader = engine.start(spec(untilStopped, { writes: false, title: "Scan" }));
  assert.equal(engine.writer(), null);
  const started = engine.start(spec(untilStopped));
  assert.equal(engine.writer(), "Test job");
  engine.stop(started.id);
  engine.stop(reader.id);
  await settle();
  assert.equal(engine.writer(), null);
}

{
  // Pause holds the checkpoint, resume lets it go, a stop while paused rejects it
  const { engine } = setup();
  let ctx;
  let passed = 0;
  const started = engine.start(
    spec(async (c) => {
      ctx = c;
      for (;;) {
        await c.checkpoint();
        passed++;
        await settle();
      }
    }),
  );
  await settle();
  engine.pause(started.id);
  await settle();
  const atPause = passed;
  await settle();
  await settle();
  assert.equal(passed, atPause);
  assert.equal(jobOf(engine, started.id).state, "paused");
  engine.resume(started.id);
  await settle();
  await settle();
  assert.ok(passed > atPause);
  engine.pause(started.id);
  await settle();
  engine.stop(started.id);
  await settle();
  await settle();
  assert.equal(jobOf(engine, started.id).state, "cancelled");
  await assert.rejects(ctx.checkpoint());
}

{
  const { engine, written } = setup();
  engine.start(
    spec(async (ctx) => {
      for (let i = 0; i < 12_000; i++) ctx.log("info", `line ${i}`);
    }),
  );
  await settle();
  assert.ok(engine.state().logs.length <= 1000);
  assert.equal(engine.state().logs.at(-1).text, "line 11999");
  assert.equal(written.length, 12_000);
  assert.ok(written.every((w) => w.file === "database-manager"));
  assert.equal(written[0].text, "[test] line 0");
  // Line numbers keep counting past the cap, so they stay unique
  assert.equal(engine.state().logs.at(-1).seq, 12_000);
}

{
  // History keeps the last 50
  const { engine } = setup();
  for (let i = 0; i < 60; i++) {
    engine.start(spec(async () => {}, { title: `Job ${i}` }));
    await settle();
  }
  const { jobs } = engine.state();
  assert.equal(jobs.length, 50);
  assert.equal(jobs[0].title, "Job 10");
}

{
  // An update carries only the log lines new since the one before
  const { engine, emits } = setup();
  engine.start(
    spec(async (ctx) => {
      ctx.log("warn", "429, waiting");
      await untilStopped(ctx);
    }),
  );
  await settle();
  engine.flush();
  engine.flush();
  assert.deepEqual(
    emits.at(-2).logs.map((l) => l.text),
    ["429, waiting"],
  );
  assert.deepEqual(emits.at(-1).logs, []);
}

{
  const { engine } = setup();
  const started = engine.start(
    spec(async (ctx) => {
      ctx.progress({ phaseDone: 5, phaseTotal: 10, done: 5, total: 20 });
      ctx.counter("saved", "Saved", 3);
      ctx.counter("saved", "Saved", 4);
      ctx.setPhases(["A", "B", "C"].map((label) => ({ id: label, label })));
      ctx.phase(1, "Writing");
      await untilStopped(ctx);
    }),
  );
  await settle();
  const job = jobOf(engine, started.id);
  assert.equal(job.phases.length, 3);
  assert.equal(job.phaseIndex, 1);
  assert.equal(job.step, "Writing");
  assert.equal(job.phaseDone, 0);
  assert.equal(job.phaseTotal, null);
  assert.equal(job.done, 5);
  assert.deepEqual(job.counters, [{ id: "saved", label: "Saved", value: 4 }]);
  engine.stop(started.id);
}

// Ended since the last look: not at the first look, and not twice
{
  const at = (id, state) => ({ ...job, id, state });
  assert.deepEqual(newlyEnded(null, [at("a", "done")]), []);
  const before = new Map([
    ["a", "running"],
    ["b", "done"],
    ["c", "paused"],
  ]);
  const ended = newlyEnded(before, [
    at("a", "failed"),
    at("b", "done"),
    at("c", "running"),
    at("d", "done"),
  ]);
  assert.deepEqual(
    ended.map((j) => j.id),
    ["a", "d"],
  );
}

// Concurrent activity
{
  const changes = [];
  onBusyChange((busy) => changes.push(busy));

  // Overlapping work: busy once at the start of the first, idle once after the last
  let finishFirst;
  const first = tracked(new Promise((resolve) => (finishFirst = resolve)));
  const second = tracked(Promise.reject(new Error("failed")));
  await assert.rejects(second);
  assert.equal(isBusy(), true);
  finishFirst(1);
  assert.equal(await first, 1);
  assert.equal(isBusy(), false);
  assert.deepEqual(changes, [true, false]);
}

// Confirmation lifecycle
{
  const options = {
    tone: "question",
    message: "Back up?",
    buttons: ["A", "B", "Cancel"],
    defaultId: 0,
    cancelId: 2,
  };
  const reg = createConfirmRegistry();

  // An answer resolves the right question once
  const one = reg.ask(7, options);
  const two = reg.ask(7, options);
  assert.notEqual(one.request.id, two.request.id);
  assert.equal(reg.answer(one.request.id, 1), true);
  assert.equal(await one.answer, 1);
  assert.equal(reg.answer(one.request.id, 0), false);

  // A response outside the buttons counts as cancel
  assert.equal(reg.answer(two.request.id, 9), true);
  assert.equal(await two.answer, 2);

  // A closed or reloaded window cancels only its own questions
  const a = reg.ask(1, options);
  const b = reg.ask(2, options);
  reg.cancelAll(1);
  assert.equal(await a.answer, 2);
  assert.equal(reg.pending(), 1);
  reg.answer(b.request.id, 0);
  assert.equal(await b.answer, 0);
  assert.equal(reg.pending(), 0);

  // cancelId -1 lets a caller tell a dismissed question from an answered one (report notice)
  const dismissed = reg.ask(1, { ...options, cancelId: -1 });
  reg.cancelAll(1);
  assert.equal(await dismissed.answer, -1);
}

// Notifications survive a restart, ids carry on and a damaged entry is dropped
{
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  store.set("notifications", JSON.stringify([{ id: 7, title: "Saved", at: 1 }, null]));
  const first = await import("../src/renderer/lib/notifications.ts?saved");
  assert.equal(first.hasNotification("Saved"), true);
  first.notify({ title: "New" });
  assert.deepEqual(
    JSON.parse(store.get("notifications")).map((n) => n.id),
    [8, 7],
  );
  store.set("notifications", "{broken");
  const second = await import("../src/renderer/lib/notifications.ts?broken");
  assert.equal(second.hasNotification("New"), false);
  delete globalThis.localStorage;
}

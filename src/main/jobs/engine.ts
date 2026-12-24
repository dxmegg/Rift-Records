// Runs the Database Manager's long operations and keeps what the window shows of them. No Electron
// and type imports only, so a script can test it; ./index connects it to the app.
import type { LogLevel } from "../../shared/data-download";
import type { JobLogEntry, JobPhase, JobSnapshot, JobsState, JobsUpdate } from "../../shared/jobs";
import type { LogFile } from "../../shared/log-format";

export type JobContext = {
  signal: AbortSignal;
  // For a job that learns its phases only once it runs, such as the accounts to go through
  setPhases(phases: JobPhase[]): void;
  // Moves to another phase; its own progress starts over
  phase(index: number, step?: string): void;
  step(text: string): void;
  progress(p: {
    done?: number;
    total?: number | null;
    phaseDone?: number;
    phaseTotal?: number | null;
    finishAt?: number | null;
  }): void;
  counter(id: string, label: string, value: number): void;
  waitUntil(at: number | null): void;
  log(level: LogLevel, text: string): void;
  // Waits while the job is paused; rejects once it is stopped
  checkpoint(): Promise<void>;
};

export type JobSpec = {
  kind: string;
  title: string;
  phases: JobPhase[];
  // Only one job that writes to the database runs at a time
  writes: boolean;
  logFile: LogFile;
  run(ctx: JobContext): Promise<void>;
};

export type EngineDeps = {
  now(): number;
  emit(update: JobsUpdate): void;
  writeLog(file: LogFile, level: LogLevel, text: string): void;
  // The name of something outside the engine that is writing, or null
  busy(): string | null;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  maxLogs: number;
};

export type StartResult =
  | { started: true; id: string }
  | { started: false; reason: "busy"; by: string };

const MAX_JOBS = 50;
const EMIT_MS = 150;

type Running = {
  snap: JobSnapshot;
  spec: JobSpec;
  abort: AbortController;
  // Checkpoints waiting for a resume or a stop
  waiting: (() => void)[];
};

function capped<T>(list: T[], max: number): void {
  if (list.length > max) list.splice(0, list.length - max);
}

export function createJobEngine(deps: EngineDeps) {
  const jobs: JobSnapshot[] = [];
  const logs: JobLogEntry[] = [];
  let newLogs: JobLogEntry[] = [];
  const running = new Map<string, Running>();
  let timer: unknown = null;
  let count = 0;
  let lineCount = 0;

  function flush(): void {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
    const update = { jobs: structuredClone(jobs), logs: newLogs };
    newLogs = [];
    deps.emit(update);
  }

  function emitSoon(): void {
    timer ??= deps.setTimer(() => {
      timer = null;
      flush();
    }, EMIT_MS);
  }

  function log(job: Running, level: LogLevel, text: string): void {
    const entry = { seq: ++lineCount, jobId: job.snap.id, at: deps.now(), level, text };
    logs.push(entry);
    newLogs.push(entry);
    capped(logs, deps.maxLogs);
    capped(newLogs, deps.maxLogs);
    deps.writeLog(job.spec.logFile, level, `[${job.spec.kind}] ${text}`);
    emitSoon();
  }

  function wake(job: Running): void {
    for (const fn of job.waiting.splice(0)) fn();
  }

  function finish(job: Running, error: unknown): void {
    const { snap } = job;
    if (job.abort.signal.aborted) snap.state = "cancelled";
    else if (error === undefined) snap.state = "done";
    else {
      snap.state = "failed";
      snap.error = error instanceof Error ? error.message : String(error);
      log(job, "error", snap.error);
    }
    snap.endedAt = deps.now();
    snap.waitUntil = null;
    running.delete(snap.id);
    flush();
  }

  // Any job at all, reading ones included: a restore closes the database under it
  function active(): string | null {
    return [...running.values()][0]?.snap.title ?? null;
  }

  // The title of the job writing to the database, so other writers outside can wait for it
  function writer(): string | null {
    return [...running.values()].find((job) => job.spec.writes)?.snap.title ?? null;
  }

  function start(spec: JobSpec): StartResult {
    // A job that only reads waits for nothing but a restore, which closes the database under it
    const outside = deps.busy();
    const by = spec.writes ? (outside ?? writer()) : outside === "Restore" ? outside : null;
    if (by) return { started: false, reason: "busy", by };

    const snap: JobSnapshot = {
      id: `job-${++count}`,
      kind: spec.kind,
      title: spec.title,
      state: "running",
      phases: spec.phases,
      phaseIndex: 0,
      step: "",
      done: 0,
      total: null,
      phaseDone: 0,
      phaseTotal: null,
      counters: [],
      startedAt: deps.now(),
      endedAt: null,
      waitUntil: null,
      finishAt: null,
      error: null,
    };
    const job: Running = { snap, spec, abort: new AbortController(), waiting: [] };
    const { signal } = job.abort;
    running.set(snap.id, job);
    jobs.push(snap);
    // Finished jobs make room first; one still running is never dropped
    while (jobs.length > MAX_JOBS) {
      const old = jobs.findIndex((j) => !running.has(j.id));
      if (old < 0) break;
      jobs.splice(old, 1);
    }

    const ctx: JobContext = {
      signal,
      setPhases(phases) {
        snap.phases = phases;
        emitSoon();
      },
      phase(index, step) {
        snap.phaseIndex = index;
        if (step !== undefined) snap.step = step;
        snap.phaseDone = 0;
        snap.phaseTotal = null;
        emitSoon();
      },
      step(text) {
        snap.step = text;
        emitSoon();
      },
      progress(p) {
        if (p.done !== undefined) snap.done = p.done;
        if (p.total !== undefined) snap.total = p.total;
        if (p.phaseDone !== undefined) snap.phaseDone = p.phaseDone;
        if (p.phaseTotal !== undefined) snap.phaseTotal = p.phaseTotal;
        if (p.finishAt !== undefined) snap.finishAt = p.finishAt;
        emitSoon();
      },
      counter(id, label, value) {
        const existing = snap.counters.find((c) => c.id === id);
        if (existing) existing.value = value;
        else snap.counters.push({ id, label, value });
        emitSoon();
      },
      waitUntil(at) {
        snap.waitUntil = at;
        emitSoon();
      },
      log: (level, text) => log(job, level, text),
      checkpoint() {
        if (signal.aborted) return Promise.reject(signal.reason);
        if (snap.state !== "paused") return Promise.resolve();
        return new Promise((resolve, reject) => {
          job.waiting.push(() => (signal.aborted ? reject(signal.reason) : resolve()));
        });
      },
    };

    // Through a promise, so a run that throws right away still ends as failed; one stopped
    // before it began never runs
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return spec.run(ctx);
      })
      .then(
        () => finish(job, undefined),
        (error: unknown) => finish(job, error ?? "Failed"),
      );
    flush();
    return { started: true, id: snap.id };
  }

  function stop(id: string): void {
    const job = running.get(id);
    if (!job) return;
    job.snap.waitUntil = null;
    job.abort.abort();
    wake(job);
    emitSoon();
  }

  function pause(id: string): void {
    const job = running.get(id);
    if (job?.snap.state !== "running") return;
    job.snap.state = "paused";
    emitSoon();
  }

  function resume(id: string): void {
    const job = running.get(id);
    if (job?.snap.state !== "paused") return;
    job.snap.state = "running";
    wake(job);
    emitSoon();
  }

  function state(): JobsState {
    return { jobs: structuredClone(jobs), logs: [...logs] };
  }

  return { start, stop, pause, resume, state, flush, writer, active };
}

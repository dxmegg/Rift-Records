import type { ReactNode } from "react";
import type { GroupStats, MatchDay, MatchSession } from "../lib/matchSessions";
import { formatDate, formatNumber, formatPlaytime } from "../lib/format";

function Pill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`text-caption font-semibold tabular-nums ${className}`}>{children}</span>;
}

// Wins against losses at a glance, so a day or session reads before its numbers do
function WinBar({ s }: { s: GroupStats }) {
  const decided = s.wins + s.losses;
  if (decided === 0) return null;
  return (
    <span
      aria-hidden="true"
      className="mr-1 flex h-1.5 w-24 overflow-hidden rounded-full bg-lol-loss"
    >
      <span className="bg-lol-win" style={{ width: `${(s.wins / decided) * 100}%` }} />
    </span>
  );
}

function StatPills({ s }: { s: GroupStats }) {
  const kda = s.deaths > 0 ? (s.kills + s.assists) / s.deaths : s.kills + s.assists;
  const decided = s.wins + s.losses;
  return (
    <>
      <Pill className="text-lol-win">{formatNumber(s.wins)}W</Pill>
      <Pill className="text-lol-loss-text">{formatNumber(s.losses)}L</Pill>
      {decided > 0 && (
        <Pill className="text-lol-text-bright">{Math.round((s.wins / decided) * 100)}% WR</Pill>
      )}
      <Pill className="text-lol-text-bright">{kda.toFixed(2)} KDA</Pill>
      {s.avgScore != null && (
        <Pill className="text-lol-text-bright">{s.avgScore.toFixed(0)} rating</Pill>
      )}
    </>
  );
}

export function DayHeader({ day, partial }: { day: MatchDay; partial?: boolean }) {
  // A lone session has no header of its own (MatchHistory), so its hours go here
  const only = day.sessions.length === 1 ? day.sessions[0] : null;
  return (
    <div className="mb-2 mt-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="h-4 w-1 rounded-item bg-lol-crimson" aria-hidden="true" />
        <h2 className="text-title font-bold tracking-[-0.03em] text-lol-text-bright">
          {day.label}
        </h2>
        {day.dateLabel && <span className="text-body text-lol-text">{day.dateLabel}</span>}
        {!partial && (
          <>
            <span className="text-body text-lol-text">
              {formatNumber(day.games)} {day.games === 1 ? "game" : "games"} ·{" "}
              {formatPlaytime(day.playedSec)} played
            </span>
            {only && (
              <span className="text-body tabular-nums text-lol-text">{sessionHours(only)}</span>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <WinBar s={day} />
              <StatPills s={day} />
            </div>
          </>
        )}
      </div>
      <div className="mt-1.5 h-px bg-line" />
    </div>
  );
}

const sessionClock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

function clock(ms: number) {
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? date.toString() : sessionClock.format(date);
}

function sessionHours(s: MatchSession) {
  return `${s.dated ? `${formatDate(s.startMs)} · ` : ""}${clock(s.startMs)} – ${clock(s.endMs)}`;
}

export function SessionHeader({
  session,
  total,
  partialDay,
  cut,
}: {
  session: MatchSession;
  total: number;
  // Numbers count from the start of the day, unknown until all of it is loaded
  partialDay?: boolean;
  // Some of this session's games are not loaded yet
  cut?: boolean;
}) {
  const title = partialDay
    ? "Session"
    : `Session ${session.index}${total > 1 ? ` of ${total}` : ""}`;
  return (
    <div className="mb-1 flex flex-wrap items-center gap-3 px-1">
      <span className="text-body font-semibold text-lavender">{title}</span>
      {cut ? (
        <span className="text-body text-lol-text">More games load as you scroll</span>
      ) : (
        <>
          <span className="text-body tabular-nums text-lol-text">{sessionHours(session)}</span>
          <span className="text-body text-lol-text">
            {formatNumber(session.games)} {session.games === 1 ? "game" : "games"}
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <WinBar s={session} />
            <StatPills s={session} />
          </div>
        </>
      )}
    </div>
  );
}

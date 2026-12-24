import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { LiveEvent, LivePlayer } from "../../../shared/api";
import {
  DRAGON_LABELS,
  categoryOf,
  findPlayer,
  fmtClock,
  inhibLabel,
  streakLabel,
  teamOfBuilding,
  turretLabel,
  type EventCategory,
} from "../../lib/live";
import { FilterChip } from "../FilterChip";
import { MatchHeading } from "../MatchHeading";
import { Button } from "../ui/button";
import { Who } from "./shared";

const FILTERS: Array<{ id: EventCategory | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "kills", label: "Kills" },
  { id: "objectives", label: "Objectives" },
  { id: "structures", label: "Structures" },
  { id: "other", label: "Other" },
];

const OBJECTIVE_NAMES: Record<string, string> = {
  HeraldKill: "Rift Herald",
  BaronKill: "Baron Nashor",
  HordeKill: "Void Grubs",
  AtakhanKill: "Atakhan",
};

export function LiveEvents({
  events,
  eventsAvailable = true,
  players,
  allyTeam,
  mapNumber,
}: {
  mapNumber?: number;
  events: LiveEvent[];
  eventsAvailable?: boolean;
  players: LivePlayer[];
  allyTeam: string;
}) {
  // Howling Abyss and Arena have no dragons, barons or other objectives
  const objectives = mapNumber !== 12 && mapNumber !== 30;
  const [filter, setFilter] = useState<EventCategory | "all">("all");
  const list = useRef<HTMLDivElement>(null);
  const toLatest = () => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  };
  // The feed opens on the latest event
  useLayoutEffect(toLatest, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: events.length };
    for (const e of events) c[categoryOf(e)] = (c[categoryOf(e)] ?? 0) + 1;
    return c;
  }, [events]);

  const shown = useMemo(
    () => events.filter((e) => filter === "all" || categoryOf(e) === filter),
    [events, filter],
  );

  // Who did it: a champion with a team colour, or plain text for minions, monsters and turrets
  const actor = (name: string | null): ReactNode => {
    if (!name) return null;
    const p = findPlayer(players, name);
    if (p) return <Who player={p} fallback={name} ally={allyTeam ? p.team === allyTeam : null} />;
    return <span className="text-body italic text-lol-text">{prettyNeutral(name)}</span>;
  };
  const sideOfBuilding = (raw: string | null): string => {
    const team = teamOfBuilding(raw);
    if (!team) return "";
    return allyTeam ? (team === allyTeam ? "Your" : "Enemy") : team === "ORDER" ? "Blue" : "Red";
  };

  const describe = (e: LiveEvent): ReactNode => {
    switch (e.name) {
      case "GameStart":
        return <span>The game has started</span>;
      case "MinionsSpawning":
        return <span>Minions have spawned</span>;
      case "ChampionKill":
        return (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {actor(e.killer)}
            <span className="text-fg-subtle">slew</span>
            {actor(e.victim)}
            {e.assisters.length > 0 && (
              <span className="flex flex-wrap items-center gap-x-2 text-caption text-lol-text">
                with{" "}
                {e.assisters.map((a) => (
                  <span key={a}>{actor(a)}</span>
                ))}
              </span>
            )}
          </span>
        );
      case "FirstBlood":
        return (
          <span className="flex items-center gap-2">
            <b className="font-display text-lol-loss-text">First Blood</b>{" "}
            {actor(e.recipient ?? e.killer)}
          </span>
        );
      case "Multikill":
        return (
          <span className="flex items-center gap-2">
            {actor(e.killer)}
            <b className="font-display text-lol-crimson-bright">{streakLabel(e.killStreak)}</b>
          </span>
        );
      case "Ace":
        return (
          <span className="flex items-center gap-2">
            <b className="font-display text-lol-crimson-bright">ACE</b>
            {actor(e.acer)}
            <span className="text-lol-text">
              wiped out the{" "}
              {allyTeam
                ? e.acingTeam === allyTeam
                  ? "enemy team"
                  : "your team"
                : e.acingTeam === "ORDER"
                  ? "Red side"
                  : "Blue side"}
            </span>
          </span>
        );
      case "TurretKilled":
        return (
          <span className="flex flex-wrap items-center gap-x-2">
            {actor(e.killer)}
            <span className="text-fg-subtle">destroyed</span>
            <span className="text-body text-lol-text-bright">
              {sideOfBuilding(e.turret)} {turretLabel(e.turret)}
            </span>
          </span>
        );
      case "InhibKilled":
        return (
          <span className="flex flex-wrap items-center gap-x-2">
            {actor(e.killer)}
            <span className="text-fg-subtle">destroyed</span>
            <span className="text-body text-lol-text-bright">
              {sideOfBuilding(e.inhib)} {inhibLabel(e.inhib)}
            </span>
          </span>
        );
      case "InhibRespawningSoon":
      case "InhibRespawned":
        return (
          <span className="text-body text-lol-text-bright">
            {sideOfBuilding(e.inhib)} {inhibLabel(e.inhib)}{" "}
            {e.name === "InhibRespawned" ? "has respawned" : "respawns soon"}
          </span>
        );
      case "FirstBrick":
        return (
          <span className="flex items-center gap-2">
            <b className="font-display text-lol-assist">First Tower</b> {actor(e.killer)}
          </span>
        );
      case "DragonKill":
        return (
          <span className="flex flex-wrap items-center gap-x-2">
            {actor(e.killer)}
            <span className="text-fg-subtle">slew</span>
            <b className="font-display text-body text-lol-crimson-bright">
              {DRAGON_LABELS[e.dragonType ?? ""] ?? `${e.dragonType ?? ""} Dragon`}
            </b>
            {e.stolen && (
              <span className="rounded-tile bg-lol-loss/20 px-1.5 text-label font-bold text-lol-loss-text">
                Stolen
              </span>
            )}
          </span>
        );
      case "HeraldKill":
      case "BaronKill":
      case "HordeKill":
      case "AtakhanKill":
        return (
          <span className="flex flex-wrap items-center gap-x-2">
            {actor(e.killer)}
            <span className="text-fg-subtle">took</span>
            <b className="font-display text-body text-lol-crimson-bright">
              {OBJECTIVE_NAMES[e.name]}
            </b>
            {e.stolen && (
              <span className="rounded-tile bg-lol-loss/20 px-1.5 text-label font-bold text-lol-loss-text">
                Stolen
              </span>
            )}
          </span>
        );
      default:
        return (
          <span className="text-body text-lol-text">
            <b className="font-display text-lol-text-bright">{e.name}</b>
          </span>
        );
    }
  };

  // Which side the event favours decides the edge colour: your own kills and objectives read blue
  const edgeOf = (e: LiveEvent): string => {
    const who = findPlayer(players, e.killer ?? e.acer ?? e.recipient);
    if (!who || !allyTeam) return "border-lol-border";
    return who.team === allyTeam ? "border-lol-assist/70" : "border-lol-loss/70";
  };

  return (
    <section className="flex flex-col gap-3">
      <MatchHeading
        title="Event feed."
        note={eventsAvailable ? `${events.length} reported events` : "Event feed unavailable"}
      />
      <div className="rounded-card border border-lol-border bg-lol-card p-5">
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Event filters">
          {FILTERS.filter((f) => objectives || f.id !== "objectives").map((f) => (
            <FilterChip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label} <span className="font-mono">{counts[f.id] ?? 0}</span>
            </FilterChip>
          ))}
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            disabled={shown.length === 0}
            onClick={toLatest}
          >
            Jump to latest
          </Button>
        </div>

        <div
          ref={list}
          data-live-event-list
          tabIndex={0}
          aria-label="Match events, oldest to newest"
          className="scroll-themed max-h-[460px] overflow-y-auto [overflow-anchor:none]"
        >
          {shown.map((e) => (
            <EventRow key={`${e.id}-${e.name}`} event={e} edge={edgeOf(e)}>
              {describe(e)}
            </EventRow>
          ))}
          {shown.length === 0 && (
            <p className="py-5 text-body text-lol-text">
              {eventsAvailable
                ? "No reported events in this category."
                : "This sample did not include events."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function EventRow({
  event: e,
  edge,
  children,
}: {
  event: LiveEvent;
  edge: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className={`group border-t border-l ${edge} open:bg-card-active`}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="grid cursor-pointer list-none grid-cols-[52px_80px_minmax(0,1fr)_16px] items-center gap-2 px-2 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring hover:bg-card-hover [&::-webkit-details-marker]:hidden">
        <time className="font-mono text-caption text-lol-text">{fmtClock(e.time)}</time>
        <span className="text-caption capitalize text-lol-text">{categoryOf(e)}</span>
        <span className="min-w-0 wrap-anywhere text-body text-lol-text-bright">{children}</span>
        <ChevronRight className="size-4 text-lol-text group-open:rotate-90" aria-hidden="true" />
      </summary>
      {open && (
        <pre className="overflow-auto px-3 py-2 font-mono text-caption text-lol-text-bright">
          {JSON.stringify(e, null, 2)}
        </pre>
      )}
    </details>
  );
}

// "Minion_T200L1S1_..." and "SRU_Dragon_Fire" style names, shortened to something readable
function prettyNeutral(name: string): string {
  if (/^Minion/i.test(name)) return "a minion";
  if (/^Turret/i.test(name)) return "a turret";
  if (/^SRU_|^Sru_/i.test(name))
    return name
      .replace(/^SRU_/i, "")
      .replace(/\d+$/, "")
      .replace(/([a-z])([A-Z])/g, "$1 $2");
  return name;
}

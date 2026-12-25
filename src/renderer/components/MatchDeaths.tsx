import { useState } from "react";
import type { ChampionAbilities, DamageSplit, TimelineData } from "../../shared/api";
import {
  playerDeaths,
  sumDamage,
  topAttackers,
  totalDamage,
  type Death,
  type DeathSource,
} from "../../shared/deaths";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { formatDuration, formatNumber } from "../lib/format";
import type { parseParticipants } from "../lib/participants";
import ChampionIcon from "./ChampionIcon";
import { Panel } from "./Panel";
import { Title } from "./live/shared";

type Player = ReturnType<typeof parseParticipants>[number];
type Abilities = Record<number, ChampionAbilities>;

const TYPES = [
  { key: "physical", label: "Physical", color: "var(--theme-orange)" },
  { key: "magic", label: "Magic", color: "var(--theme-assist)" },
  { key: "true", label: "True", color: "var(--theme-text-bright)" },
] as const;

const percent = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);

function Bar({ split, className = "" }: { split: DamageSplit; className?: string }) {
  const total = totalDamage(split);
  return (
    <div
      className={`flex h-2 overflow-hidden rounded-full bg-black/40 ${className}`}
      title={TYPES.map((t) => `${t.label} ${formatNumber(split[t.key])}`).join(" · ")}
    >
      {TYPES.map((t) => (
        <div
          key={t.key}
          style={{ width: `${(split[t.key] / (total || 1)) * 100}%`, background: t.color }}
        />
      ))}
    </div>
  );
}

export function SplitRow({ label, split }: { label: string; split: DamageSplit }) {
  const total = totalDamage(split);
  return (
    <div>
      <div className="mb-1 flex flex-wrap justify-between gap-x-3 text-body">
        <span className="text-lol-text-bright">
          {label} · {formatNumber(total)}
        </span>
        <span className="flex gap-3 tabular-nums">
          {TYPES.map((t) => (
            <span key={t.key} style={{ color: t.color }}>
              {t.label} {percent(split[t.key], total)}%
            </span>
          ))}
        </span>
      </div>
      <Bar split={split} />
    </div>
  );
}

function SourceIcon({ source, name, url }: { source: DeathSource; name: string; url?: string }) {
  const [failed, setFailed] = useState(false);
  if (url && !failed)
    return (
      <img
        src={url}
        alt=""
        title={name}
        onError={() => setFailed(true)}
        className="size-8 shrink-0 rounded-tile"
      />
    );
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-tile bg-black/40 text-caption font-bold text-lol-text-bright">
      {source.kind === "Passive" ? "P" : source.kind.length === 1 ? source.kind : "·"}
    </span>
  );
}

// Elise, Nidalee, Jayce, Gnar: one letter covers two forms, so the ability name would be a guess
const TWO_FORMS = new Set([60, 76, 126, 150]);

function sourceInfo(source: DeathSource, player: Player | undefined, abilities: Abilities) {
  const { kind } = source;
  const ability =
    player &&
    (kind === "Passive" ||
      (!TWO_FORMS.has(player.championId) &&
        (kind === "Q" || kind === "W" || kind === "E" || kind === "R")))
      ? abilities[player.championId]?.[kind]
      : undefined;
  const label = ability ? (kind === "Passive" ? ability.name : `${kind} · ${ability.name}`) : kind;
  return { label, url: ability?.iconUrl };
}

function DeathRow({
  death,
  byId,
  abilities,
  gold,
}: {
  // Unspent gold at the last timeline frame before the death
  gold?: { ms: number; value: number };
  death: Death;
  byId: Map<number, Player>;
  abilities: Abilities;
}) {
  const champions = useChampionData();
  const killer = byId.get(death.killerId);
  const total = totalDamage(death);
  const biggest = death.sources.at(0);
  const top = biggest && sourceInfo(biggest, byId.get(biggest.attackerId), abilities);
  const attackers = [...new Set(death.sources.map((s) => s.attackerId))].map((id) => {
    const sources = death.sources.filter((s) => s.attackerId === id);
    return { id, sources, total: totalDamage(sumDamage(sources)) };
  });
  attackers.sort((a, b) => b.total - a.total);
  const icon = (id: number, size: number) => {
    const p = byId.get(id);
    return p ? (
      <span key={id} title={`${getChampionName(champions, p.championId)} · ${p.summonerName}`}>
        <ChampionIcon championId={p.championId} size={size} className="rounded-tile" />
      </span>
    ) : null;
  };

  return (
    <li>
      <details className="rounded-inner border border-line bg-black/25">
        <summary className="grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 @min-[720px]:grid-cols-[3rem_minmax(110px,1fr)_5rem_minmax(150px,3fr)_minmax(125px,3fr)]">
          <span className="w-12 font-mono text-body tabular-nums text-lol-text">
            {formatDuration(Math.round(death.ms / 1000))}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-1">
            {killer ? icon(death.killerId, 28) : <span className="text-body">Executed</span>}
            <span className="ml-1 flex gap-0.5 opacity-70">
              {death.assistIds.map((id) => icon(id, 20))}
            </span>
          </span>
          <span className="text-right text-body font-bold tabular-nums text-lol-text-bright">
            {formatNumber(total)}
          </span>
          <Bar split={death} className="col-span-2 @min-[720px]:col-span-1" />
          {biggest && top && (
            <span className="flex min-w-0 items-center gap-1.5 text-body">
              {icon(biggest.attackerId, 20)}
              <SourceIcon source={biggest} name={top.label} url={top.url} />
              <span className="truncate" title={top.label}>
                {top.label}
              </span>
              <span className="tabular-nums text-lol-text">
                {percent(totalDamage(biggest), total)}%
              </span>
            </span>
          )}
          {(death.dealt != null || gold) && (
            <span className="col-span-full text-caption tabular-nums text-lol-text">
              {[
                death.dealt != null && `Dealt before death ${formatNumber(death.dealt)}`,
                gold &&
                  `Unspent gold ${formatNumber(gold.value)} (at ${formatDuration(Math.round(gold.ms / 1000))})`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </summary>
        <div
          className={`grid grid-cols-1 gap-3 border-t border-lol-border/40 p-3 ${attackers.length > 1 ? "@min-[760px]:grid-cols-2" : ""} ${attackers.length > 2 ? "@min-[1250px]:grid-cols-3" : ""}`}
        >
          {attackers.map((attacker) => (
            <div key={attacker.id} className="min-w-0">
              <div className="mb-1 flex items-center gap-1.5 text-body text-lol-text-bright">
                {icon(attacker.id, 24)}
                <span className="truncate">
                  {byId.has(attacker.id)
                    ? getChampionName(champions, byId.get(attacker.id)!.championId)
                    : "Turrets, minions and other"}
                </span>
                <span className="ml-auto tabular-nums">{formatNumber(attacker.total)}</span>
              </div>
              <ul className="flex flex-col gap-1">
                {attacker.sources.map((source) => {
                  const info = sourceInfo(source, byId.get(attacker.id), abilities);
                  return (
                    <li key={source.kind} className="flex items-center gap-1.5 text-body">
                      <SourceIcon source={source} name={info.label} url={info.url} />
                      <span className="truncate" title={info.label}>
                        {info.label}
                      </span>
                      <Bar split={source} className="ml-auto w-[28%] min-w-16 max-w-80 shrink-0" />
                      <span className="w-12 shrink-0 text-right tabular-nums">
                        {formatNumber(totalDamage(source))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </li>
  );
}

// What hit the picked player before each death
export function MatchDeaths({
  data,
  players,
  player,
  bare,
}: {
  data: TimelineData;
  players: Player[];
  player: Player;
  // Without the panel and title, for a page that draws its own heading
  bare?: boolean;
}) {
  const champions = useChampionData();
  const ids = players.map((p) => p.championId);
  // Names and icons are extra: without them the rows show the ability letter
  const { data: abilities } = useIpc<Abilities>(
    () => window.api.getChampionAbilities(ids),
    [ids.join()],
  );
  const byId = new Map(players.map((p) => [p.participantId, p]));
  const deaths = playerDeaths(data.events, player.participantId);
  const goldBefore = (ms: number) => {
    const frame = data.frames.findLast(
      (f) => f.participant_id === player.participantId && f.timestamp_ms <= ms,
    );
    return frame?.pocket_gold != null
      ? { ms: frame.timestamp_ms, value: frame.pocket_gold }
      : undefined;
  };
  const whole = data.frames.findLast((f) => f.participant_id === player.participantId)?.taken;
  const beforeDeaths = sumDamage(deaths);
  // The game sometimes credits an ally with damage; in Arena the side is the subteam
  const side = (p: Player) => p.playerSubteamId || p.teamId;
  const attackers = topAttackers(deaths, players.length)
    .filter(({ attackerId }) => {
      const p = byId.get(attackerId);
      return p && side(p) !== side(player);
    })
    .slice(0, 3);

  const body = (
    <div className="@container flex flex-col gap-3">
      {whole && <SplitRow label="Damage taken, whole match" split={whole} />}
      {totalDamage(beforeDeaths) > 0 && (
        <SplitRow label="Damage before deaths" split={beforeDeaths} />
      )}
      {attackers.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-body">
          <span className="text-lol-text">Most damage before deaths</span>
          {attackers.map(({ attackerId, total }) => {
            const p = byId.get(attackerId);
            return p ? (
              <span key={attackerId} className="flex items-center gap-1.5">
                <ChampionIcon championId={p.championId} size={36} className="rounded-tile" />
                <span className="text-lol-text-bright">
                  {getChampionName(champions, p.championId)}
                </span>
                <span className="tabular-nums">{formatNumber(total)}</span>
              </span>
            ) : null;
          })}
        </div>
      )}
      {deaths.length === 0 ? (
        <p className="text-body text-lol-text">No deaths.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {deaths.map((death) => (
            <DeathRow
              key={death.ms}
              death={death}
              byId={byId}
              abilities={abilities ?? {}}
              gold={goldBefore(death.ms)}
            />
          ))}
        </ol>
      )}
    </div>
  );
  if (bare)
    return <div className="rounded-card border border-lol-border bg-lol-card p-4">{body}</div>;
  return (
    <Panel variant="tile">
      <Title aside={<span className="text-body text-lol-text">Click a death for details</span>}>
        Deaths ({deaths.length})
      </Title>
      {body}
    </Panel>
  );
}

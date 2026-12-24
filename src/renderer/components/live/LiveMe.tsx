import { useEffect, useState, type ReactNode } from "react";
import type {
  ChampionAbilities,
  LiveActivePlayer,
  LivePlayer,
  LiveStatRecord,
} from "../../../shared/api";
import { hasSavedStats } from "../../../shared/queues";
import { useActiveAccount } from "../../hooks/useActiveAccount";
import { useIpc, useScopedIpc } from "../../hooks/useIpc";
import { formatNumber } from "../../lib/format";
import { isZeroRow, kdaRatio, modeScope, newBests, statGroups } from "../../lib/live";
import ChampionIcon from "../ChampionIcon";
import { WinRate } from "./ClientState";
import { InventoryIcons } from "./LiveTeams";
import { Button } from "../ui/button";
import { Panel } from "../Panel";
import { Meter, RuneChip, StatIcon, useLiveResolvers } from "./shared";

const stat = (me: LiveActivePlayer, key: string) => {
  const value = me.stats[key];
  return typeof value === "number" ? value : null;
};
const display = (value: number | null | undefined) => (value == null ? "—" : formatNumber(value));

function SummaryStat({
  label,
  detail,
  children,
}: {
  label: string;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <dt className="text-body text-lol-text">{label}</dt>
      <dd className="whitespace-nowrap font-mono text-section font-semibold tabular-nums text-lol-text-bright">
        {children}
      </dd>
      {detail && <dd className="font-mono text-caption text-lol-text">{detail}</dd>}
    </div>
  );
}

function KillScore({
  kills,
  deaths,
  assists,
}: {
  kills: number | null;
  deaths: number | null;
  assists: number | null;
}) {
  return (
    <span className="block text-[clamp(24px,2.1vw,38px)] font-bold leading-none tracking-tight tabular-nums">
      {display(kills)}
      <span className="mx-1 text-fg-subtle">/</span>
      <span className="text-lol-loss-text">{display(deaths)}</span>
      <span className="mx-1 text-fg-subtle">/</span>
      <span className="text-lol-assist">{display(assists)}</span>
    </span>
  );
}

function Vitals({ me }: { me: LiveActivePlayer }) {
  const hp = stat(me, "currentHealth");
  const maxHp = stat(me, "maxHealth");
  const resource = stat(me, "resourceValue");
  const resourceMax = stat(me, "resourceMax");
  const type = String(me.stats.resourceType ?? "Resource");
  const resourceLabel = type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
  return (
    <div className="flex min-w-[145px] flex-1 flex-col gap-1">
      {hp !== null && maxHp !== null && maxHp > 0 ? (
        <Meter
          value={hp}
          max={maxHp}
          className="bg-lol-win"
          label={`HP ${display(hp)} / ${display(maxHp)}`}
        />
      ) : (
        <span className="text-caption text-lol-text">
          HP {display(hp)} / {display(maxHp)}
        </span>
      )}
      {resource !== null && resourceMax !== null && resourceMax > 0 ? (
        <Meter
          value={resource}
          max={resourceMax}
          className="bg-lol-assist"
          label={`${resourceLabel} ${display(resource)} / ${display(resourceMax)}`}
        />
      ) : (
        resourceMax !== 0 && (
          <span className="text-caption text-lol-text">
            {resourceLabel} {display(resource)} / {display(resourceMax)}
          </span>
        )
      )}
    </div>
  );
}

// Stats above every earlier game on this champion in this mode
function useNewBests(
  stats: LiveActivePlayer["stats"],
  peaks: Record<string, number>,
  championId: number | null,
  gameId: number | null,
  queueId: number | null,
) {
  const [earlier, setEarlier] = useState<LiveStatRecord[]>([]);
  useEffect(() => {
    setEarlier([]);
    // Without the queue there is no mode to compare within
    if (championId === null || queueId === null) return;
    let cancelled = false;
    window.api
      .getStatRecords({
        championId: championId,
        queueId: modeScope(queueId),
        excludeGameId: gameId ?? undefined,
      })
      .then((rows) => {
        if (!cancelled) setEarlier(rows);
      })
      .catch(() => {
        // Only the badge depends on it
      });
    return () => {
      cancelled = true;
    };
  }, [championId, gameId, queueId]);
  return newBests(stats, peaks, earlier);
}

// Saved games on this champion in this mode, all time
function ChampionRecord({
  championId,
  name,
  queueId,
}: {
  championId: number;
  name: string;
  queueId: number;
}) {
  const [account] = useActiveAccount();
  const queue = modeScope(queueId);
  const { data, error } = useScopedIpc(
    () => window.api.getChampionStats(undefined, queue, account || "all"),
    [account, queue],
  );
  const row = data?.find((c) => c.champion_id === championId);
  return (
    <p className="flex basis-full flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3 text-body text-lol-text">
      Your record on {name} in this mode
      {row ? (
        <WinRate wins={row.wins} games={row.games} queue={queue} />
      ) : (
        <span>{error ? "Could not read your saved games" : data ? "No saved games" : "—"}</span>
      )}
    </p>
  );
}

// Read from the client once per champion; nothing is shown when the client cannot answer
function Mastery({ championId }: { championId: number }) {
  const [account] = useActiveAccount();
  const { data } = useScopedIpc(
    () => window.api.getChampionMastery(championId),
    [championId, account],
  );
  if (!data) return null;
  return ` · Mastery ${data.level} · ${data.points.toLocaleString("en-US")} pts`;
}

export function LiveMeSummary({
  me,
  player,
  clockSec,
  teamKills,
  queueId,
  showCs,
}: {
  me: LiveActivePlayer | null;
  player: LivePlayer | undefined;
  clockSec: number;
  teamKills: number | null;
  queueId: number | null;
  showCs: boolean;
}) {
  const { championId } = useLiveResolvers();
  const id = player ? championId(player) : null;
  const score = (key: "kills" | "deaths" | "assists" | "creepScore") =>
    player?.missing?.includes(key) ? null : (player?.[key] ?? null);
  const k = score("kills");
  const d = score("deaths");
  const a = score("assists");
  const cs = score("creepScore");
  const minutes = clockSec / 60;

  return (
    <Panel variant="tile">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          {id !== null && (
            <ChampionIcon championId={id} size={54} className="shrink-0 rounded-tile" />
          )}
          <div>
            <h2 className="font-display text-section font-semibold text-lol-text-bright">
              {player?.championName || "Your champion"}
            </h2>
            <p className="text-caption text-lol-text">
              {me?.missing?.includes("level")
                ? "Lv —"
                : me
                  ? `Lv ${me.level}`
                  : "Waiting for active player data"}
              {id !== null && <Mastery championId={id} />}
            </p>
          </div>
        </div>
        {player && (
          <span className="ml-auto">
            <InventoryIcons player={player} size={38} />
          </span>
        )}
        {id !== null && queueId !== null && hasSavedStats(queueId) && (
          <ChampionRecord championId={id} name={player?.championName ?? ""} queueId={queueId} />
        )}
        <dl
          className={`grid basis-full ${showCs ? "grid-cols-[1.65fr_repeat(3,minmax(0,1fr))]" : "grid-cols-[1.65fr_repeat(2,minmax(0,1fr))]"} gap-x-2 gap-y-2 border-t border-line pt-3`}
        >
          <SummaryStat
            label="K/D/A"
            detail={
              k !== null && d !== null && a !== null
                ? `${kdaRatio(k, d, a).toFixed(2)} KDA`
                : undefined
            }
          >
            <KillScore kills={score("kills")} deaths={score("deaths")} assists={score("assists")} />
          </SummaryStat>
          {showCs && (
            <SummaryStat
              label="CS"
              detail={cs !== null && minutes > 0 ? `${(cs / minutes).toFixed(1)}/min` : undefined}
            >
              {display(cs)}
            </SummaryStat>
          )}
          <SummaryStat label="Kill part.">
            {k !== null && a !== null && teamKills
              ? `${Math.round(((k + a) / teamKills) * 100)}%`
              : "—"}
          </SummaryStat>
          {me && (
            <SummaryStat label="Unspent gold">
              {me.missing?.includes("currentGold") ? "—" : display(me.currentGold)}
            </SummaryStat>
          )}
        </dl>
        {me && <Vitals me={me} />}
      </div>
    </Panel>
  );
}

const MAX_RANK: Record<string, number> = { Q: 5, W: 5, E: 5, R: 3, Passive: 0 };

// The shard rows arrive as localisation keys ("perk_tooltip_StatModAdaptive"); this makes them readable.
function prettyShard(raw: string): string {
  const key = raw.replace(/^perk_tooltip_/i, "").replace(/^StatMod/i, "");
  const map: Record<string, string> = {
    Adaptive: "Adaptive Force",
    AttackSpeed: "Attack Speed",
    AbilityHaste: "Ability Haste",
    CDR: "Ability Haste",
    MagicResist: "Magic Resist",
    HealthScaling: "Scaling Health",
    HealthPlus: "Health",
    MovementSpeed: "Move Speed",
    Tenacity: "Tenacity and Slow Resist",
  };
  return map[key] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function AbilityTile({
  ability,
  staticName,
}: {
  ability: LiveActivePlayer["abilities"][number];
  staticName?: string;
}) {
  const name = ability.name || staticName;
  const max = MAX_RANK[ability.key] ?? 5;
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-card border border-lol-border/60 bg-black/25 px-0.5 py-2.5">
      <div className="flex flex-col items-start gap-1.5">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-tile font-display text-caption font-bold ${
            ability.key === "R"
              ? "bg-lol-crimson text-on-accent"
              : "bg-white/10 text-lol-text-bright"
          }`}
        >
          {ability.key === "Passive" ? "P" : ability.key}
        </span>
        <span
          className="w-full text-label font-semibold break-words text-lol-text-bright"
          title={name}
        >
          {name || "—"}
        </span>
      </div>
      {max > 0 && ability.rankKnown === false ? (
        <span className="text-caption text-lol-text">Rank unavailable</span>
      ) : max > 0 ? (
        <div className="flex gap-1" title={`Rank ${ability.level} of ${max}`}>
          {Array.from({ length: max }, (_, i) => (
            <i
              key={i}
              className={`h-1.5 flex-1 rounded-full ${
                i < ability.level
                  ? ability.key === "R"
                    ? "bg-lol-crimson"
                    : "bg-lol-win"
                  : "bg-white/10"
              }`}
            />
          ))}
        </div>
      ) : (
        <span className="text-label text-fg-subtle">Passive</span>
      )}
    </div>
  );
}

export function LiveMe({
  me,
  player,
  peaks,
  vision,
  gameId,
  queueId,
  note,
}: {
  gameId: number | null;
  queueId: number | null;
  note?: string;
  me: LiveActivePlayer;
  player: LivePlayer | undefined;
  vision: boolean;
  peaks: Record<string, number>;
}) {
  const { championId, runeData } = useLiveResolvers();
  const stats = me.stats;
  const champId = player ? championId(player) : null;
  const { data: abilities } = useIpc<Record<number, ChampionAbilities>>(
    () => window.api.getChampionAbilities(champId === null ? [] : [champId]),
    [champId],
    false,
  );
  const [showStats, setShowStats] = useState(false);
  const [showZeros, setShowZeros] = useState(false);
  const bests = useNewBests(stats, peaks, champId, gameId, queueId);
  const groups = showStats
    ? statGroups(stats, peaks).filter((group) => group.title !== "Other")
    : [];
  const shown = groups
    .map((group) => ({ ...group, rows: group.rows.filter((row) => showZeros || !isZeroRow(row)) }))
    .filter((group) => group.rows.length > 0);
  const zeros = groups.reduce((sum, group) => sum + group.rows.filter(isZeroRow).length, 0);

  return (
    <Panel variant="tile">
      <div className="flex flex-col gap-3">
        {vision && (
          <div className="text-body text-lol-text">
            <b className="font-mono text-title text-lol-text-bright">
              {display(player?.missing?.includes("wardScore") ? null : player?.wardScore)}
            </b>{" "}
            ward score
          </div>
        )}

        <div className="grid grid-cols-3 gap-1 @min-[440px]:grid-cols-5">
          {me.abilities.map((ability) => (
            <AbilityTile
              key={ability.key}
              ability={ability}
              staticName={champId === null ? undefined : abilities?.[champId]?.[ability.key]?.name}
            />
          ))}
        </div>

        {/* Some modes send no rune page at all; an empty box would only show a dash */}
        {(me.keystone || me.generalRunes.length > 0 || me.statRunes.length > 0) && (
          <div className="rounded-card border border-lol-border/60 bg-black/25 p-3">
            <div className="mb-2 font-display text-label font-bold text-lol-text">Runes</div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
              <div className="flex items-center gap-2.5">
                <RuneChip rune={me.keystone} size={44} />
                <div className="leading-tight">
                  <div className="font-display text-body font-semibold text-lol-text-bright">
                    {me.keystone?.name || "—"}
                  </div>
                  <div className="text-caption text-lol-text">
                    {[me.primaryTree?.name, me.secondaryTree?.name].filter(Boolean).join(" + ")}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {me.generalRunes
                  .filter((r) => r.id !== me.keystone?.id)
                  .map((r) => (
                    <RuneChip key={r.id} rune={r} size={28} />
                  ))}
              </div>
              {me.statRunes.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {me.statRunes.map((r, i) => (
                    <span
                      key={`${r.id}-${i}`}
                      className="rounded-tile border border-lol-border/60 bg-white/[0.05] px-2 py-0.5 text-caption text-lol-text-bright"
                    >
                      {runeData[r.id]?.name || prettyShard(r.name)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <Button
          size="sm"
          variant="outline"
          className="self-start"
          aria-expanded={showStats}
          data-full-stats={showStats || undefined}
          onClick={() => setShowStats(!showStats)}
        >
          {showStats ? "Hide full stats" : "Show full stats"}
          {!showStats &&
            bests.size > 0 &&
            ` · ${bests.size} new ${bests.size === 1 ? "best" : "bests"}`}
        </Button>

        {showStats && (
          <div className="grid min-w-0 grid-cols-1 content-start gap-2 @min-[330px]:grid-cols-2">
            {shown.map((group, i) => (
              // A lone last group takes the whole row instead of leaving a hole beside it
              <div
                key={group.title}
                className={`rounded-card border border-lol-border/60 bg-black/25 p-3${
                  i === shown.length - 1 && shown.length % 2 ? " @min-[330px]:col-span-2" : ""
                }`}
              >
                <div className="mb-2 font-display text-title font-semibold text-lol-text-bright">
                  {group.title}
                </div>
                <div className="flex flex-col">
                  {group.rows.map((row) => (
                    <div
                      key={row.label}
                      title={row.hint}
                      className="flex items-center justify-between gap-1 border-b border-lol-border/25 py-1 last:border-b-0"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-body text-lol-text">
                        <StatIcon iconKey={row.icon} label={row.label} />
                        {row.label}
                        {row.icon && bests.has(row.icon) && (
                          <span
                            className="rounded-tile bg-lol-gold px-1.5 text-label font-bold text-lol-dark"
                            title="Above every earlier game on this champion"
                          >
                            New best
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-baseline gap-2 text-right">
                        {row.peak && (
                          <span
                            className="text-caption text-fg-subtle"
                            title="Highest value observed while Live Game was collecting samples"
                          >
                            peak {row.peak}
                          </span>
                        )}
                        <b
                          className={`font-mono text-title font-semibold tabular-nums ${row.accent ?? "text-lol-text-bright"}`}
                        >
                          {row.value}
                        </b>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {zeros > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="justify-self-start @min-[330px]:col-span-2"
                aria-pressed={showZeros}
                onClick={() => setShowZeros(!showZeros)}
              >
                {showZeros ? "Hide zero stats" : `Show zero stats (${zeros})`}
              </Button>
            )}
          </div>
        )}
        {note && <p className="text-body text-lol-text">{note}</p>}
      </div>
    </Panel>
  );
}

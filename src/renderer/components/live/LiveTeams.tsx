import { useState } from "react";
import type { LivePlayer } from "../../../shared/api";
import { ChevronRight } from "lucide-react";
import { formatNumber } from "../../lib/format";
import { compact, kdaRatio, sideName, type TeamSummary } from "../../lib/live";
import ChampionIcon from "../ChampionIcon";
import ItemIcon from "../ItemIcon";
import { Panel } from "../Panel";
import { PANEL_HEADING, RuneChip, SIDE, SpellPair, useLiveResolvers } from "./shared";

const POSITION_LABEL: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "Bot",
  UTILITY: "Support",
};

type Metric = [
  label: string,
  ally: number | null,
  enemy: number | null,
  format?: (v: number) => string,
];

export function LiveTeamStrip({
  ally,
  enemy,
  map,
  eventsReported,
}: {
  ally: TeamSummary;
  enemy: TeamSummary;
  map: number;
  eventsReported: boolean;
}) {
  const metrics: Metric[] = [
    ["Kills", ally.kills, enemy.kills],
    ["Alive", ally.alive, enemy.alive],
    ["Item value", ally.itemValue, enemy.itemValue, compact],
    ["Assists", ally.assists, enemy.assists],
    ["Average level", ally.avgLevel, enemy.avgLevel, (v) => v.toFixed(1)],
  ];
  // Howling Abyss: the reported creep score is rounded to tens and says little
  if (map !== 12) metrics.splice(3, 0, ["CS", ally.cs, enemy.cs]);
  if (map === 11 || map === 12) {
    metrics.push(
      ["Turrets", eventsReported ? ally.turrets : null, eventsReported ? enemy.turrets : null],
      [
        "Inhibitors",
        eventsReported ? ally.inhibitors : null,
        eventsReported ? enemy.inhibitors : null,
      ],
    );
  }
  if (map === 11) {
    metrics.push(
      ["Dragons", eventsReported ? ally.dragons : null, eventsReported ? enemy.dragons : null],
      ["Barons", eventsReported ? ally.barons : null, eventsReported ? enemy.barons : null],
      ["Rift Heralds", eventsReported ? ally.heralds : null, eventsReported ? enemy.heralds : null],
      ["Void Grubs", eventsReported ? ally.grubs : null, eventsReported ? enemy.grubs : null],
    );
  }
  return (
    <Panel variant="tile">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className={`${PANEL_HEADING} !text-section`}>Team comparison</h2>
        <p className="text-caption text-lol-text">
          Scoreboard · structures and objectives from available events
        </p>
      </div>
      <div className="grid gap-x-6 @min-[420px]:grid-cols-2 @min-[680px]:grid-cols-3">
        {metrics.map(([label, left, right, format = String]) => {
          const valueSize = "text-title";
          return (
            <div
              key={label}
              className={`grid grid-cols-[1fr_auto_1fr] items-baseline gap-2 self-end border-t border-line py-1 text-body ${map === 12 && label === "Inhibitors" ? "@min-[420px]:col-start-1 @min-[680px]:col-start-auto" : ""}`}
            >
              <span
                className={`text-right font-semibold tabular-nums ${valueSize} ${SIDE.ally.text}`}
                aria-label={`Your team: ${left ?? "unavailable"}`}
              >
                {left === null ? "—" : format(left)}
              </span>
              <span className="text-lol-text">{label}</span>
              <span
                className={`font-semibold tabular-nums ${valueSize} ${SIDE.enemy.text}`}
                aria-label={`Enemy team: ${right ?? "unavailable"}`}
              >
                {right === null ? "—" : format(right)}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function InventoryIcons({
  player,
  size = 30,
  tight = false,
}: {
  player: LivePlayer;
  size?: number;
  tight?: boolean;
}) {
  if (player.missing?.includes("items")) return <span aria-label="Inventory unavailable">—</span>;
  if (!player.items.length) return <span className="text-caption text-lol-text">Empty</span>;
  return (
    <span className={`inline-flex flex-wrap items-center ${tight ? "gap-0.5" : "gap-1"}`}>
      {player.items.map((item) => (
        <span
          key={`${item.slot}-${item.id}`}
          className="relative inline-flex"
          title={`${item.name || `Item ${item.id}`}${item.count > 1 ? ` ×${item.count}` : ""}`}
        >
          <ItemIcon itemId={item.id} size={size} />
          {item.count > 1 && (
            <span className="absolute right-0 bottom-0 bg-lol-card px-0.5 font-mono text-label text-lol-text-bright">
              {item.count}
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

// The last column fits seven item icons and their value on one line
const cols = (cs: boolean) =>
  `grid ${cs ? "grid-cols-[minmax(95px,1fr)_64px_30px_minmax(0,284px)]" : "grid-cols-[minmax(95px,1fr)_64px_minmax(0,284px)]"} items-center gap-2 px-3`;

function PlayerRow({
  player: p,
  clockSec,
  teamKills,
  vision,
  cs,
}: {
  player: LivePlayer;
  clockSec: number;
  teamKills: number | null;
  vision: boolean;
  cs: boolean;
}) {
  const { championId } = useLiveResolvers();
  const [open, setOpen] = useState(false);
  const id = championId(p);
  const name = p.gameName || p.summonerName || p.championName || "Unidentified player";
  const missing = (key: string) => p.missing?.includes(key);
  const score = (key: "kills" | "deaths" | "assists" | "creepScore" | "wardScore" | "level") =>
    missing(key) ? "—" : p[key];
  const minutes = clockSec / 60;
  const canRate = minutes > 0;
  const hasKda = !["kills", "deaths", "assists"].some(missing);
  const canComputeParticipation =
    !missing("kills") && !missing("assists") && teamKills !== null && teamKills > 0;

  return (
    <details
      className={`group border-t border-lol-border open:bg-card-active ${p.isMe ? "bg-lol-crimson/10" : ""}`}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary
        className={`${cols(cs)} cursor-pointer list-none py-1.5 text-body focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring hover:bg-card-hover [&::-webkit-details-marker]:hidden`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <ChevronRight
            className="size-3 shrink-0 text-lol-text group-open:rotate-90"
            aria-hidden="true"
          />
          {/* The countdown sits on the portrait, so a death does not make the row taller */}
          <span
            className="relative inline-flex shrink-0"
            title={
              !p.isDead
                ? undefined
                : missing("respawnTimer")
                  ? "Dead"
                  : `Respawns in ${Math.ceil(p.respawnTimer)}s`
            }
          >
            {id !== null && (
              <ChampionIcon
                championId={id}
                size={46}
                className={p.isDead ? "rounded-tile opacity-40 grayscale" : "rounded-tile"}
              />
            )}
            {p.isDead && (
              <b className="keep-white absolute inset-0 flex items-center justify-center font-display text-caption text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]">
                {missing("respawnTimer") ? "Dead" : Math.ceil(p.respawnTimer)}
              </b>
            )}
          </span>
          {(p.spellOne.name || p.spellTwo.name || p.keystone) && (
            <span className="flex shrink-0 items-center gap-0.5">
              {(p.spellOne.name || p.spellTwo.name) && <SpellPair player={p} stacked />}
              <RuneChip rune={p.keystone} size={16} />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span
              className="block truncate font-semibold text-lol-text-bright"
              title={p.riotId || name}
            >
              {name}
            </span>
            <span className="block truncate text-caption text-lol-text" title={p.championName}>
              {p.championName || "Unknown"} · Lv {score("level")}
              {p.isMe && " · You"}
            </span>
          </span>
        </span>
        <span className="text-right font-mono text-body font-semibold text-lol-text-bright">
          {score("kills")}/{score("deaths")}/{score("assists")}
        </span>
        {cs && (
          <span className="text-right font-mono text-body font-semibold text-lol-text-bright">
            {score("creepScore")}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <InventoryIcons player={p} tight />
          <span className="font-mono text-body text-lol-text-bright">
            {missing("itemValue") ? "—" : compact(p.itemValue)}
          </span>
        </span>
      </summary>
      {open && (
        <div className="space-y-2 px-3 pt-1 pb-3 text-body text-lol-text">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <strong className="break-all font-medium text-lol-text-bright">
              {p.riotId || name}
            </strong>
            {p.position && <span>{POSITION_LABEL[p.position] ?? p.position}</span>}
            {p.isBot && <span>Bot</span>}
            {p.skinName && p.skinId > 0 && <span>{p.skinName}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span title="(Kills + assists) ÷ max(1, deaths)">
              KDA {hasKda ? kdaRatio(p.kills, p.deaths, p.assists).toFixed(2) : "—"}
            </span>
            <span title="(Kills + assists) ÷ team kills">
              Kill participation{" "}
              {canComputeParticipation
                ? `${Math.round(((p.kills + p.assists) / teamKills) * 100)}%`
                : "—"}
            </span>
            {cs && (
              <span>
                CS/min{" "}
                {canRate && !missing("creepScore") ? (p.creepScore / minutes).toFixed(1) : "—"}
              </span>
            )}
            {vision && <span>Ward score {score("wardScore")}</span>}
            <span title="Shop price × quantity of current items, divided by game minutes">
              Item value/min{" "}
              {canRate && !missing("itemValue") ? formatNumber(p.itemValue / minutes) : "—"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SpellPair player={p} />
            <span>
              {[p.spellOne.name, p.spellTwo.name].filter(Boolean).join(" · ") ||
                "Spells unavailable"}
            </span>
            <RuneChip rune={p.keystone} size={20} />
            <RuneChip rune={p.secondaryTree} size={18} />
            <span>
              {[p.keystone?.name, p.primaryTree?.name, p.secondaryTree?.name]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          {!!p.items.length && (
            <ul className="space-y-1">
              {p.items.map((item) => (
                <li key={`${item.slot}-${item.id}`}>
                  Slot {item.missing?.includes("slot") ? "—" : item.slot + 1} ·{" "}
                  {item.name || `Item ${item.id}`} ×
                  {item.missing?.includes("count") ? "—" : item.count}
                  {!item.missing?.includes("price") && ` · ${formatNumber(item.price)} gold each`}
                  {item.canUse
                    ? " · Ready to use"
                    : item.consumable && !item.missing?.includes("canUse")
                      ? " · Unavailable to use"
                      : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </details>
  );
}

export function LiveTeamTable({
  team,
  ally,
  clockSec,
  vision,
  cs,
}: {
  team: TeamSummary;
  ally: boolean | null;
  clockSec: number;
  vision: boolean;
  cs: boolean;
}) {
  const name = sideName(team.team);
  const title = ally === null ? name : ally ? "Your team" : "Enemy team";
  const tone = ally === null ? "text-lol-text-bright" : ally ? SIDE.ally.text : SIDE.enemy.text;

  return (
    <Panel variant="tile" className="!p-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2">
        <h2 className={`font-display text-section font-semibold ${tone}`}>
          {title}
          {ally !== null && (
            <span className="ml-2 font-sans text-caption font-normal text-lol-text">{name}</span>
          )}
        </h2>
        <div className="font-mono text-body text-lol-text">
          K/D/A {team.kills ?? "—"}/{team.deaths ?? "—"}/{team.assists ?? "—"}{" "}
          {cs && ` · CS ${team.cs ?? "—"}`} · Items{" "}
          {team.itemValue === null ? "—" : compact(team.itemValue)}
        </div>
      </div>
      <div className={`${cols(cs)} border-t border-lol-border py-1 text-label text-lol-text`}>
        <span>Player</span>
        <span className="text-right">K / D / A</span>
        {cs && <span className="text-right">CS</span>}
        <span>Inventory / Value</span>
      </div>
      {team.players.map((player, index) => (
        <PlayerRow
          key={player.puuid || player.riotId || `${player.summonerName}-${index}`}
          player={player}
          clockSec={clockSec}
          teamKills={team.kills}
          vision={vision}
          cs={cs}
        />
      ))}
    </Panel>
  );
}

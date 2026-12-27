import type { ParsedParticipant } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { formatNumber, kdaRatio } from "../lib/format";
import { scoreOf, sidesOf, sum, teamOf } from "../lib/matchPlayers";
import { scorePillClass } from "../lib/quality";
import AugmentIcon from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import ItemIcon from "./ItemIcon";

// The board can be narrower on a wide window when the analysis is beside it.
const BASE =
  "grid-cols-[minmax(144px,1.5fr)_48px_112px_48px_repeat(3,minmax(68px,1fr))_46px_minmax(68px,1fr)_36px]";
const ITEMS =
  "@min-[990px]:grid-cols-[minmax(134px,1.5fr)_46px_112px_44px_repeat(3,minmax(65px,1fr))_46px_minmax(65px,1fr)_36px_120px] @min-[1360px]:grid-cols-[minmax(160px,1.5fr)_56px_118px_52px_repeat(3,minmax(80px,1fr))_50px_minmax(80px,1fr)_42px_262px]";
const AUGMENTS =
  "@min-[990px]:grid-cols-[minmax(134px,1.5fr)_46px_112px_44px_repeat(3,minmax(65px,1fr))_46px_minmax(65px,1fr)_36px_120px_64px] @min-[1360px]:grid-cols-[minmax(160px,1.5fr)_56px_118px_52px_repeat(3,minmax(80px,1fr))_50px_minmax(80px,1fr)_42px_262px_148px]";

type Totals = { damage: number; taken: number; heal: number; cc: number; gold: number };
type Column = { key: keyof Totals; label: string };

const BARS: Column[] = [
  { key: "damage", label: "Damage" },
  { key: "taken", label: "Taken" },
  { key: "heal", label: "Healing" },
];

// Share of the team's kills the player was in on: green when they were everywhere, dim when not
const kpTone = (kp: number) =>
  kp >= 70 ? "text-lol-win" : kp >= 50 ? "text-lol-text-bright" : "text-lol-text";

// A number with a bar under it, scaled to the biggest in the lobby, in the team's colour;
// the best one is gold
function Num({
  value,
  max,
  best,
  bar,
}: {
  value: number;
  max: number;
  best: boolean;
  bar: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span
        className={`text-right text-title tabular-nums ${best ? "font-bold text-lol-gold-light" : "font-medium text-lol-text-bright"}`}
      >
        {formatNumber(value)}
      </span>
      <span className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        <span
          className={`grow-x block h-full origin-left rounded-item ${best ? "bg-lol-gold" : bar}`}
          style={{ width: `${max > 0 ? Math.max(4, (value / max) * 100) : 0}%` }}
        />
      </span>
    </div>
  );
}

export function MatchTable({
  players,
  home,
  focus,
  onFocus,
  patch,
  showAugments,
  labels,
  remake,
}: {
  players: ParsedParticipant[];
  home: ParsedParticipant | undefined;
  focus: ParsedParticipant;
  onFocus: (participantId: number) => void;
  patch: string | null | undefined;
  showAugments: boolean;
  // Caption per team, home first
  labels: string[];
  remake: boolean;
}) {
  const champData = useChampionData();
  const columns = `${BASE} ${showAugments ? AUGMENTS : ITEMS} gap-x-1.5 @min-[1150px]:gap-x-3`;
  const tail = "@max-[990px]:hidden";
  const sides = sidesOf(players, home);
  const rows = players.map((p) => ({
    p,
    kp: (() => {
      const kills = sum(
        players.filter((o) => teamOf(o) === teamOf(p)),
        (o) => o.kills,
      );
      return kills > 0 ? Math.round(((p.kills + p.assists) / kills) * 100) : 0;
    })(),
    t: {
      damage: p.totalDamageDealtToChampions,
      taken: p.totalDamageTaken,
      heal: p.totalHeal,
      cc: Math.round(p.timeCcOthers ?? 0),
      gold: p.goldEarned,
    } satisfies Totals,
  }));
  const max = (k: keyof Totals) => Math.max(0, ...rows.map((r) => r.t[k]));
  const cell = "text-caption font-semibold text-lol-text";

  return (
    <div className="@container overflow-x-auto rounded-card border border-lol-border bg-lol-card">
      <div className="min-w-[800px] @max-[1150px]:[&_.text-title]:text-body">
        {sides.map((side, i) => {
          const team = rows.filter((r) => teamOf(r.p) === side);
          const won = team.some((r) => r.p.win);
          const bar = i === 0 ? "bg-lol-assist" : "bg-lol-loss";
          const total = (k: keyof Totals) => sum(team, (r) => r.t[k]);
          const kills = sum(team, (r) => r.p.kills);
          const deaths = sum(team, (r) => r.p.deaths);
          const assists = sum(team, (r) => r.p.assists);
          return (
            <div key={side} className={i > 0 ? "border-t-2 border-lol-border" : ""}>
              <div className="flex items-center gap-2.5 px-4 pt-4 text-body font-bold">
                <span className={`size-2.5 rounded-full ${bar}`} />
                <span className="text-lol-text-bright">{labels[i] ?? `Team ${i + 1}`}</span>
                {!remake && (
                  <span className={won ? "text-lol-win" : "text-lol-loss-text"}>
                    {won ? "Victory" : "Defeat"}
                  </span>
                )}
              </div>
              <div className={`grid ${columns} items-center px-4 py-3`}>
                <span className={cell}>Player</span>
                <span className={`${cell} text-center`}>Rating</span>
                <span className={`${cell} text-right`}>KDA</span>
                <span title="Kill participation" className={`${cell} text-right`}>
                  KP
                </span>
                {BARS.map((c) => (
                  <span key={c.key} className={`${cell} text-right`}>
                    {c.label}
                  </span>
                ))}
                <span className={`${cell} text-right`}>CC</span>
                <span className={`${cell} text-right`}>Gold</span>
                <span className={`${cell} text-right`}>CS</span>
                <span className={`${cell} text-right ${tail}`}>Items</span>
                {showAugments && <span className={`${cell} text-right ${tail}`}>Augments</span>}
              </div>
              {team.map(({ p, kp, t }) => {
                const score = scoreOf(p);
                const best = (k: keyof Totals) => t[k] > 0 && t[k] === max(k);
                return (
                  <div
                    key={p.participantId}
                    role="button"
                    tabIndex={0}
                    aria-pressed={p.participantId === focus.participantId}
                    onKeyDown={(event) => {
                      if (
                        event.target === event.currentTarget &&
                        (event.key === "Enter" || event.key === " ")
                      ) {
                        event.preventDefault();
                        onFocus(p.participantId);
                      }
                    }}
                    onClick={() => onFocus(p.participantId)}
                    className={`grid ${columns} min-h-16 gap-y-1 py-2 cursor-pointer items-center border-t border-lol-border/50 px-4 transition-colors hover:bg-lol-card-hover ${
                      p.participantId === focus.participantId ? "bg-card-active" : ""
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <ChampionIcon
                        championId={p.championId}
                        size={52}
                        className="size-13 shrink-0 rounded-tile"
                      />
                      <div className="min-w-0 leading-tight">
                        <div
                          className="truncate text-title font-semibold text-lol-text-bright"
                          title={p.summonerName}
                        >
                          {p.summonerName}
                        </div>
                        <div
                          className="truncate text-body text-lol-text"
                          title={getChampionName(champData, p.championId)}
                        >
                          {getChampionName(champData, p.championId)}
                        </div>
                      </div>
                    </div>
                    <div className="text-center">
                      {score != null && (
                        <span
                          className={`inline-block min-w-10 rounded-tile px-2 py-1 font-display text-title font-bold tabular-nums ${scorePillClass(score)}`}
                        >
                          {score.toFixed(0)}
                        </span>
                      )}
                    </div>
                    <div className="text-right leading-tight whitespace-nowrap tabular-nums">
                      <div className="text-title font-semibold">
                        <span className="text-lol-win">{p.kills}</span>
                        <span className="text-lol-text"> / </span>
                        <span className="text-lol-loss-text">{p.deaths}</span>
                        <span className="text-lol-text"> / </span>
                        <span className="text-lol-assist">{p.assists}</span>
                      </div>
                      <div className="text-caption text-lol-text">
                        {kdaRatio(p.kills, p.deaths, p.assists)} KDA
                      </div>
                    </div>
                    <div
                      className={`text-right text-title font-semibold tabular-nums ${kpTone(kp)}`}
                    >
                      {kp}%
                    </div>
                    {BARS.map((c) => (
                      <Num
                        key={c.key}
                        value={t[c.key]}
                        max={max(c.key)}
                        best={best(c.key)}
                        bar={bar}
                      />
                    ))}
                    <div className="text-right text-title tabular-nums text-lol-text-bright">
                      {t.cc}s
                    </div>
                    <Num value={t.gold} max={max("gold")} best={best("gold")} bar={bar} />
                    <div className="text-right text-title tabular-nums text-lol-text-bright">
                      {p.cs || "—"}
                    </div>
                    <div
                      aria-label="Items"
                      className="flex justify-end gap-1 @max-[990px]:col-span-3 @max-[990px]:justify-start @min-[990px]:@max-[1360px]:flex-wrap @min-[990px]:@max-[1360px]:[zoom:0.8]"
                    >
                      {Array.from({ length: 7 }, (_, slot) => p.items[slot] ?? 0).map((id, slot) =>
                        id > 0 ? (
                          <ItemIcon key={slot} itemId={id} size={34} patch={patch} />
                        ) : (
                          <span key={slot} className="size-[34px] rounded-tile bg-white/[0.05]" />
                        ),
                      )}
                    </div>
                    {showAugments && (
                      <div
                        aria-label="Augments"
                        className="flex justify-end gap-1 @max-[990px]:col-span-4 @max-[990px]:justify-start @min-[990px]:@max-[1360px]:flex-wrap @min-[990px]:@max-[1360px]:[zoom:0.8]"
                      >
                        {p.augments.slice(0, 4).map((id) => (
                          <AugmentIcon key={id} augmentId={id} size={34} patch={patch} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <div
                className={`grid ${columns} items-center border-t border-lol-border/50 bg-white/[0.03] px-4 py-3 text-title font-semibold tabular-nums text-lol-text-bright`}
              >
                <span className="text-body text-lol-text">Team total</span>
                <span />
                <span className="text-right whitespace-nowrap">
                  <span className="text-lol-win">{kills}</span>
                  <span className="text-lol-text"> / </span>
                  <span className="text-lol-loss-text">{deaths}</span>
                  <span className="text-lol-text"> / </span>
                  <span className="text-lol-assist">{assists}</span>
                </span>
                <span />
                {BARS.map((c) => (
                  <span key={c.key} className="text-right">
                    {formatNumber(total(c.key))}
                  </span>
                ))}
                <span className="text-right">{total("cc")}s</span>
                <span className="text-right">{formatNumber(total("gold"))}</span>
                <span className="text-right">{sum(team, (r) => r.p.cs)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

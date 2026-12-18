import type { ParsedParticipant } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { formatNumber, kdaRatio } from "../lib/format";
import { scoreOf, sidesOf, sum, teamOf } from "../lib/matchPlayers";
import { scorePillClass } from "../lib/quality";
import AugmentIcon from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import ItemIcon from "./ItemIcon";

// Full class names, so Tailwind can see them. The narrow set drops items and augments: the page
// puts the table beside the views on a wide window, where those two live in the Build view.
const FIXED =
  "grid-cols-[minmax(180px,1.5fr)_60px_104px_56px_repeat(3,minmax(96px,1fr))_56px_minmax(96px,1fr)_46px_206px]";
const FIXED_AUGMENTS =
  "grid-cols-[minmax(180px,1.5fr)_60px_104px_56px_repeat(3,minmax(96px,1fr))_56px_minmax(96px,1fr)_46px_206px_116px]";
const SIDE =
  "min-[1800px]:grid-cols-[minmax(160px,1.4fr)_56px_96px_50px_repeat(3,minmax(84px,1fr))_50px_minmax(84px,1fr)_40px] min-[1800px]:gap-x-3";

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
          className={`grow-x block h-full origin-left rounded-full ${best ? "bg-lol-gold" : bar}`}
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
  sideBySide,
}: {
  players: ParsedParticipant[];
  home: ParsedParticipant | undefined;
  focus: ParsedParticipant;
  onFocus: (participantId: number) => void;
  patch: string | null | undefined;
  showAugments: boolean;
  // Caption per team, home first
  labels: string[];
  // The page shows the views beside this table on a wide window: leave out items and augments
  sideBySide?: boolean;
}) {
  const champData = useChampionData();
  const columns = `${showAugments ? FIXED_AUGMENTS : FIXED} ${sideBySide ? SIDE : ""}`;
  // Items and augments are the last cells of a row
  const tail = sideBySide ? "min-[1800px]:hidden" : "";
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
  const cell = "text-caption font-semibold uppercase tracking-wider text-lol-text";

  return (
    <div className="overflow-x-auto rounded-card border border-lol-border bg-lol-card">
      <div className={sideBySide ? "min-w-[1360px] min-[1800px]:min-w-0" : "min-w-[1360px]"}>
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
              <div className="flex items-center gap-2.5 px-4 pt-4 text-body font-bold uppercase tracking-widest">
                <span className={`size-2.5 rounded-full ${bar}`} />
                <span className="text-lol-text-bright">{labels[i] ?? `Team ${i + 1}`}</span>
                <span className={won ? "text-lol-win" : "text-lol-loss-text"}>
                  {won ? "Victory" : "Defeat"}
                </span>
              </div>
              <div className={`grid ${columns} items-center gap-x-3 px-4 py-3`}>
                <span className={cell}>Player</span>
                <span className={`${cell} text-center`}>Rating</span>
                <span className={`${cell} text-right`}>KDA</span>
                <span className={`${cell} text-right`}>In on</span>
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
                    onClick={() => onFocus(p.participantId)}
                    className={`grid ${columns} h-[64px] cursor-pointer items-center gap-x-3 border-t border-lol-border/50 px-4 transition-colors hover:bg-lol-card-hover ${
                      p.participantId === focus.participantId ? "bg-card-active" : ""
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <ChampionIcon
                        championId={p.championId}
                        size={44}
                        className="size-11 shrink-0 rounded-tile"
                      />
                      <div className="min-w-0 leading-tight">
                        <div
                          className="truncate text-title font-semibold text-lol-text-bright"
                          title={p.summonerName}
                        >
                          {p.summonerName}
                        </div>
                        <div className="truncate text-body text-lol-text">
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
                    <div className="text-right leading-tight tabular-nums">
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
                    <div className={`flex justify-end gap-1 ${tail}`}>
                      {Array.from({ length: 7 }, (_, slot) => p.items[slot] ?? 0).map((id, slot) =>
                        id > 0 ? (
                          <ItemIcon key={slot} itemId={id} size={26} patch={patch} />
                        ) : (
                          <span key={slot} className="size-[26px] rounded-tile bg-white/[0.05]" />
                        ),
                      )}
                    </div>
                    {showAugments && (
                      <div className={`flex justify-end gap-1 ${tail}`}>
                        {p.augments.slice(0, 4).map((id) => (
                          <AugmentIcon key={id} augmentId={id} size={26} patch={patch} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <div
                className={`grid ${columns} items-center gap-x-3 border-t border-lol-border/50 bg-white/[0.03] px-4 py-3 text-title font-semibold tabular-nums text-lol-text-bright`}
              >
                <span className="text-body uppercase tracking-wider text-lol-text">Team total</span>
                <span />
                <span className="text-right">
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

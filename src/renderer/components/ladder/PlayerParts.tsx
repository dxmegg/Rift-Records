import type { LadderPlayer } from "../../../shared/ladder";
import { formatNumber, formatPlain, formatTimeAgo } from "../../lib/format";
import { getChampionName } from "../../hooks/useChampions";
import type { ChampionData } from "../../lib/types";
import ChampionIcon from "../ChampionIcon";
import { Hint } from "../Hint";
import SummonerIcon from "../SummonerIcon";
import { Progress } from "../ui/progress";

// Every field used here is optional: an older server does not send it, so its element is hidden

const DIVISIONS = ["I", "II", "III", "IV"];

export function PlayerAvatar({
  player: p,
  champions,
}: {
  player: LadderPlayer;
  champions: ChampionData;
}) {
  return (
    <span className="relative shrink-0">
      <SummonerIcon iconId={p.profileIcon} size={36} />
      {p.championId !== undefined && p.championId > 0 && (
        <span className="absolute -right-1.5 -bottom-1">
          <Hint text={`Most played: ${getChampionName(champions, p.championId)}`}>
            <ChampionIcon championId={p.championId} size={18} className="ring-2 ring-lol-card" />
          </Hint>
        </span>
      )}
    </span>
  );
}

export function RankLine({ player: { rank, valor, streak } }: { player: LadderPlayer }) {
  // The top tiers have no divisions, so they have nothing to fill
  const progress = rank?.division && valor !== undefined ? Math.max(0, valor) % 100 : null;
  if (!rank && !streak) return null;
  return (
    <span className="flex items-center gap-2 text-caption">
      {rank && (
        <span className="font-semibold text-lol-text-bright">
          {rank.tier}
          {rank.division ? ` ${DIVISIONS[rank.division - 1]}` : ""}
        </span>
      )}
      {progress !== null && (
        <Hint text={`${progress} of 100 RV to the next division`}>
          <span className="flex items-center gap-1.5">
            <Progress
              value={progress}
              aria-label="Progress to the next division"
              className="h-1.5 w-16 bg-line"
              indicatorClassName="bg-lavender"
            />
            <span className="text-fg-subtle">{progress}/100</span>
          </span>
        </Hint>
      )}
      {streak !== undefined && streak !== 0 && (
        <span className={`font-semibold ${streak > 0 ? "text-positive" : "text-negative"}`}>
          {Math.abs(streak)}
          {streak > 0 ? "W" : "L"} streak
        </span>
      )}
    </span>
  );
}

export function RecentLine({ player: { recent, lastGameMs } }: { player: LadderPlayer }) {
  if (!recent?.length && !lastGameMs) return null;
  return (
    <span className="flex items-center gap-2 text-caption text-fg-subtle">
      {recent && recent.length > 0 && (
        <span className="flex">
          {/* The server sends newest first; the row reads oldest to newest */}
          {recent.toReversed().map((game, i) => (
            <Hint
              key={i}
              text={`${game.win ? "Win" : "Loss"} · ${game.rv > 0 ? "+" : ""}${formatNumber(game.rv)} RV`}
            >
              <span className="block p-px">
                <span
                  className={`block size-2.5 rounded-[2px] ${game.win ? "bg-positive" : "bg-negative"}`}
                />
              </span>
            </Hint>
          ))}
        </span>
      )}
      {lastGameMs ? <span>Last game {formatTimeAgo(lastGameMs)}</span> : null}
    </span>
  );
}

export function RvScore({ player: { score, breakdown: b } }: { player: LadderPlayer }) {
  if (!b) return formatNumber(score);
  // The same five groups as the website's tooltip
  const groups: [string, number][] = [
    ["Wins", b.win],
    ["Fighting (KDA + KP)", b.kda + b.kp],
    ["Damage", b.damage],
    ["Frontline, support, CC", b.frontline + b.support + b.cc],
    ["Turrets + multikills", b.turrets + b.multikills],
  ];
  // An older server sends no bonuses
  for (const [name, value] of [
    ["MVP / ACE", b.mvp],
    ["No deaths", b.deathless],
    ["Win streak", b.streak],
  ] as const) {
    if (value !== undefined) groups.push([name, value]);
  }
  return (
    <Hint
      text={
        <span className="block w-52 font-normal tabular-nums">
          <span className="mb-1 block text-lol-text">Average match points per game</span>
          {groups.map(([name, value]) => (
            <span key={name} className="flex justify-between gap-3">
              <span>{name}</span>
              <span>{formatPlain(value, 1)}</span>
            </span>
          ))}
        </span>
      }
    >
      <span className="cursor-help underline decoration-dotted underline-offset-4">
        {formatNumber(score)}
      </span>
    </Hint>
  );
}

import type { ParsedParticipant } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { CHAMPION_CENTERED_URL } from "../lib/constants";
import { scoreOf, sidesOf, teamOf } from "../lib/matchPlayers";
import { scorePillClass } from "../lib/quality";

function PlayerCard({
  player,
  picked,
  onPick,
}: {
  player: ParsedParticipant;
  picked: boolean;
  onPick: () => void;
}) {
  const champData = useChampionData();
  const key = champData[player.championId]?.key;
  const score = scoreOf(player);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={picked}
      title={`${player.summonerName} · ${getChampionName(champData, player.championId)}`}
      className={`group min-w-0 overflow-hidden rounded-card border bg-lol-card text-left transition-colors hover:bg-lol-card-hover ${
        picked ? "border-lol-crimson ring-1 ring-lol-crimson" : "border-lol-border"
      }`}
    >
      <div className="relative h-[132px] overflow-hidden bg-black">
        {key && (
          <img
            src={CHAMPION_CENTERED_URL(key)}
            alt=""
            className={`h-full w-full object-cover object-[50%_20%] transition-opacity duration-200 ${picked ? "opacity-100" : "opacity-70 group-hover:opacity-100"}`}
          />
        )}
        {score != null && (
          <span
            className={`absolute left-2 top-2 rounded-tile px-2 py-1 font-display text-title font-bold tabular-nums ${scorePillClass(score)}`}
          >
            {score.toFixed(0)}
          </span>
        )}
      </div>
      <div className="min-w-0 px-3 py-2.5">
        <div
          className="truncate text-title font-semibold text-lol-text-bright"
          title={player.summonerName}
        >
          {player.summonerName}
        </div>
        <div className="flex items-baseline justify-between gap-2 tabular-nums">
          <span className="text-title font-semibold">
            <span className="text-lol-win">{player.kills}</span>
            <span className="text-lol-text"> / </span>
            <span className="text-lol-loss-text">{player.deaths}</span>
            <span className="text-lol-text"> / </span>
            <span className="text-lol-assist">{player.assists}</span>
          </span>
          <span className="truncate text-caption text-lol-text">
            {getChampionName(champData, player.championId)}
          </span>
        </div>
      </div>
    </button>
  );
}

// One card per player; the picked one drives the hero and the views below
export function MatchPlayerCards({
  players,
  home,
  focus,
  onFocus,
}: {
  players: ParsedParticipant[];
  home: ParsedParticipant | undefined;
  focus: ParsedParticipant;
  onFocus: (participantId: number) => void;
}) {
  const sides = sidesOf(players, home);
  const card = (p: ParsedParticipant) => (
    <PlayerCard
      key={p.participantId}
      player={p}
      picked={p.participantId === focus.participantId}
      onPick={() => onFocus(p.participantId)}
    />
  );
  if (sides.length !== 2)
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
        {players.map(card)}
      </div>
    );
  const group = (side: number, i: number) => {
    const list = players.filter((p) => teamOf(p) === side);
    const won = list.some((p) => p.win);
    return (
      <div key={side} className="min-w-0">
        <div className="mb-2 flex items-center gap-2 text-body font-bold uppercase tracking-widest">
          <span className={`size-2.5 rounded-full ${i === 0 ? "bg-lol-assist" : "bg-lol-loss"}`} />
          <span className="text-lol-text-bright">{i === 0 ? "Your team" : "Opponents"}</span>
          <span className={won ? "text-lol-win" : "text-lol-loss-text"}>
            {won ? "Victory" : "Defeat"}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-3">{list.map(card)}</div>
      </div>
    );
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)] gap-x-6">
      {group(sides[0], 0)}
      <span aria-hidden className="bg-lol-border" />
      {group(sides[1], 1)}
    </div>
  );
}

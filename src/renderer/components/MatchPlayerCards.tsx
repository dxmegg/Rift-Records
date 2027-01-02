import type { ParsedParticipant } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { CHAMPION_CENTERED_URL } from "../lib/constants";
import { scoreOf, sidesOf, teamOf } from "../lib/matchPlayers";
import { scorePillClass } from "../lib/quality";
import ChampionIcon from "./ChampionIcon";
import { MatchPanel } from "./MatchLayout";

function TeamHeading({ label, won, home }: { label: string; won?: boolean; home: boolean }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-body font-bold">
      <span
        aria-hidden
        className={`size-2.5 rounded-full ${home ? "bg-lol-assist" : "bg-lol-loss"}`}
      />
      <span className="text-lol-text-bright">{label}</span>
      {won !== undefined && (
        <span className={won ? "text-lol-win" : "text-lol-loss-text"}>
          {won ? "Victory" : "Defeat"}
        </span>
      )}
    </div>
  );
}

export function MatchTeamStrip({
  players,
  self,
  remake,
}: {
  players: ParsedParticipant[];
  self: ParsedParticipant;
  remake: boolean;
}) {
  const champions = useChampionData();
  const sides = sidesOf(players, self);
  const twoTeams = sides.length === 2;
  return (
    <section aria-label="Team preview">
      <MatchPanel
        className={`grid gap-x-4 gap-y-3 p-3 ${twoTeams ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-4"}`}
      >
        {sides.map((side, index) => {
          const team = players.filter((player) => teamOf(player) === side);
          const home = index === 0;
          return (
            <div key={side} className="min-w-0">
              <TeamHeading
                label={home ? "Your team" : twoTeams ? "Opponents" : `Team ${side}`}
                won={twoTeams && !remake ? team.some((player) => player.win) : undefined}
                home={home}
              />
              <ul
                className="grid gap-1"
                style={{ gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))" }}
              >
                {team.map((player) => {
                  const champion = getChampionName(champions, player.championId);
                  const kda = `${player.kills} / ${player.deaths} / ${player.assists}`;
                  const own = player.participantId === self.participantId;
                  return (
                    <li
                      key={player.participantId}
                      title={`${player.summonerName} · ${champion} · ${kda}`}
                      className={`flex min-w-0 items-center gap-1.5 rounded-tile border px-1.5 py-1 ${own ? "border-lavender bg-lavender/10" : "border-line bg-bg-base/55"}`}
                    >
                      <ChampionIcon
                        championId={player.championId}
                        size={26}
                        className="rounded-item"
                      />
                      <div className="min-w-0">
                        <span className="block truncate text-caption font-semibold text-lol-text-bright">
                          {champion}
                          {own && <span className="sr-only"> (you)</span>}
                        </span>
                        <span className="block truncate text-caption tabular-nums text-lol-text">
                          {kda}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </MatchPanel>
    </section>
  );
}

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
      className={`on-art group relative isolate flex min-h-[clamp(128px,calc(var(--cw,1200px)*0.118),200px)] min-w-0 flex-col justify-end overflow-hidden rounded-inner border bg-lol-card/85 text-left transition-colors hover:bg-lol-card-hover ${
        picked ? "border-lavender ring-1 ring-lavender" : "border-line"
      }`}
    >
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        {key && (
          <img
            src={CHAMPION_CENTERED_URL(key)}
            alt=""
            className={`h-full w-full object-cover object-[50%_18%] transition-opacity duration-200 ${picked ? "opacity-100" : "opacity-70 group-hover:opacity-100"}`}
          />
        )}
        <div className="absolute inset-0 bg-linear-to-b from-transparent via-transparent to-black/90" />
        {score != null && (
          <span
            className={`absolute left-2 top-2 rounded-item px-2 py-0.5 text-caption font-bold tabular-nums ${scorePillClass(score)}`}
          >
            {score.toFixed(0)}
          </span>
        )}
      </div>
      <div className="min-w-0 max-w-full bg-lol-card/85 px-2.5 py-2.5">
        <div
          className="truncate text-body font-semibold text-lol-text-bright"
          title={player.summonerName}
        >
          {player.summonerName}
        </div>
        <div className="tabular-nums min-[2050px]:flex min-[2050px]:items-center min-[2050px]:justify-between min-[2050px]:gap-1">
          <span className="block whitespace-nowrap text-caption font-semibold">
            <span className="text-lol-win">{player.kills}</span>
            <span className="text-lol-text"> / </span>
            <span className="text-lol-loss-text">{player.deaths}</span>
            <span className="text-lol-text"> / </span>
            <span className="text-lol-assist">{player.assists}</span>
          </span>
          <span className="block truncate text-caption text-lol-text">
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
  remake,
}: {
  players: ParsedParticipant[];
  home: ParsedParticipant | undefined;
  focus: ParsedParticipant;
  onFocus: (participantId: number) => void;
  remake: boolean;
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
        <TeamHeading
          label={i === 0 ? "Your team" : "Opponents"}
          won={remake ? undefined : won}
          home={i === 0}
        />
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">{list.map(card)}</div>
      </div>
    );
  };
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)]">
      {group(sides[0], 0)}
      <span aria-hidden className="hidden bg-lol-border xl:block" />
      {group(sides[1], 1)}
    </div>
  );
}

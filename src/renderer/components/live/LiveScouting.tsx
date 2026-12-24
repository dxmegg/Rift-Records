import { useEffect, useState } from "react";
import type {
  ChampionAllyRow,
  ChampionMatchupRow,
  LivePlayer,
  TeammateStats,
} from "../../../shared/api";
import { riotIdKey } from "../../../shared/live-identity";
import { formatTimeAgo } from "../../lib/format";
import { modeScope, sideName } from "../../lib/live";
import { findScoutingHistory, scoutingIdentity } from "../../lib/liveSession";
import { Panel } from "../Panel";
import { Button } from "../ui/button";
import { PANEL_HEADING, SIDE, Who, useLiveResolvers } from "./shared";

type Result<T> = { data: T } | { error: true };
const read = <T,>(promise: Promise<T>): Promise<Result<T>> =>
  promise.then(
    (data) => ({ data }),
    () => ({ error: true }),
  );
const winRate = (wins: number, games: number) => `${Math.round((wins / games) * 100)}%`;

function priorMeetings(result: Result<TeammateStats[]> | undefined, player: LivePlayer) {
  if (!result) return "Checking history…";
  if ("error" in result) return "History unavailable";
  const identity = scoutingIdentity(player);
  if (
    (!player.puuid && !identity) ||
    (identity &&
      !player.puuid &&
      result.data.filter((row) => riotIdKey(row.name) === identity).length > 1)
  )
    return "Player unidentified";
  return findScoutingHistory(result.data, player) ?? "0 games";
}

function HistoryRecord({
  record,
}: {
  record: { games: number; wins: number; lastPlayed?: number } | string;
}) {
  if (typeof record === "string") return record;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <span className="whitespace-nowrap">
        <strong className="font-mono text-section text-lol-text-bright">{record.games}</strong>{" "}
        {record.games === 1 ? "game" : "games"}
      </span>
      <span className="whitespace-nowrap">
        <strong className="font-mono text-title text-lol-text-bright">
          {winRate(record.wins, record.games)}
        </strong>{" "}
        wins
      </span>
      {record.lastPlayed !== undefined && (
        <span className="w-full text-caption">{formatTimeAgo(record.lastPlayed)}</span>
      )}
    </div>
  );
}

export function LiveScouting({
  players,
  allyTeam,
  queue,
  active,
  demo,
}: {
  players: LivePlayer[];
  allyTeam: string;
  queue: number | undefined;
  active: boolean;
  demo: boolean;
}) {
  const { championId } = useLiveResolvers();
  const me = players.find((p) => p.isMe);
  const myChampion = me ? championId(me) : null;
  const scope = queue === undefined ? undefined : modeScope(queue);
  const lobby = players
    .flatMap((p) => [p.puuid, scoutingIdentity(p)])
    .filter(Boolean)
    .sort()
    .join("|");
  const [results, setResults] = useState<{
    scope?: number;
    champion: number | null;
    lobby: string;
    friends: Result<TeammateStats[]>;
    enemies: Result<TeammateStats[]>;
    allies: Result<ChampionAllyRow[]>;
    matchups: Result<ChampionMatchupRow[]>;
  } | null>(null);
  const history =
    results?.scope === scope && results?.champion === myChampion && results?.lobby === lobby
      ? results
      : null;

  useEffect(() => {
    if (demo || !active || history) return;
    let activeRead = true;
    const pick = { players: lobby.split("|") };
    void Promise.all([
      read(window.api.getTeammateStats(scope, "friends", undefined, undefined, pick)),
      read(window.api.getTeammateStats(scope, "enemies", undefined, undefined, pick)),
      read(
        myChampion === null
          ? Promise.resolve([])
          : window.api.getChampionAllyStats(myChampion, undefined, scope),
      ),
      read(
        myChampion === null
          ? Promise.resolve([])
          : window.api.getChampionMatchupList(myChampion, undefined, scope),
      ),
    ]).then(([friends, enemies, allies, matchups]) => {
      if (activeRead)
        setResults({ scope, champion: myChampion, lobby, friends, enemies, allies, matchups });
    });
    return () => {
      activeRead = false;
    };
  }, [scope, myChampion, lobby, active, history, demo]);

  const failed =
    history !== null &&
    [history.friends, history.enemies, history.allies, history.matchups].some(
      (result) => "error" in result,
    );
  const others = players.filter((player) => !player.isMe);
  const groups = [...new Set(others.map((player) => player.team))].sort(
    (a, b) => Number(b === allyTeam) - Number(a === allyTeam),
  );

  return (
    <Panel variant="tile" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className={PANEL_HEADING}>Scouting</h2>
        <p className="text-body text-lol-text">
          {demo
            ? "Sample roster · No match history"
            : `From your match history · ${scope === undefined ? "All modes" : "Current mode"}`}
        </p>
      </div>
      {failed && (
        <div className="flex flex-wrap items-center gap-3 text-body text-lol-text" role="alert">
          Part of your match history could not be read.
          <Button size="sm" variant="outline" onClick={() => setResults(null)}>
            Retry
          </Button>
        </div>
      )}
      {others.length ? (
        <div className="scroll-themed overflow-x-auto">
          <table className="w-full min-w-[36rem] table-fixed border-collapse text-body">
            <thead className="text-left text-body text-lol-text">
              <tr>
                <th scope="col" className="w-[28%] px-2 py-1">
                  Player
                </th>
                <th scope="col" className="px-2 py-1">
                  Played with
                </th>
                <th scope="col" className="px-2 py-1">
                  Played against
                </th>
                <th scope="col" className="px-2 py-1">
                  {me
                    ? `Your games as ${me.championName} with or against theirs`
                    : "Champion pairing"}
                </th>
              </tr>
            </thead>
            {groups.map((group) => {
              const isAlly = allyTeam ? group === allyTeam : null;
              const groupLabel =
                isAlly === null ? sideName(group) : isAlly ? "Your team" : "Enemy team";
              const pairing = isAlly ? history?.allies : history?.matchups;
              return (
                <tbody key={group}>
                  <tr className="border-y border-lol-border bg-card-active">
                    <th
                      colSpan={4}
                      scope="rowgroup"
                      className={`px-2 py-2 text-left font-display text-title font-semibold ${isAlly === null ? "text-lol-text-bright" : isAlly ? SIDE.ally.text : SIDE.enemy.text}`}
                    >
                      {groupLabel}
                    </th>
                  </tr>
                  {others
                    .filter((player) => player.team === group)
                    .map((player, index) => {
                      const record =
                        pairing && "data" in pairing
                          ? pairing.data.find((entry) => entry.championId === championId(player))
                          : undefined;
                      const withPlayer = demo ? "—" : priorMeetings(history?.friends, player);
                      const against = demo ? "—" : priorMeetings(history?.enemies, player);
                      return (
                        <tr
                          key={player.puuid || player.riotId || `${player.summonerName}-${index}`}
                          className="border-b border-lol-border align-middle text-lol-text"
                        >
                          <th scope="row" className="px-2 py-2 text-left font-normal">
                            <Who
                              player={player}
                              fallback={player.championName}
                              ally={isAlly}
                              size={32}
                            />
                          </th>
                          {withPlayer === "0 games" && against === "0 games" ? (
                            <td className="px-2 py-2" colSpan={2}>
                              First meeting
                            </td>
                          ) : (
                            <>
                              <td className="px-2 py-2">
                                <HistoryRecord record={withPlayer} />
                              </td>
                              <td className="px-2 py-2">
                                <HistoryRecord record={against} />
                              </td>
                            </>
                          )}
                          <td className="px-2 py-2">
                            {demo ? (
                              "—"
                            ) : isAlly === null ||
                              myChampion === null ||
                              championId(player) === null ? (
                              "Pairing unavailable"
                            ) : !pairing ? (
                              "Checking history…"
                            ) : "error" in pairing ? (
                              "History unavailable"
                            ) : record && record.games ? (
                              <HistoryRecord record={record} />
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              );
            })}
          </table>
        </div>
      ) : (
        <p className="text-body text-lol-text">Waiting for the other players.</p>
      )}
    </Panel>
  );
}

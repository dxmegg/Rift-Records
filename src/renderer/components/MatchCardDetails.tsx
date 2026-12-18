import type { MatchListItem, MatchParticipantRecord } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { formatNumber } from "../lib/format";
import { scorePillClass } from "../lib/quality";
import type { MatchDetail } from "../lib/types";
import ChampionIcon from "./ChampionIcon";
import { EmptyState } from "./EmptyState";
import { FilterChip } from "./FilterChip";
import ScorePartsCard from "./ScorePartsCard";
import { Verdict } from "./MatchVerdict";

const teamOf = (p: MatchParticipantRecord) => p.playerSubteamId || p.teamId;

function TeamRows({
  label,
  win,
  players,
  ownerId,
  maxDamage,
}: {
  label: string;
  win: boolean;
  players: MatchParticipantRecord[];
  ownerId: number | undefined;
  maxDamage: number;
}) {
  const champData = useChampionData();
  const sorted = [...players].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return (
    <div className="min-w-0">
      <h3
        className={`mb-1.5 text-[12px] font-bold uppercase tracking-widest ${win ? "text-lol-win" : "text-lol-loss-text"}`}
      >
        {label} · {win ? "Victory" : "Defeat"}
      </h3>
      <ul className="flex flex-col gap-1">
        {sorted.map((p) => (
          <li
            key={p.participantId}
            className={`grid grid-cols-[32px_minmax(0,1fr)_84px_44px_minmax(60px,110px)] items-center gap-3 rounded-tile px-2 py-1.5 text-[14px] ${
              p.participantId === ownerId
                ? "bg-lol-crimson/15 ring-1 ring-lol-crimson/40"
                : "bg-white/[0.03]"
            }`}
          >
            <ChampionIcon championId={p.championId} size={32} className="rounded-tile" />
            <span className="min-w-0 truncate font-semibold text-lol-text-bright">
              {p.gameName || getChampionName(champData, p.championId)}
              {p.gameName && (
                <span className="ml-2 font-normal text-lol-text">
                  {getChampionName(champData, p.championId)}
                </span>
              )}
            </span>
            <span className="whitespace-nowrap font-mono tabular-nums">
              {p.kills}/<span className="text-lol-loss-text">{p.deaths}</span>/{p.assists}
            </span>
            <span
              className={`rounded-tile py-0.5 text-center font-display text-[15px] font-bold tabular-nums ${p.score == null ? "" : scorePillClass(p.score)}`}
            >
              {p.score?.toFixed(0) ?? "—"}
            </span>
            <span
              className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
              title={`${formatNumber(p.totalDamageDealtToChampions)} damage to champions`}
            >
              <span
                className="block h-full rounded-full bg-lol-loss"
                style={{
                  width: `${maxDamage > 0 ? (p.totalDamageDealtToChampions / maxDamage) * 100 : 0}%`,
                }}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// The part of a match card that opens in place: what went well and badly, how the score was
// built, both teams, and the way on to the full page. Mounted only while open, so a closed list
// never fetches a match.
export function MatchCardDetails({
  match,
  onOpenFull,
}: {
  match: MatchListItem;
  onOpenFull: () => void;
}) {
  const account = match.puuid ?? undefined;
  const {
    data: detail,
    loading,
    error,
  } = useIpc<MatchDetail>(
    () => window.api.getMatchDetail(match.game_id, account),
    [match.game_id, account],
    false,
  );

  const owner = detail?.participants.find((p) => p.puuid === detail.viewPuuid);
  const home = owner ? teamOf(owner) : undefined;
  const teams = detail
    ? [...new Set(detail.participants.map(teamOf))].sort((a, b) =>
        a === home ? -1 : b === home ? 1 : a - b,
      )
    : [];
  const maxDamage = detail
    ? Math.max(0, ...detail.participants.map((p) => p.totalDamageDealtToChampions))
    : 0;

  return (
    <div className="flex flex-col gap-4 p-5">
      {loading && !detail && <EmptyState variant="roomy" text="Loading match..." />}
      {!loading && !detail && (
        <EmptyState variant="roomy" text={error ? "This match could not be loaded." : "No data."} />
      )}
      {detail && (
        <div className="grid gap-6 @min-[1180px]:grid-cols-[340px_minmax(0,1fr)]">
          {match.is_remake !== 1 && (
            <section aria-label="Score" className="flex min-w-0 flex-col gap-3 text-lol-text">
              <h3 className="font-display text-[18px] font-extrabold text-lol-text-bright">
                Score
              </h3>
              {owner && <Verdict owner={owner} lobby={detail.participants.length} />}
              <ScorePartsCard gameId={match.game_id} account={account} />
            </section>
          )}
          <section aria-label="Both teams" className="flex min-w-0 flex-col gap-4">
            {teams.map((team, i) => {
              const players = detail.participants.filter((p) => teamOf(p) === team);
              return (
                <TeamRows
                  key={team}
                  label={
                    team === home ? "Your team" : teams.length > 2 ? `Team ${i + 1}` : "Opponents"
                  }
                  win={players.some((p) => p.win)}
                  players={players}
                  ownerId={owner?.participantId}
                  maxDamage={maxDamage}
                />
              );
            })}
          </section>
        </div>
      )}
      <div className="flex justify-end">
        <FilterChip onClick={onOpenFull}>Full match page →</FilterChip>
      </div>
    </div>
  );
}

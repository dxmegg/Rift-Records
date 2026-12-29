import { useMemo } from "react";
import type { MatchListItem, ParsedParticipant } from "../../shared/api";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { formatNumber } from "../lib/format";
import { heroSentence, scoreOf, sidesOf, teamOf } from "../lib/matchPlayers";
import { parseParticipants } from "../lib/participants";
import { scorePillClass } from "../lib/quality";
import type { MatchDetail } from "../lib/types";
import AugmentIcon from "./AugmentIcon";
import ChampionIcon from "./ChampionIcon";
import { EmptyState } from "./EmptyState";
import { FilterChip } from "./FilterChip";
import ItemIcon from "./ItemIcon";
import { Verdict } from "./MatchVerdict";
import ScorePartsCard from "./ScorePartsCard";

const ROW =
  "grid-cols-[36px_minmax(120px,1fr)_96px_44px_minmax(110px,150px)] @min-[1750px]:grid-cols-[36px_minmax(120px,1fr)_96px_44px_minmax(110px,150px)_236px_134px]";

function TeamRows({
  label,
  win,
  players,
  ownerId,
  maxDamage,
  bar,
  patch,
}: {
  label: string;
  win: boolean;
  players: ParsedParticipant[];
  ownerId: number | undefined;
  maxDamage: number;
  bar: string;
  patch: string | null | undefined;
}) {
  const champData = useChampionData();
  const sorted = [...players].sort((a, b) => (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1));
  return (
    <div className="min-w-0">
      <h3 className="mb-2 flex items-center gap-2 text-body font-bold">
        <span className={`size-2.5 rounded-full ${bar}`} />
        <span className="text-lol-text-bright">{label}</span>
        <span className={win ? "text-lol-win" : "text-lol-loss-text"}>
          {win ? "Victory" : "Defeat"}
        </span>
      </h3>
      <ul className="flex flex-col gap-1.5">
        {sorted.map((p) => {
          const score = scoreOf(p);
          return (
            <li
              key={p.participantId}
              className={`grid ${ROW} items-center gap-x-3 rounded-tile px-2.5 py-2 ${
                p.participantId === ownerId
                  ? "bg-lol-crimson/15 ring-1 ring-lol-crimson/40"
                  : "bg-white/[0.03]"
              }`}
            >
              <ChampionIcon championId={p.championId} size={44} className="rounded-tile" />
              <div className="min-w-0 leading-tight">
                <div className="truncate text-title font-semibold text-lol-text-bright">
                  {p.summonerName}
                </div>
                <div className="truncate text-caption text-lol-text">
                  {getChampionName(champData, p.championId)}
                </div>
              </div>
              <span className="whitespace-nowrap text-right text-title font-semibold tabular-nums">
                <span className="text-lol-win">{p.kills}</span>
                <span className="text-lol-text"> / </span>
                <span className="text-lol-loss-text">{p.deaths}</span>
                <span className="text-lol-text"> / </span>
                <span className="text-lol-assist">{p.assists}</span>
              </span>
              <span
                className={`rounded-tile py-0.5 text-center font-display text-title font-bold tabular-nums ${score == null ? "" : scorePillClass(score)}`}
              >
                {score?.toFixed(0) ?? "—"}
              </span>
              <div
                className="flex flex-col gap-1"
                title={`${formatNumber(p.totalDamageDealtToChampions)} damage to champions`}
              >
                <span className="text-right text-body font-medium tabular-nums text-lol-text-bright">
                  {formatNumber(p.totalDamageDealtToChampions)}
                </span>
                <span className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                  <span
                    className={`block h-full rounded-item ${bar}`}
                    style={{
                      width: `${maxDamage > 0 ? (p.totalDamageDealtToChampions / maxDamage) * 100 : 0}%`,
                    }}
                  />
                </span>
              </div>
              <div className="hidden justify-end gap-0.5 @min-[1750px]:flex">
                {p.items
                  .filter((id) => id > 0)
                  .map((id, i) => (
                    <ItemIcon key={`${id}-${i}`} itemId={id} size={32} patch={patch} />
                  ))}
              </div>
              <div className="hidden justify-end gap-0.5 @min-[1750px]:flex">
                {p.augments.slice(0, 4).map((id) => (
                  <AugmentIcon key={id} augmentId={id} size={32} patch={patch} />
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// The part of a match card that opens in place: the story of the match and the picked player's
// build, both teams, and how the score was built, in up to three columns. Mounted only while open,
// so a closed list never fetches a match.
export function MatchCardDetails({
  match,
  onOpenFull,
}: {
  match: MatchListItem;
  onOpenFull: () => void;
}) {
  const champData = useChampionData();
  const account = match.puuid ?? undefined;
  const {
    data: detail,
    loading,
    error,
  } = useIpc<MatchDetail | null>(
    () => window.api.getMatchDetail(match.game_id, account),
    [match.game_id, account],
    false,
  );

  const players = useMemo(() => parseParticipants(detail?.participants, null), [detail]);
  const owner = players.find((p) => p.puuid && p.puuid === detail?.viewPuuid);
  const sides = sidesOf(players, owner);
  const maxDamage = Math.max(0, ...players.map((p) => p.totalDamageDealtToChampions));
  const sentence = owner
    ? heroSentence(players, owner, owner, getChampionName(champData, owner.championId))
    : null;
  const patch = detail?.game.game_version;
  const items = owner?.items.filter((id) => id > 0) ?? [];

  return (
    <div className="flex flex-col gap-4 p-5">
      {loading && !detail && <EmptyState variant="roomy" text="Loading match..." />}
      {!loading && !detail && (
        <EmptyState variant="roomy" text={error ? "This match could not be loaded." : "No data."} />
      )}
      {/* Two columns in between: story and score stacked on the left, both teams on the right */}
      {detail && (
        <div className="grid gap-6 @min-[900px]:grid-cols-[320px_minmax(0,1fr)] @min-[900px]:grid-rows-[auto_1fr] @min-[1400px]:grid-cols-[300px_minmax(0,1fr)_440px] @min-[1400px]:grid-rows-none">
          <section aria-label="Match story" className="flex min-w-0 flex-col gap-4">
            <h3 className="font-display text-title font-semibold text-lol-text-bright">
              {owner ? `${owner.summonerName}'s game` : "The match"}
            </h3>
            {sentence && <p className="text-body leading-snug text-lol-text">{sentence}</p>}
            {owner && match.is_remake !== 1 && <Verdict owner={owner} lobby={players.length} />}
            {owner && (items.length > 0 || owner.augments.length > 0) && (
              <div className="flex flex-col gap-2.5">
                <h4 className="text-caption font-semibold text-lol-text">Build</h4>
                {items.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {items.map((id, i) => (
                      <ItemIcon key={`${id}-${i}`} itemId={id} size={44} patch={patch} />
                    ))}
                  </div>
                )}
                {owner.augments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {owner.augments.map((id) => (
                      <AugmentIcon key={id} augmentId={id} size={44} patch={patch} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
          <section
            aria-label="Both teams"
            className="flex min-w-0 flex-col gap-5 @min-[900px]:col-start-2 @min-[900px]:row-span-2 @min-[900px]:row-start-1 @min-[1400px]:col-start-auto @min-[1400px]:row-span-1 @min-[1400px]:row-start-auto"
          >
            {sides.map((side, i) => {
              const list = players.filter((p) => teamOf(p) === side);
              return (
                <TeamRows
                  key={side}
                  label={i === 0 ? "Your team" : sides.length > 2 ? `Team ${i + 1}` : "Opponents"}
                  win={list.some((p) => p.win)}
                  players={list}
                  ownerId={owner?.participantId}
                  maxDamage={maxDamage}
                  bar={i === 0 ? "bg-lol-assist" : "bg-lol-loss"}
                  patch={patch}
                />
              );
            })}
          </section>
          {match.is_remake !== 1 && (
            <section
              aria-label="Score"
              className="min-w-0 text-lol-text @min-[900px]:col-start-1 @min-[1400px]:col-start-auto"
            >
              <ScorePartsCard page compact gameId={match.game_id} account={account} />
            </section>
          )}
        </div>
      )}
      <div className="flex justify-end">
        <FilterChip onClick={onOpenFull}>Full match page →</FilterChip>
      </div>
    </div>
  );
}

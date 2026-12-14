import { ScoreBreakdownTrigger } from "../components/ScoreBreakdownTooltip";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useIpc } from "../hooks/useIpc";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { FilterChip } from "../components/FilterChip";
import { LiveGameData } from "../components/live/LiveGameData";
import { PeakStats } from "../components/live/PeakStats";
import { Title } from "../components/live/shared";
import { Panel } from "../components/Panel";
import { SegmentedControl } from "../components/SegmentedControl";
import ChampionIcon from "../components/ChampionIcon";
import { MatchCompareTable } from "../components/MatchCompareTable";
import { MatchGraphs } from "../components/MatchGraphs";
import { MatchPostGame, MatchTeams } from "../components/MatchPostGame";
import MatchScoreboard from "../components/MatchScoreboard";
import { MatchTimeline } from "../components/MatchTimeline";
import { queueLabel } from "../components/QueueSelect";
import { QualityValue } from "../components/QualityValue";
import { kdaValue, qualityTier } from "../lib/quality";
import { minimapForGameMode, qualityMode } from "../../shared/queues";
import { readRating } from "../../shared/opScore";
import {
  formatDuration,
  formatFullDate,
  formatNumber,
  formatTimeAgo,
  gameEndedAt,
  kdaRatio,
} from "../lib/format";
import { parseParticipants } from "../lib/participants";
import type { MatchDetail } from "../lib/types";

type MatchTab = "overview" | "statistics" | "table" | "graphs" | "timeline";
const TABS = [
  { value: "overview", label: "Overview" },
  { value: "statistics", label: "Statistics" },
  { value: "table", label: "Table" },
  { value: "graphs", label: "Graphs" },
  { value: "timeline", label: "Timeline" },
] as const;

function Tile({ label, children, sub }: { label: string; children: ReactNode; sub?: string }) {
  return (
    <div className="min-w-[118px] rounded-card border border-lol-border/60 bg-black/25 px-4 py-2.5">
      <div className="text-label font-bold uppercase tracking-widest text-lol-text">{label}</div>
      <div className="mt-0.5 font-display text-section font-bold tabular-nums text-lol-text-bright">
        {children}
      </div>
      {sub && <div className="text-caption font-mono tabular-nums text-lol-text">{sub}</div>}
    </div>
  );
}

export default function MatchDetailPage() {
  const navigate = useNavigate();
  const { gameId } = useParams<{ gameId: string }>();
  const location = useLocation();
  const account = typeof location.state?.account === "string" ? location.state.account : undefined;
  const parsedGameId = Number(gameId);
  const validGameId = Number.isInteger(parsedGameId) && parsedGameId > 0;
  const champData = useChampionData();
  const [tab, setTab] = useState<MatchTab>("overview");
  const [puuids, setPuuids] = useState<string[] | null>(null);
  const {
    data: detail,
    loading,
    error,
    refetch,
  } = useIpc<MatchDetail>(
    () =>
      validGameId
        ? window.api.getMatchDetail(parsedGameId, account)
        : Promise.reject(new Error("Invalid match id")),
    [parsedGameId, validGameId, account],
  );

  useEffect(() => {
    // Without the list nobody is marked as you; the match itself still shows
    window.api.getAllSummonerPuuids().then(setPuuids, () => setPuuids(null));
  }, []);

  const players = useMemo(
    () => (detail ? parseParticipants(detail.participants, puuids) : []),
    [detail, puuids],
  );
  const self =
    players.find((p) => p.puuid && p.puuid === (detail?.viewPuuid ?? detail?.game.puuid)) ??
    players.find((p) => p.isSelf);
  const win = !!detail?.stats?.win;
  const remake = !!detail?.game.is_remake;
  const abyss = minimapForGameMode(detail?.game.game_mode) === minimapForGameMode("ARAM");
  const score = readRating(detail?.stats?.score_breakdown_json);
  const rating = score?.score ?? detail?.stats?.score;
  const badge = score ? score.badge : detail?.stats?.score_badge;
  // Kills per side, from the viewer's team
  const teamKills = useMemo(() => {
    const sum = (id: number | undefined) =>
      players.filter((p) => p.teamId === id).reduce((n, p) => n + p.kills, 0);
    const mine = self?.teamId;
    const other = players.find((p) => p.teamId !== mine)?.teamId;
    return { mine: sum(mine), other: sum(other) };
  }, [players, self]);

  const minutes = detail ? detail.game.game_duration / 60 : 0;
  const perMin = (v: number) => (minutes > 0 ? formatNumber(Math.round(v / minutes)) : "—");

  return (
    <div className="flex min-h-full w-full flex-col gap-5 pr-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="w-fit rounded-tile border border-lol-border/60 bg-lol-card/40 px-3.5 py-2 text-caption font-bold uppercase tracking-wider text-lol-text transition-colors hover:border-lol-crimson/60 hover:text-lol-text-bright"
        >
          ← Back
        </button>
        <SegmentedControl
          label="Match view"
          value={tab}
          onChange={(v) => v && setTab(v)}
          options={TABS}
        />
      </div>

      {detail ? (
        <>
          <header
            className="app-tile app-tile-featured flex shrink-0 flex-wrap items-stretch overflow-hidden p-0"
            style={
              {
                "--tile-accent": remake
                  ? "var(--theme-border)"
                  : win
                    ? "var(--theme-win)"
                    : "var(--theme-loss)",
              } as CSSProperties
            }
          >
            <div
              className={`flex w-[112px] flex-col items-center justify-center gap-0.5 border-r px-2 text-center ${
                detail.game.is_remake
                  ? "border-lol-border/60 bg-white/[0.04] text-lol-text"
                  : win
                    ? "border-lol-win/40 bg-lol-win/25 text-lol-win"
                    : "border-lol-loss/40 bg-lol-loss/25 text-lol-loss-text"
              }`}
            >
              <span className="font-display text-headline font-bold uppercase tracking-wider">
                {detail.game.is_remake ? "Remake" : win ? "Win" : "Loss"}
              </span>
              <span className="font-display text-title font-semibold tabular-nums text-lol-text-bright">
                {formatDuration(detail.game.game_duration)}
              </span>
            </div>

            <div
              className={`flex flex-1 flex-wrap items-center gap-x-8 gap-y-4 p-5 ${
                remake
                  ? ""
                  : win
                    ? "bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-win)_18%,transparent),transparent_45%)]"
                    : "bg-[linear-gradient(90deg,color-mix(in_srgb,var(--theme-loss)_18%,transparent),transparent_45%)]"
              }`}
            >
              <div className="flex items-center gap-4">
                <ChampionIcon
                  championId={detail.stats.champion_id}
                  size={88}
                  className="h-[88px] w-[88px] rounded-card border border-lol-border-hover"
                />
                <div>
                  <div className="font-display text-headline font-bold text-lol-text-bright">
                    {getChampionName(champData, detail.stats.champion_id)}
                  </div>
                  <div className="text-body text-lol-text">
                    {queueLabel(detail.game.queue_id)}
                    {detail.game.game_version ? ` · Patch ${detail.game.game_version}` : ""}
                  </div>
                  <div className="text-body text-lol-text">
                    {formatFullDate(detail.game.game_creation)} ·{" "}
                    {formatTimeAgo(gameEndedAt(detail.game))}
                  </div>
                </div>
              </div>

              {self && (
                <div className="text-center">
                  <div className="font-display text-display font-bold leading-none tabular-nums text-lol-text-bright">
                    {self.kills} / <span className="text-lol-loss-text">{self.deaths}</span> /{" "}
                    {self.assists}
                  </div>
                  <div className="mt-1.5 text-body font-semibold text-lol-text">
                    <QualityValue
                      tier={qualityTier(
                        "kda",
                        kdaValue(self.kills, self.deaths, self.assists),
                        qualityMode(detail.game.queue_id),
                      )}
                    >
                      {kdaRatio(self.kills, self.deaths, self.assists)}
                    </QualityValue>{" "}
                    KDA
                  </div>
                </div>
              )}

              {players.length > 0 && (
                <div className="text-center">
                  <div className="text-label font-bold uppercase tracking-widest text-lol-text">
                    Team kills
                  </div>
                  <div className="font-display text-headline font-bold tabular-nums">
                    <span className={win ? "text-lol-win" : "text-lol-loss-text"}>
                      {teamKills.mine}
                    </span>
                    <span className="mx-2 text-fg-subtle">:</span>
                    <span className={win ? "text-lol-loss-text" : "text-lol-win"}>
                      {teamKills.other}
                    </span>
                  </div>
                </div>
              )}

              {self && (
                <div className="flex min-w-[720px] flex-1 flex-wrap justify-end gap-2 *:flex-1 2xl:*:max-w-[150px]">
                  {!detail.game.is_remake && rating != null && (
                    <Tile label="Rift Rating" sub={score?.cls ?? badge ?? undefined}>
                      <ScoreBreakdownTrigger
                        score={rating ?? null}
                        badge={badge}
                        gameId={parsedGameId}
                        account={account}
                      />
                    </Tile>
                  )}
                  <Tile label="Damage" sub={`${perMin(self.totalDamageDealtToChampions)} dpm`}>
                    <span className="text-red-400">
                      {formatNumber(self.totalDamageDealtToChampions)}
                    </span>
                  </Tile>
                  <Tile label="Healed" sub={`${perMin(self.totalHeal)} hpm`}>
                    <span className="text-emerald-400">{formatNumber(self.totalHeal)}</span>
                  </Tile>
                  <Tile label="Tanked" sub={`${perMin(self.totalDamageTaken)} tpm`}>
                    <span className="text-sky-400">{formatNumber(self.totalDamageTaken)}</span>
                  </Tile>
                  <Tile label="Gold" sub={`${perMin(self.goldEarned)} gpm`}>
                    <span className="text-lol-text-bright">{formatNumber(self.goldEarned)}</span>
                  </Tile>
                  <Tile label="CS" sub={minutes > 0 ? `${(self.cs / minutes).toFixed(1)}/min` : ""}>
                    {self.cs}
                  </Tile>
                </div>
              )}
            </div>
          </header>

          {tab === "overview" && (
            <MatchScoreboard detail={detail} champData={champData} puuids={puuids} />
          )}
          {tab === "overview" && <MatchPostGame data={detail.postGame} players={players} />}
          {tab === "table" && <MatchTeams teams={detail.teams} abyss={abyss} />}
          {tab === "table" && players.length > 0 && (
            <MatchCompareTable players={players} abyss={abyss} />
          )}
          {tab === "graphs" && players.length > 0 && (
            <MatchGraphs players={players} abyss={abyss} />
          )}
          {tab === "timeline" && players.length > 0 && (
            <MatchTimeline
              gameId={parsedGameId}
              players={players}
              patch={detail.game.game_version}
              gameMode={detail.game.game_mode}
            />
          )}
          {tab === "statistics" && (
            <Panel variant="tile">
              <Title
                aside={
                  <span className="text-body text-lol-text">Recorded live while you played</span>
                }
              >
                Your stats at the end of this game
              </Title>
              <PeakStats gameId={parsedGameId} championId={detail.stats.champion_id} />
            </Panel>
          )}
        </>
      ) : (
        <p className="text-body text-lol-text">
          {!validGameId
            ? "This match link is invalid."
            : loading
              ? "Loading match…"
              : error
                ? `Could not load this match: ${error}`
                : "This match is not stored."}
          {validGameId && !loading && error && (
            <FilterChip className="ml-3" onClick={() => void refetch()}>
              Try again
            </FilterChip>
          )}
        </p>
      )}

      {validGameId && tab === "overview" && <LiveGameData gameId={parsedGameId} />}
    </div>
  );
}

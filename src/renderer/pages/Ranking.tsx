import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { EmptyState } from "../components/EmptyState";
import { FilterChip } from "../components/FilterChip";
import { PlayerAvatar, RankLine, RecentLine, RvScore } from "../components/ladder/PlayerParts";
import { LadderFilters, useLadderMode } from "../components/ladder/Filters";
import { Panel } from "../components/Panel";
import { PageHeader } from "../components/SplashHero";
import { PlaceBadge } from "../components/PlaceBadge";
import { QualityValue } from "../components/QualityValue";
import { ReadError } from "../components/ReadError";
import { rateTier } from "../components/TrendRate";
import { getAccountsWithData, useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { formatNumber } from "../lib/format";
import type { ChampionData } from "../lib/types";
import {
  LADDER_SITE_URL,
  ownStandings,
  riotIdKey,
  type LadderMode,
  type LadderPeriod,
  type LadderPlayer,
  type Standing,
} from "../../shared/ladder";

const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

// Mirrors points.ts and queries.ts of the rift-ladder server
const POINTS: [string, string][] = [
  ["Win", "20 for a win."],
  ["KDA", "2 per point of KDA, up to 16 (KDA 8)."],
  ["Kill participation", "Up to 17.1, reached at 95%."],
  ["Damage per minute", "12 at 1,800 per minute, up to 13.2."],
  ["Damage share", "12 at 35% of your team's damage, up to 13.2."],
  ["Frontline", "Damage taken and mitigated per minute, up to 12."],
  ["Support", "Healing and shielding on allies per minute, up to 12."],
  ["Crowd control", "Seconds of crowd control per minute, up to 6."],
  ["Turrets", "Damage to turrets, up to 6."],
  ["Multikills", "Double 1.5, triple 3.5, quadra 6, penta 10. No cap."],
  ["MVP and ACE", "5 for the MVP, 8 for the ACE."],
  ["No deaths", "5 for a game without a death."],
  ["Win streak", "3 from the 3rd win in a row, growing up to 9."],
];

function RvExplainer() {
  return (
    <Panel>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-body font-medium text-lol-text-bright">
          How RV is calculated
          <ChevronDown className="size-4 shrink-0 text-lol-text transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 max-w-3xl space-y-3 text-body text-lol-text">
          <p>Every game scores match points in these categories:</p>
          <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
            {POINTS.map(([name, rule]) => (
              <div key={name} className="contents">
                <dt className="font-medium text-lol-text-bright">{name}</dt>
                <dd>{rule}</dd>
              </div>
            ))}
          </dl>
          <p>
            AFK: in a game of 6 minutes or more, under 40 damage to champions and under 110 gold per
            minute gives 0 match points. A loss still costs 90.
          </p>
          <p>
            Rift Valor = all match points − 90 for each loss, rounded. A loss always takes at least
            15 RV. A period counts only its own games. You need 10 games in total to be ranked.
          </p>
          <p>Normal ARAM has its own ranking with the same scoring.</p>
        </div>
      </details>
    </Panel>
  );
}

function standingText(s: Standing): string {
  if ("gamesNeeded" in s) {
    return `${s.gamesNeeded} more ${s.gamesNeeded === 1 ? "game" : "games"} to be ranked`;
  }
  const own = `#${s.place} · ${formatNumber(s.player.score)} RV`;
  if (s.gap === null) return own;
  if (s.place === 1) return `${own} · leading by ${formatNumber(s.gap)} RV`;
  return `${own} · ${formatNumber(s.gap)} RV behind #${s.place - 1}`;
}

function Row({
  player: p,
  position,
  own,
  champions,
  mode,
}: {
  player: LadderPlayer;
  position: ReactNode;
  own: boolean;
  champions: ChampionData;
  mode: LadderMode;
}) {
  const multikills = [
    ["Penta", p.multikills.penta],
    ["Quadra", p.multikills.quadra],
    ["Triple", p.multikills.triple],
  ] as const;
  return (
    <tr className={`border-t border-line hover:bg-card-active ${own ? "bg-lol-crimson/10" : ""}`}>
      <td className="px-3 py-1.5">{position}</td>
      <td className="px-3 py-1.5 text-left">
        <span className="flex items-center gap-3">
          <PlayerAvatar player={p} champions={champions} />
          <span className="flex flex-col gap-0.5">
            <span className="flex items-center gap-2">
              <span className="font-semibold text-lol-text-bright">
                {p.gameName}
                <span className="font-normal text-fg-subtle">#{p.tagLine}</span>
              </span>
              {own && <span className="text-caption text-lavender">You</span>}
            </span>
            <RankLine player={p} />
            <RecentLine player={p} />
          </span>
        </span>
      </td>
      <td className="px-3 py-1.5 text-title font-bold text-lavender">
        <RvScore player={p} />
      </td>
      <td className="px-3 py-1.5">{formatNumber(p.games)}</td>
      <td className="px-3 py-1.5">
        <QualityValue tier={rateTier(p.winRate * 100, p.games, mode)} games={p.games}>
          {percent(p.winRate)}
        </QualityValue>
      </td>
      <td className="px-3 py-1.5 text-lol-text-bright">{p.kda.toFixed(2)}</td>
      <td className="px-3 py-1.5">{percent(p.kp)}</td>
      <td className="px-3 py-1.5">{formatNumber(p.dpm)}</td>
      <td className="px-3 py-1.5">{percent(p.damageShare)}</td>
      <td className="px-3 py-1.5 text-left">
        {multikills
          .filter(([, count]) => count > 0)
          .map(([name, count]) => `${name} ×${count}`)
          .join(", ") || "—"}
      </td>
    </tr>
  );
}

export default function Ranking() {
  const [mode, setMode] = useLadderMode();
  const [period, setPeriod] = useState<LadderPeriod>("all");
  // Scoped to the filters, so one selection's numbers never show under another's label
  const { data, loading, error, refetch } = useIpc(
    () => window.api.getLeaderboard(period, mode),
    [period, mode],
    false,
    `${mode}:${period}`,
  );
  const champions = useChampionData();
  // A reload with the same filter keeps the old table up, so the button says it is working
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  };
  // Only marks rows: the ranking stays readable if the accounts cannot be listed
  const { data: accounts } = useIpc(getAccountsWithData, [], false);
  const own = new Set(
    (accounts ?? []).flatMap((a) =>
      a.gameName && a.tagLine ? [riotIdKey(a.gameName, a.tagLine)] : [],
    ),
  );
  const isOwn = (p: LadderPlayer) => own.has(riotIdKey(p.gameName, p.tagLine));
  const headers = [
    "#",
    "Player",
    "Rift Valor",
    "Games",
    "Win rate",
    "KDA",
    "KP",
    "DPM",
    "DMG",
    "Multikills",
  ];

  let body;
  if (loading) body = <EmptyState text="Loading the ranking..." variant="roomy" />;
  else if (error && !data) {
    body = <ReadError text="Could not load the ranking." onRetry={refetch} />;
  } else if (!data) {
    body = <EmptyState text="The online ranking is not available in this build." variant="roomy" />;
  } else if (data.players.length + data.pending.length === 0) {
    body = <EmptyState text="No games in this period." variant="roomy" />;
  } else {
    const standings = ownStandings(data, own);
    body = (
      <>
        {own.size > 0 && (
          <Panel>
            {standings.length === 0 ? (
              <p className="text-body text-fg-subtle">
                Your accounts are not in the top 100 lists of this period.
              </p>
            ) : (
              <ul className="space-y-1 text-body text-lol-text tabular-nums">
                {standings.map((s) => (
                  <li
                    key={riotIdKey(s.player.gameName, s.player.tagLine)}
                    className="flex flex-wrap items-baseline gap-x-3"
                  >
                    <span className="font-semibold text-lol-text-bright">
                      {s.player.gameName}
                      <span className="font-normal text-fg-subtle">#{s.player.tagLine}</span>
                    </span>
                    <span>{standingText(s)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        <div className="overflow-x-auto rounded-panel border border-line bg-lol-card">
          <table className="w-full whitespace-nowrap text-right text-body text-lol-text tabular-nums">
            <thead>
              <tr className="border-b border-line text-caption text-lol-text">
                {headers.map((header, i) => (
                  <th
                    key={header}
                    className={`px-3 py-2 font-semibold ${i === 1 || i === 9 ? "text-left" : ""}`}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.players.map((p, i) => (
                <Row
                  key={`${p.gameName}#${p.tagLine}:${i}`}
                  player={p}
                  position={<PlaceBadge index={i} />}
                  own={isOwn(p)}
                  champions={champions}
                  mode={mode}
                />
              ))}
            </tbody>
            {data.pending.length > 0 && (
              <tbody className="opacity-60">
                <tr className="border-t border-line">
                  <th
                    colSpan={headers.length}
                    className="px-3 pt-4 pb-1 text-left text-caption font-semibold text-lol-text"
                  >
                    Not ranked yet: {data.minGames} games needed
                  </th>
                </tr>
                {data.pending.map((p, i) => (
                  <Row
                    key={`${p.gameName}#${p.tagLine}:${i}`}
                    player={p}
                    position={`${p.totalGames}/${data.minGames}`}
                    own={isOwn(p)}
                    champions={champions}
                    mode={mode}
                  />
                ))}
              </tbody>
            )}
          </table>
        </div>
      </>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Ranking"
        subtitle={`Online ${mode === "aram" ? "ARAM" : "ARAM Mayhem"} ranking`}
        artKey="Jinx"
        chips={false}
        actions={
          <div className="flex items-center gap-2">
            <FilterChip onClick={refresh}>{refreshing ? "Refreshing..." : "Refresh"}</FilterChip>
            <a
              href={`${LADDER_SITE_URL}/#ranking?period=${period}&mode=${mode}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-item border border-line bg-lol-card px-3 py-1 text-caption font-medium text-lol-text hover:bg-card-active hover:text-lol-text-bright"
            >
              Open website
            </a>
          </div>
        }
      />
      <LadderFilters mode={mode} onMode={setMode} period={period} onPeriod={setPeriod} />
      {error && data && (
        <p role="alert" className="text-caption text-fg-subtle">
          Could not refresh the ranking. Showing the last loaded one.
        </p>
      )}
      {body}
      <RvExplainer />
    </div>
  );
}

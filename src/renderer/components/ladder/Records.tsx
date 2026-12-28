import { useRef, useState } from "react";
import {
  LADDER_RECORD_GROUPS,
  LADDER_SITE_URL,
  isAccountRecord,
  rawCoverageLabel,
  riotIdKey,
  type LadderMode,
  type LadderRecords,
  type LadderRecordCard,
  type LadderRecordEntry,
  type LadderRecordStat,
} from "../../../shared/ladder";
import {
  formatNumber,
  formatDuration,
  formatDate,
  formatFullDate,
  formatKDA,
} from "../../lib/format";
import { formatPeak, showEmptyRecord } from "../../lib/liveStats";
import { motionOff } from "../../lib/motion";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import ChampionIcon from "../ChampionIcon";
import { FilterChip } from "../FilterChip";
import SummonerIcon from "../SummonerIcon";
import { EmptyState } from "../EmptyState";
import { Title } from "../live/shared";

const cards = LADDER_RECORD_GROUPS.flatMap((group): LadderRecordCard[] => [...group.stats]);
const featured = ["damage", "points", "gold", "healing", "kills", "assists", "damageTaken", "cs"];
const multi = {
  doubles: "Double kills",
  triples: "Triple kills",
  quadras: "Quadra kills",
  pentas: "Pentakills",
} as const;

function show([key, , , format]: LadderRecordCard, { value, deaths }: LadderRecordEntry) {
  if (key === "kda" && deaths === 0) return "Perfect";
  switch (format) {
    case "ratio":
      return formatPeak(value, "ratio");
    case "share":
      return formatPeak(value, "pct");
    case "clock":
      return formatDuration(Math.round(value));
    case "seconds":
      return `${formatNumber(value)} s`;
    case "two":
      return value.toFixed(2);
    case "games":
      return `${value} games`;
    case "winRate":
      return `${value.toFixed(2)}%`;
    default:
      return formatNumber(value);
  }
}

export function recordSummary(data?: LadderRecords | null) {
  if (!data) return [];
  const held = cards.filter(([key]) => data.records[key]?.[0]?.value > 0);
  const latest = held.sort(
    ([a], [b]) => data.records[b][0].playedMs - data.records[a][0].playedMs,
  )[0];
  if (!latest) return [];
  return [
    {
      label: "Records held",
      value: String(held.length),
      sub: `from ${formatNumber(data.totalGames)} games`,
    },
    { label: "Pentakills", value: formatNumber(data.multikills.pentas), sub: "across all games" },
    {
      label: "Best win streak",
      value: String(data.records.winStreak?.[0]?.value ?? "—"),
      sub: "games in a row",
    },
    {
      label: "Latest record",
      value: latest[1],
      display: (
        <span className="block text-title leading-tight whitespace-normal wrap-anywhere">
          {latest[1]}
        </span>
      ),
      sub: formatDate(data.records[latest[0]][0].playedMs),
    },
  ];
}

const behavior = () => (motionOff() ? "auto" : "smooth");
const when = (entry: LadderRecordEntry) =>
  entry.since
    ? `${formatDate(entry.since)} – ${formatDate(entry.playedMs)}`
    : formatDate(entry.playedMs);

export function Records({
  data,
  own,
  mode,
}: {
  data: LadderRecords;
  own: ReadonlySet<string>;
  mode: LadderMode;
}) {
  const champions = useChampionData();
  const [category, setCategory] = useState("");
  const filters = useRef<HTMLElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const best = ([key]: LadderRecordCard) => data.records[key]?.[0];
  const hasRecord = (card: LadderRecordCard) =>
    Boolean(best(card) && (best(card).value > 0 || card[0] === "bestWinRate"));
  const isMatchLength = (key: string) => key === "longestGame" || key === "shortestGame";
  const partial = (card: LadderRecordCard) =>
    !card[0].startsWith("raw_") &&
    ((!data.accountRecords && isAccountRecord(card[0])) || data.partialSources?.includes(card[0]));
  const coverage = (key: LadderRecordStat) => {
    if (!key.startsWith("raw_")) return null;
    const measured = data.rawCoverage?.[key];
    return (
      <span
        className="mt-1 block text-caption text-lol-text"
        title={
          measured &&
          `${measured.complete}/${measured.matches} matches with all 10 player slots measured. Values are maxima of recorded samples.`
        }
      >
        {rawCoverageLabel(measured)}
        {measured && measured.complete > 0 && ` · ${measured.complete} with 10/10`}
      </span>
    );
  };
  const held = cards.filter(hasRecord);
  if (!held.length) return <EmptyState text="No records yet." variant="roomy" />;
  const top = featured.flatMap((key) => held.filter(([id]) => id === key));
  const holders = new Map<number | string, { entry: LadderRecordEntry; titles: string[] }>();
  for (const card of held) {
    if (isMatchLength(card[0])) continue;
    for (const entry of data.records[card[0]].filter(({ value }) => value === best(card)?.value)) {
      const id = entry.id ?? riotIdKey(entry.gameName, entry.tagLine);
      const holder = holders.get(id) ?? { entry, titles: [] };
      holder.titles.push(card[1]);
      holders.set(id, holder);
    }
  }
  const holderRanks = [...holders].sort((a, b) => b[1].titles.length - a[1].titles.length);
  const broken = held
    .flatMap((card) => {
      const previous = data.previous?.[card[0]];
      return previous ? [{ card, current: best(card), previous }] : [];
    })
    .sort((a, b) => b.current.playedMs - a.current.playedMs)
    .slice(0, 5);
  const link = ({
    platform,
    gameId,
    id,
  }: Pick<LadderRecordEntry, "platform" | "gameId" | "id">) => ({
    href: `${LADDER_SITE_URL}/#match?${new URLSearchParams({ platform, gameId: String(gameId), mode, ...(id && { player: String(id) }) })}`,
    target: "_blank",
    rel: "noreferrer",
  });
  const player = ({ gameName, tagLine }: LadderRecordEntry) => (
    <span className="block min-w-0 font-semibold text-lol-text-bright [overflow-wrap:anywhere]">
      {own.has(riotIdKey(gameName, tagLine)) && <span className="text-lavender">You · </span>}
      {gameName}
      <span className="font-normal text-lol-text">#{tagLine}</span>
    </span>
  );
  const profile = (entry: LadderRecordEntry) =>
    entry.id
      ? { ...link(entry), href: `${LADDER_SITE_URL}/player/${entry.id}#?mode=${mode}` }
      : link(entry);
  function recordCard(card: LadderRecordCard) {
    const [key, title, hint] = card;
    if (isMatchLength(key)) {
      const longest = key === "longestGame";
      const games = ((longest ? data.longestGames : data.shortestGames) ?? [])
        .filter((game) => game.participants.length === 10)
        .sort((a, b) => (longest ? b.value - a.value : a.value - b.value));
      return (
        <article
          key={key}
          className="min-w-0 overflow-hidden rounded-panel border border-line bg-lol-card p-4"
        >
          <h3 className="text-title font-semibold text-lol-text-bright">{title}</h3>
          <p className="mb-2 text-caption text-lol-text">
            {games.length
              ? `One place per 10-player match${partial(card) ? " · Partial source" : ""}`
              : "Partial source · no complete lobby"}
          </p>
          {games.map((game, i) => (
            <a
              key={game.platform + game.gameId}
              {...link(game)}
              className={`grid min-w-0 gap-1 border-t border-line hover:bg-card-active ${i ? "grid-cols-[5.5rem_1fr] py-1.5" : "py-4"}`}
              title={formatFullDate(game.playedMs)}
            >
              <div className="flex flex-wrap items-baseline gap-x-1.5 text-caption text-lol-text">
                #{games.findIndex(({ value }) => value === game.value) + 1}
                <strong
                  className={`mr-auto tabular-nums ${i ? "text-title text-lol-text-bright" : "text-section text-accent"}`}
                >
                  {formatDuration(game.value)}
                </strong>
                {!i && formatDate(game.playedMs)}
              </div>
              <div className="grid grid-cols-10 gap-0.5">
                {game.participants.map((p, index) => (
                  <span
                    key={index}
                    className={`min-w-0 overflow-hidden rounded-tile border-b-2 ${index < 5 ? "border-lol-assist" : "border-lol-loss"}`}
                    title={`${p.gameName || "Hidden player"} · ${getChampionName(champions, p.championId)}`}
                  >
                    <ChampionIcon
                      championId={p.championId}
                      size={22}
                      className={`aspect-square h-auto! w-full! rounded-tile ${i ? "max-w-6" : "max-w-9"}`}
                    />
                  </span>
                ))}
              </div>
            </a>
          ))}
        </article>
      );
    }
    const places = data.records[key] ?? [];
    const [first, ...others] = places;
    const account = isAccountRecord(key);
    const recordLink = account ? profile : link;
    if (!first) {
      if (!account) return null;
      return (
        <article key={key} className="rounded-panel border border-line bg-lol-card p-5">
          <h3 className="text-title font-semibold text-lol-text-bright">{title}</h3>
          <p className="text-caption text-lol-text">{hint}</p>
          <p className="mt-4 text-caption text-lol-text">
            {partial(card) ? "Partial source · no eligible result" : "No eligible result yet"}
          </p>
        </article>
      );
    }
    return (
      <article key={key} className="min-w-0 rounded-panel border border-line bg-lol-card">
        <a
          {...recordLink(first)}
          title={
            account ? "Open the player profile on Rift Ladder" : "Open the match on Rift Ladder"
          }
          className="flex flex-col gap-3 rounded-t-panel p-4 hover:bg-card-active"
        >
          <div>
            <h3 className="font-display text-title font-semibold text-lol-text-bright">{title}</h3>
            <p className="text-caption text-lol-text">
              {key.startsWith("raw_") ? "Highest observed value" : hint}
              {partial(card) && " · Partial source"}
            </p>
            {coverage(key)}
          </div>
          <div className="font-display text-[clamp(28px,2.4vw,42px)] font-semibold leading-none tracking-tight break-words text-lol-text-bright tabular-nums">
            {show(card, first)}
            {key !== "deaths" && key !== "lossStreak" && (
              <i
                aria-hidden
                className="ml-2.5 inline-block size-[0.43em] bg-lavender [clip-path:polygon(50%_0,64%_36%,100%_50%,64%_64%,50%_100%,36%_64%,0_50%,36%_36%)]"
              />
            )}
          </div>
          <div className="flex items-center gap-2.5 text-caption text-lol-text">
            {account ? (
              <SummonerIcon iconId={first.profileIcon} size={46} />
            ) : (
              <ChampionIcon championId={first.championId} size={46} className="rounded-tile" />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-body">{player(first)}</div>
              {account ? (
                <div>{first.games} games in the ranking</div>
              ) : (
                <>
                  <div>
                    {getChampionName(champions, first.championId)} ·{" "}
                    {formatKDA(first.kills, first.deaths, first.assists)}
                  </div>
                  {when(first)}
                </>
              )}
            </div>
            {!account && !first.since && (
              <span
                className={`rounded-tile px-1.5 py-0.5 font-bold ${first.win ? "bg-lol-win/15 text-lol-win" : "bg-lol-loss/15 text-lol-loss-text"}`}
              >
                {first.win ? "WIN" : "LOSS"}
              </span>
            )}
          </div>
        </a>
        {others.length > 0 && (
          <div className="border-t border-lol-border/40 px-4 py-2 text-caption text-lol-text">
            <ol start={2}>
              {others.map((entry, i) => (
                <li key={i}>
                  <a
                    {...recordLink(entry)}
                    className="flex items-center gap-2 rounded-item py-2 hover:bg-card-active"
                    title={`${getChampionName(champions, entry.championId)} · ${when(entry)}`}
                  >
                    <span>{places.findIndex(({ value }) => value === entry.value) + 1}</span>
                    {account ? (
                      <SummonerIcon iconId={entry.profileIcon} size={24} />
                    ) : (
                      <ChampionIcon championId={entry.championId} size={24} />
                    )}
                    <div className="min-w-0 flex-1">{player(entry)}</div>
                    {key === "bestWinRate" && <span>{entry.games} games</span>}
                    <b className="tabular-nums text-lol-text-bright">{show(card, entry)}</b>
                  </a>
                </li>
              ))}
            </ol>
          </div>
        )}
      </article>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <nav
        ref={filters}
        aria-label="Record groups"
        className="sticky top-0 z-20 flex flex-wrap gap-1 rounded-panel bg-lol-card p-2"
      >
        {[{ id: "", title: "All records" }, ...LADDER_RECORD_GROUPS].map(({ id, title }) => (
          <FilterChip
            key={id}
            active={category === id}
            onClick={() => {
              setCategory(id);
              filters.current?.closest("main")?.scrollTo({ top: 0, behavior: behavior() });
            }}
          >
            {title}
          </FilterChip>
        ))}
      </nav>
      {!category && top.length > 0 && (
        <section>
          <Title
            aside={
              top.length > 2 && (
                <span className="flex gap-1">
                  {[-1, 1].map((dir) => (
                    <button
                      type="button"
                      key={dir}
                      aria-label={dir < 0 ? "Previous top records" : "Next top records"}
                      onClick={() =>
                        strip.current?.scrollBy({
                          left: dir * strip.current.clientWidth,
                          behavior: behavior(),
                        })
                      }
                      className="size-9 rounded-item bg-card-active text-section text-lol-text-bright hover:bg-white/20"
                    >
                      {dir < 0 ? "‹" : "›"}
                    </button>
                  ))}
                </span>
              )
            }
          >
            Top records
          </Title>
          <div
            ref={strip}
            className="grid snap-x snap-mandatory auto-cols-[80%] grid-flow-col gap-3 overflow-x-auto [scrollbar-width:none] md:auto-cols-[calc((100%-0.75rem)/2)] xl:auto-cols-[calc((100%-2.25rem)/4)]"
          >
            {top.map((card) => {
              const entry = best(card);
              return (
                <a
                  key={card[0]}
                  {...link(entry)}
                  className="flex snap-start flex-col gap-2 rounded-panel border border-line bg-lol-card p-3 text-lol-text-bright hover:border-line-hover"
                >
                  <span className="font-semibold">{card[1]}</span>
                  <strong className="text-section leading-tight tracking-tight tabular-nums">
                    {show(card, entry)}
                  </strong>
                  <span className="flex min-w-0 items-center gap-2 text-caption text-lol-text">
                    <ChampionIcon
                      championId={entry.championId}
                      size={24}
                      className="shrink-0 rounded-tile"
                    />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {entry.gameName} · {getChampionName(champions, entry.championId)} ·{" "}
                      {when(entry)}
                    </span>
                  </span>
                </a>
              );
            })}
          </div>
        </section>
      )}
      {!category && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
          <section className="min-w-0 rounded-panel bg-lol-card p-4">
            <Title>Recently broken</Title>
            {!broken.length && (
              <p className="text-body text-lol-text">No previous results to compare.</p>
            )}
            {broken.map(({ card, current, previous }) => (
              <div key={card[0]} className="border-t border-line py-2.5">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
                  <h3 className="text-body font-semibold text-lol-text-bright">{card[1]}</h3>
                  <span className="text-caption text-lol-text">
                    {formatFullDate(current.playedMs)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[current, previous].map((e, index) => (
                    <a
                      key={index}
                      {...link(e)}
                      title={formatFullDate(e.playedMs)}
                      className="flex min-w-0 flex-wrap items-center gap-2 rounded-item text-caption text-lol-text hover:bg-card-active"
                    >
                      <ChampionIcon championId={e.championId} size={36} />
                      <div className="min-w-0 flex-1">
                        {player(e)}
                        {getChampionName(champions, e.championId)}
                      </div>
                      <div>
                        {index ? "Previous" : "New"}
                        <strong
                          className={`block text-body tabular-nums ${index ? "text-lol-text-bright" : "text-lol-win"}`}
                        >
                          {show(card, e)}
                        </strong>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </section>
          <section className="min-w-0 rounded-panel bg-lol-card p-4">
            <Title>Record holders</Title>
            <ol>
              {holderRanks
                .filter(
                  ([, row], i) => i < 5 || row.titles.length === holderRanks[4][1].titles.length,
                )
                .map(([id, { entry, titles }]) => (
                  <li
                    key={id}
                    className="flex items-center gap-3 border-t border-line py-3 text-lol-text"
                  >
                    {holderRanks.findIndex(([, row]) => row.titles.length === titles.length) + 1}
                    <SummonerIcon iconId={entry.profileIcon} size={36} />
                    <div className="min-w-0 flex-1">
                      {player(entry)}
                      <span className="line-clamp-2 text-caption" title={titles.join(" · ")}>
                        {titles.join(" · ")}
                      </span>
                    </div>
                    <b className="text-title text-accent">{titles.length}</b>
                  </li>
                ))}
            </ol>
          </section>
        </div>
      )}
      {LADDER_RECORD_GROUPS.filter((group) => !category || group.id === category).map(
        ({ id, title, note, stats }) => {
          const missing = stats.filter(
            (card) =>
              !isMatchLength(card[0]) &&
              !isAccountRecord(card[0]) &&
              !hasRecord(card) &&
              (card[0].startsWith("raw_") || showEmptyRecord(card[0])),
          );
          return (
            <section key={id}>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id={`online-${id}`}
                  tabIndex={-1}
                  className="text-section font-semibold text-lol-text-bright"
                >
                  {title}
                </h2>
                <span className="text-caption text-lol-text">{note}</span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,350px),1fr))] items-start gap-4">
                {stats.map(recordCard)}
              </div>
              {missing.length > 0 && (
                <details className="mt-3 rounded-card bg-lol-card px-4 py-3 text-body text-lol-text">
                  <summary className="cursor-pointer font-semibold hover:text-lol-text-bright">
                    No record yet ({missing.length})
                  </summary>
                  <ul className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
                    {missing.map(([key, label, hint]) => (
                      <li key={key} className="rounded-item bg-black/25 p-3">
                        <b className="block text-lol-text-bright">{label}</b>
                        <span className="text-caption">
                          {key.startsWith("raw_") ? "Highest observed value" : hint}
                          {!key.startsWith("raw_") &&
                            data.partialSources?.includes(key) &&
                            " · Partial source"}
                        </span>
                        {coverage(key)}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          );
        },
      )}
      {!category && (
        <section className="rounded-panel bg-lol-card p-4">
          <Title>Multikills</Title>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Object.entries(multi).map(([key, label]) => {
              const count = data.multikills[key as keyof typeof multi];
              return (
                <div
                  key={key}
                  className="flex flex-col-reverse gap-2 rounded-card bg-black/25 p-4 text-center"
                >
                  <dt className="text-title text-lol-text">
                    {label}
                    <span className="block text-caption">
                      {(count / data.totalGames).toFixed(2)} per game
                    </span>
                  </dt>
                  <dd className="text-section font-semibold text-lol-text-bright">
                    {formatNumber(count)}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}
    </div>
  );
}

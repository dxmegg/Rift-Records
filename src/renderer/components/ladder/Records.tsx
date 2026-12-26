import { useRef } from "react";
import {
  LADDER_RECORD_GROUPS,
  LADDER_SITE_URL,
  riotIdKey,
  type LadderMode,
  type LadderPeriod,
  type LadderRecords,
  type LadderRecordCard,
  type LadderRecordEntry,
} from "../../../shared/ladder";
import { formatNumber, formatDuration, formatDate, formatKDA } from "../../lib/format";
import { formatPeak, showEmptyRecord } from "../../lib/liveStats";
import { motionOff } from "../../lib/motion";
import { recordCategories } from "../../lib/gamePalettes";
import { CHAMPION_SPLASH_URL } from "../../lib/constants";
import { getChampionName, useChampionData } from "../../hooks/useChampions";
import ChampionIcon from "../ChampionIcon";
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
    { label: "Pentakills", value: formatNumber(data.multikills.pentas), sub: "in this period" },
    {
      label: "Best win streak",
      value: String(data.records.winStreak?.[0]?.value ?? "—"),
      sub: "games in a row",
    },
    {
      label: "Latest record",
      value: latest[1],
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
  period,
  mode,
}: {
  data: LadderRecords;
  own: ReadonlySet<string>;
  period: LadderPeriod;
  mode: LadderMode;
}) {
  const champions = useChampionData();
  const strip = useRef<HTMLDivElement>(null);
  const best = ([key]: LadderRecordCard) => data.records[key]?.[0];
  const hasRecord = (card: LadderRecordCard) => best(card)?.value > 0;
  const held = cards.filter(hasRecord);
  if (!held.length) return <EmptyState text="No records in this period." variant="roomy" />;
  const top = featured.flatMap((key) => held.filter(([id]) => id === key));
  const holders = new Map<number, string[]>();
  for (const card of held) {
    const id = best(card).championId;
    holders.set(id, [...(holders.get(id) ?? []), card[1]]);
  }
  const link = ({ platform, gameId }: LadderRecordEntry) => ({
    href: `${LADDER_SITE_URL}/#match?${new URLSearchParams({ platform, gameId: String(gameId), period, mode })}`,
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
  const splash = (id: number, highlight = false) => {
    const art = champions[id]?.key;
    return (
      art && (
        <img
          alt=""
          loading="lazy"
          src={CHAMPION_SPLASH_URL(art)}
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity ${
            highlight
              ? "object-top opacity-80 group-hover:opacity-100 [mask-image:linear-gradient(black,transparent)]"
              : "object-[70%_20%] opacity-40 group-hover:opacity-70 [mask-image:linear-gradient(90deg,transparent,black_70%)]"
          }`}
        />
      )
    );
  };

  function recordCard(card: LadderRecordCard) {
    const [key, title, hint] = card;
    const [first, ...others] = data.records[key] ?? [];
    if (!first || first.value <= 0) return null;
    return (
      <article key={key} className="min-w-0 overflow-hidden rounded-panel bg-lol-card">
        <a
          {...link(first)}
          title="Open the match on Rift Ladder"
          className="on-art group relative flex min-h-56 flex-col justify-between gap-5 p-5 hover:bg-card-active"
        >
          {splash(first.championId)}
          <div className="relative">
            <h3 className="font-display text-title font-semibold text-lol-text-bright">{title}</h3>
            <p className="text-caption text-lol-text">{hint}</p>
          </div>
          <div className="relative font-display text-[clamp(32px,2.4vw,48px)] font-semibold leading-none tracking-tight break-words text-lol-text-bright tabular-nums">
            {show(card, first)}
            {key !== "deaths" && key !== "lossStreak" && (
              <i
                aria-hidden
                className="ml-2.5 inline-block size-[0.43em] bg-lavender [clip-path:polygon(50%_0,64%_36%,100%_50%,64%_64%,50%_100%,36%_64%,0_50%,36%_36%)]"
              />
            )}
          </div>
          <div className="relative flex items-center gap-2.5 text-caption text-lol-text">
            <ChampionIcon championId={first.championId} size={46} className="rounded-tile" />
            <div className="min-w-0 flex-1">
              <div className="text-body">{player(first)}</div>
              <div>
                {getChampionName(champions, first.championId)} ·{" "}
                {formatKDA(first.kills, first.deaths, first.assists)}
              </div>
              {when(first)}
            </div>
            {!first.since && (
              <span
                className={`rounded-tile px-1.5 py-0.5 font-bold ${first.win ? "bg-lol-win/15 text-lol-win" : "bg-lol-loss/15 text-lol-loss-text"}`}
              >
                {first.win ? "WIN" : "LOSS"}
              </span>
            )}
          </div>
        </a>
        {others.length > 0 && (
          <details className="border-t border-lol-border/40 px-4 py-2 text-caption text-lol-text">
            <summary className="cursor-pointer py-1 font-semibold hover:text-lol-text-bright">
              {others.length === 1 ? "Place 2" : `Places 2–${others.length + 1}`}
            </summary>
            <ol start={2}>
              {others.map((entry, i) => (
                <li key={i}>
                  <a
                    {...link(entry)}
                    className="flex items-center gap-2 rounded-item py-2 hover:bg-card-active"
                    title={`${getChampionName(champions, entry.championId)} · ${when(entry)}`}
                  >
                    <span>{i + 2}</span>
                    <ChampionIcon championId={entry.championId} size={24} />
                    <div className="min-w-0 flex-1">{player(entry)}</div>
                    <b className="tabular-nums text-lol-text-bright">{show(card, entry)}</b>
                  </a>
                </li>
              ))}
            </ol>
          </details>
        )}
      </article>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {top.length > 0 && (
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
            className="grid snap-x snap-mandatory auto-cols-[calc((100%-1rem)/2)] grid-flow-col gap-4 overflow-x-auto [scrollbar-width:none] xl:auto-cols-[calc((100%-3rem)/4)]"
          >
            {top.map((card) => {
              const entry = best(card);
              return (
                <a
                  key={card[0]}
                  {...link(entry)}
                  className="on-art group relative flex aspect-[1.15] min-h-52 snap-start flex-col justify-end overflow-hidden rounded-panel bg-lol-card p-5 text-lol-text-bright"
                >
                  {splash(entry.championId, true)}
                  <span className="relative font-semibold">{card[1]}</span>
                  <strong className="relative text-[clamp(32px,2.7vw,56px)] leading-tight tracking-tight tabular-nums">
                    {show(card, entry)}
                  </strong>
                  <span className="relative text-caption [overflow-wrap:anywhere]">
                    {entry.gameName} · {getChampionName(champions, entry.championId)} ·{" "}
                    {when(entry)}
                  </span>
                </a>
              );
            })}
          </div>
        </section>
      )}
      <nav
        aria-label="Record groups"
        className="sticky top-0 z-20 flex flex-wrap gap-1 rounded-panel bg-lol-card p-3"
      >
        {LADDER_RECORD_GROUPS.map(({ id, title }) => (
          <button
            type="button"
            key={id}
            onClick={(event) => {
              const heading = document.getElementById(`online-${id}`);
              if (!heading) return;
              // The sticky bar starts below the main pane's 16px top padding.
              heading.style.scrollMarginTop = `${(event.currentTarget.parentElement?.offsetHeight ?? 0) + 28}px`;
              heading.focus({ preventScroll: true });
              heading.scrollIntoView({ behavior: behavior() });
            }}
            className="flex items-center gap-1.5 rounded-item bg-card-active px-2.5 py-1.5 text-caption font-semibold text-lol-text hover:text-lol-text-bright"
          >
            <i
              className="size-2 rounded-full"
              style={{ backgroundColor: recordCategories[id === "teamwork" ? "objectives" : id] }}
            />
            {title}
          </button>
        ))}
      </nav>
      {LADDER_RECORD_GROUPS.map(({ id, title, note, stats }) => {
        const missing = stats.filter((card) => !hasRecord(card) && showEmptyRecord(card[0]));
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
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] items-start gap-4">
              {stats.map(recordCard)}
            </div>
            {missing.length > 0 && (
              <details className="mt-3 rounded-card bg-lol-card px-4 py-3 text-body text-lol-text">
                <summary className="cursor-pointer font-semibold hover:text-lol-text-bright">
                  No record yet in this period ({missing.length})
                </summary>
                <ul className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
                  {missing.map(([key, label, hint]) => (
                    <li key={key} className="rounded-item bg-black/25 p-3">
                      <b className="block text-lol-text-bright">{label}</b>
                      <span className="text-caption">{hint}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        );
      })}
      <section className="rounded-panel bg-lol-card p-4">
        <Title>Record holders</Title>
        <ol className="space-y-1.5">
          {[...holders]
            .sort((a, b) => b[1].length - a[1].length)
            .slice(0, 5)
            .map(([id, titles], i) => (
              <li
                key={id}
                className="flex items-center gap-3 rounded-card bg-black/25 px-3 py-2 text-lol-text"
              >
                {i + 1}
                <ChampionIcon championId={id} size={46} />
                <div className="flex-1">
                  <b className="block text-lol-text-bright">{getChampionName(champions, id)}</b>
                  <span className="text-caption">{titles.join(" · ")}</span>
                </div>
                <b className="text-title text-accent">{titles.length}</b>
              </li>
            ))}
        </ol>
      </section>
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
    </div>
  );
}

import { LoadingSkeleton } from "./LoadingSkeleton";
import { CountUp } from "./CountUp";
import { motionOff } from "../lib/motion";
import { useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type {
  AccountListItem,
  RecordMatchRef,
  RecordsData,
  StatRecord,
  StreakRecord,
} from "../lib/types";
import { getChampionName, useChampionData } from "../hooks/useChampions";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { formatDate, formatDuration, formatKDA, formatNumber } from "../lib/format";
import ChampionIcon from "./ChampionIcon";
import HoverCard from "./HoverCard";
import { FilterSelect } from "./FilterSelect";
import QueueSelect, { queueLabel, scopeLabel } from "./QueueSelect";
import { StatHeader, CHIP } from "./StatHeader";
import { Title } from "./live/shared";
import { PEAK_ROWS, formatPeak } from "../lib/liveStats";
import { hasVision, qualityMode } from "../../shared/queues";
import { recordCategories } from "../lib/gamePalettes";

const ROW = "rounded-card border border-lol-border/40 bg-black/25";
const DURATION_KEYS = new Set([
  "fastestWin",
  "fastestLoss",
  "longestGame",
  "fastestPentakill",
  "longestAlive",
]);

// Champion stats for the Raw Numbers group, headline ones first. Penetration multipliers and the
// scoreboard counters (kills, level, CS...) are left out.
const RAW_STATS = [
  "abilityPower",
  "attackDamage",
  "lifeSteal",
  "omnivamp",
  "moveSpeed",
  "attackSpeed",
  "abilityHaste",
  "maxHealth",
  "armor",
  "magicResist",
  "critChance",
  "critDamage",
  "physicalLethality",
  "magicLethality",
  "magicPenetrationFlat",
  "effectiveHpPhysical",
  "effectiveHpMagic",
  "tenacity",
  "physicalVamp",
  "spellVamp",
  "healShieldPower",
  "healthRegenRate",
  "attackRange",
  "resourceMax",
  "resourceRegenRate",
  "itemValue",
  "gold",
];

function formatValue(key: string, value: number): string {
  if (DURATION_KEYS.has(key)) return formatDuration(value);
  if (["kda", "csPerMinute", "damagePerGold", "takedownsPerMinute"].includes(key))
    return value.toFixed(2);
  if (key === "ccTime" || key === "ccDealt") return formatDuration(Math.round(value));
  if (key === "damageShare" || key === "killParticipation") return `${Math.round(value)}%`;
  if (key === "winStreak" || key === "lossStreak") return `${value} games`;
  return formatNumber(Math.round(value));
}

// Vision records mean nothing where the mode has no vision game (Mayhem, ARAM, Arena)
const VISION_KEYS = new Set(["visionScore", "wardsPlaced", "wardsKilled"]);
// Arena has no minions
const CS_KEYS = new Set(["cs", "csPerMinute"]);
const shownIn = (key: string, scopedQueue: number | undefined) =>
  (hasVision(scopedQueue) || !VISION_KEYS.has(key)) &&
  (qualityMode(scopedQueue) !== "arena" || !CS_KEYS.has(key)) &&
  // Snowball is an ARAM summoner spell
  (key !== "snowballsHit" || !["arena", "sr"].includes(qualityMode(scopedQueue) ?? ""));

type Entry = {
  key: string;
  label: string;
  hint: string;
  value: string;
  match: RecordMatchRef;
  // Streaks span several games, so they show a range instead of one date
  when?: string;
};

// color: the category dot in the chips and beside the section title, nothing else
type Group = { id: string; title: string; note: string; color: string; entries: Entry[] };

function buildGroups(data: RecordsData, scopedQueue: number | undefined): Group[] {
  const { bests } = data;
  // A record of zero ("most wards placed: 0") is not a record
  const stat = (
    key: string,
    label: string,
    hint: string,
    record: StatRecord | null | undefined,
  ): Entry | null =>
    record && record.value != null && record.value > 0
      ? { key, label, hint, value: formatValue(key, record.value), match: record.match }
      : null;
  const streak = (
    key: string,
    label: string,
    hint: string,
    record: StreakRecord | null,
  ): Entry | null =>
    record && record.length > 1
      ? {
          key,
          label,
          hint,
          value: formatValue(key, record.length),
          match: record.match,
          when: `${formatDate(record.start)} – ${formatDate(record.end)}`,
        }
      : null;
  const kda = stat("kda", "Best KDA", "kills and assists per death", bests.kda);
  if (kda && bests.kda?.perfect) kda.value = "Perfect";
  const extra = (key: string, label: string, hint: string) =>
    stat(key, label, hint, data.extras?.[key]);
  const raw = RAW_STATS.map((key): Entry | null => {
    const row = PEAK_ROWS.find((r) => r.key === key)!;
    const record = data.rawStats?.[key];
    return record && record.value > 0
      ? {
          key: `raw:${key}`,
          label: `Highest ${row.label.toLowerCase()}`,
          hint: "peak reached in a game",
          value: formatPeak(record.value, row.fmt),
          match: record.match,
        }
      : null;
  });

  const groups: Array<Omit<Group, "entries"> & { entries: Array<Entry | null> }> = [
    {
      id: "combat",
      title: "Combat",
      note: "Fighting in a single game",
      color: recordCategories.combat,
      entries: [
        stat("kills", "Most kills", "in one game", bests.kills),
        stat("assists", "Most assists", "in one game", bests.assists),
        kda,
        stat("killingSpree", "Longest killing spree", "kills without dying", bests.killingSpree),
        stat("score", "Highest score", "out of 100", bests.score),
        stat("deaths", "Most deaths", "we don't talk about it", bests.deaths),
        extra("takedowns", "Most takedowns", "kills + assists"),
        extra("doubleKills", "Most double kills", "in one game"),
        extra("tripleKills", "Most triple kills", "in one game"),
        extra("quadraKills", "Most quadra kills", "in one game"),
        extra("pentaKills", "Most pentakills", "in one game"),
        extra("longestAlive", "Longest time alive", "without dying"),
        extra("soloKills", "Most solo kills", "without help"),
        extra("takedownsPerMinute", "Best takedowns/min", "kills + assists pace"),
        extra("shutdown", "Biggest shutdown", "bounty gold from one kill"),
        extra("killParticipation", "Best kill participation", "share of team kills"),
      ],
    },
    {
      id: "damage",
      title: "Damage & durability",
      note: "Dealt, soaked and healed",
      color: recordCategories.damage,
      entries: [
        stat("damage", "Most damage", "to champions", bests.damage),
        stat("totalDamage", "Most total damage", "everything you hit", bests.totalDamage),
        stat("trueDamage", "Most true damage", "ignores resistances", bests.trueDamage),
        stat("criticalStrike", "Biggest crit", "single hit", bests.criticalStrike),
        stat("damageTaken", "Most damage taken", "front line work", bests.damageTaken),
        stat("healing", "Most healing", "in one game", bests.healing),
        extra("selfMitigated", "Most damage mitigated", "blocked by resistances and shields"),
        extra("damagePerMinute", "Best damage/min", "to champions"),
        extra("takenPerMinute", "Most damage taken/min", "front line pace"),
        extra("damageShare", "Highest damage share", "of your team's damage to champions"),
        extra("physicalDamage", "Most physical damage", "to champions"),
        extra("magicDamage", "Most magic damage", "to champions"),
        extra("physicalTaken", "Most physical damage taken", "in one game"),
        extra("magicTaken", "Most magic damage taken", "in one game"),
        extra("trueTaken", "Most true damage taken", "in one game"),
        extra("physicalDamageAll", "Most total physical damage", "everything you hit"),
        extra("magicDamageAll", "Most total magic damage", "everything you hit"),
        extra("trueDamageAll", "Most total true damage", "everything you hit"),
      ],
    },
    {
      id: "economy",
      title: "Economy & farming",
      note: "Gold and creeps",
      color: recordCategories.economy,
      entries: [
        stat("gold", "Most gold", "earned in one game", bests.gold),
        stat("cs", "Most CS", "creeps killed", bests.cs),
        stat("csPerMinute", "Best CS/min", "farming pace", bests.csPerMinute),
        extra("comeback", "Biggest comeback", "gold behind before winning"),
        stat("goldPerMinute", "Best gold/min", "income pace", data.goldPerMinute),
        stat("damagePerGold", "Best damage per gold", "to champions", data.damagePerGold),
        extra("goldSpent", "Most gold spent", "in one game"),
      ],
    },
    {
      id: "objectives",
      title: "Vision & objectives",
      note: "Map play",
      color: recordCategories.objectives,
      entries: [
        stat("turretDamage", "Most turret damage", "to towers", data.turretDamage),
        stat("objectiveDamage", "Most objective damage", "all objectives", data.objectiveDamage),
        stat("visionScore", "Highest vision score", "in one game", data.visionScore),
        stat("turretKills", "Most turrets destroyed", "in one game", data.turretKills),
        stat("ccTime", "Most crowd control", "time spent on others", data.ccTime),
        stat("wardsPlaced", "Most wards placed", "in one game", data.wardsPlaced),
        extra("wardsKilled", "Most wards destroyed", "in one game"),
      ],
    },
    {
      id: "teamwork",
      title: "Abilities & teamwork",
      note: "Spells, saves and support",
      color: recordCategories.objectives,
      entries: [
        extra("allyHealing", "Most ally healing", "healing on teammates"),
        extra("allyShielding", "Most ally shielding", "shields on teammates"),
        extra("saves", "Most allies saved", "from death"),
        extra("ccDealt", "Most total crowd control", "on any target"),
        extra("skillshotsHit", "Most skillshots hit", "in one game"),
        extra("skillshotsDodged", "Most skillshots dodged", "in one game"),
        extra("snowballsHit", "Most snowballs hit", "in one game"),
        extra("spellCasts", "Most abilities cast", "in one game"),
        extra("summonerCasts", "Most summoner spells cast", "in one game"),
        extra("pings", "Most pings", "in one game"),
      ],
    },
    {
      id: "time",
      title: "Streaks & game length",
      note: "Runs, marathons and stomps",
      color: recordCategories.time,
      entries: [
        streak("winStreak", "Longest win streak", "wins in a row", data.winStreak),
        streak("lossStreak", "Longest loss streak", "losses in a row", data.lossStreak),
        stat("fastestWin", "Fastest win", "shortest victory", bests.fastestWin),
        stat("fastestLoss", "Fastest loss", "shortest defeat", bests.fastestLoss),
        stat("longestGame", "Longest game", "either result", bests.longestGame),
        stat("fastestPentakill", "Fastest pentakill", "game time", data.fastestPentakill),
        stat("flawlessAce", "Deathless defeat", "best score without dying", data.flawlessAce),
      ],
    },
    {
      id: "raw",
      title: "Raw Numbers",
      note: "Highest champion stats, from games played with the app open",
      color: recordCategories.raw,
      entries: raw,
    },
  ];
  return groups
    .map((group) => ({
      ...group,
      entries: group.entries.filter((e): e is Entry => e !== null && shownIn(e.key, scopedQueue)),
    }))
    .filter((group) => group.entries.length > 0);
}

// Records nobody wants to hold get no star
const UNWANTED_RECORDS = new Set(["deaths", "lossStreak", "fastestLoss"]);

function RecordCard({ entry }: { entry: Entry }) {
  const champions = useChampionData();
  const { match } = entry;
  const splash = champions[match.champion_id]?.key;
  return (
    <Link
      to={`/match/${match.game_id}`}
      title="Open the match"
      className="on-art group relative flex min-w-0 flex-col justify-between gap-5 min-h-56 overflow-hidden rounded-panel bg-lol-card p-6 transition-colors hover:bg-card-active"
    >
      {splash && (
        <img
          src={CHAMPION_SPLASH_URL(splash)}
          alt=""
          loading="lazy"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover object-[70%_20%] opacity-40 transition-opacity [mask-image:linear-gradient(90deg,transparent,black_70%)] group-hover:opacity-70"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      <div className="relative">
        <div className="font-display text-title font-semibold text-lol-text-bright">
          {entry.label}
        </div>
        <div className="text-caption text-lol-text">{entry.hint}</div>
      </div>
      <div className="relative font-display break-words text-[clamp(32px,2.4vw,48px)] font-semibold tracking-tight leading-none tabular-nums text-lol-text-bright">
        <CountUp value={entry.value} />
        {!UNWANTED_RECORDS.has(entry.key) && (
          <i
            aria-hidden
            className="ml-2.5 inline-block h-[0.43em] w-[0.43em] bg-lavender [clip-path:polygon(50%_0,64%_36%,100%_50%,64%_64%,50%_100%,36%_64%,0_50%,36%_36%)]"
          />
        )}
      </div>
      <div className="relative flex items-center gap-2.5">
        <ChampionIcon championId={match.champion_id} size={50} className="rounded-tile" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap text-body font-semibold text-lol-text-bright">
            {getChampionName(champions, match.champion_id)}
            <span className="ml-2 font-normal tabular-nums text-lol-text">
              {formatKDA(match.kills, match.deaths, match.assists)}
            </span>
          </div>
          <div className="text-caption text-lol-text [overflow-wrap:anywhere]">
            {entry.when ?? `${formatDate(match.game_creation)} · ${queueLabel(match.queue_id)}`}
          </div>
        </div>
        {!entry.when && (
          <span
            className={`rounded-tile px-1.5 py-0.5 text-caption font-bold ${
              match.win ? "bg-lol-win/15 text-lol-win" : "bg-lol-loss/15 text-lol-loss-text"
            }`}
          >
            {match.win ? "WIN" : "LOSS"}
          </span>
        )}
      </div>
    </Link>
  );
}

// Scrolls to a section and puts keyboard focus on its heading, so Tab continues from there
function jumpTo(id: string) {
  const heading = document.getElementById(`records-${id}-title`);
  if (!heading) return;
  const still = motionOff();
  heading.focus({ preventScroll: true });
  heading
    .closest("section")
    ?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
}

function aside(text: string) {
  return <span className="text-caption text-lol-text">{text}</span>;
}

// Record names shown under a holder; the rest are in the hover card
const SHOWN_HOLDER_RECORDS = 3;

// Which champions own the most records
function RecordHolders({ groups }: { groups: Group[] }) {
  const champions = useChampionData();
  const held = new Map<number, string[]>();
  for (const entry of groups.flatMap((g) => g.entries)) {
    held.set(entry.match.champion_id, [...(held.get(entry.match.champion_id) ?? []), entry.label]);
  }
  const top = [...held.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 5);
  return (
    <section className="app-tile min-w-0">
      <Title aside={aside("champions with the most records")}>Record holders</Title>
      <div className="flex flex-col gap-1.5">
        {top.map(([id, labels], index) => {
          // "+1 more" would hide a name in the space it takes, so cut only from two hidden names
          const cut = labels.length > SHOWN_HOLDER_RECORDS + 1;
          return (
            <Link
              key={id}
              to={`/champions/${id}`}
              // The hover card is mouse-only; this gives keyboard and screen reader users the full list
              aria-label={`${getChampionName(champions, id)}: ${labels.length} records, ${labels.join(", ")}`}
              className={`flex items-center gap-3 px-3 py-2 transition-colors hover:bg-white/[0.04] ${ROW}`}
            >
              <span className="w-4 font-display text-body font-bold text-fg-subtle">
                {index + 1}
              </span>
              <ChampionIcon championId={id} size={46} className="rounded-tile" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-card font-bold text-lol-text-bright">
                  {getChampionName(champions, id)}
                </div>
                <div className="text-caption text-lol-text [overflow-wrap:anywhere]">
                  {(cut ? labels.slice(0, SHOWN_HOLDER_RECORDS) : labels).join(" · ")}
                  {cut && (
                    <>
                      {" · "}
                      <HoverCard
                        width={260}
                        content={
                          <ul className="flex flex-col gap-1 text-caption text-lol-text">
                            {labels.map((label) => (
                              <li key={label}>{label}</li>
                            ))}
                          </ul>
                        }
                      >
                        <span className="text-lol-text-bright underline decoration-dotted underline-offset-2">
                          +{labels.length - SHOWN_HOLDER_RECORDS} more
                        </span>
                      </HoverCard>
                    </>
                  )}
                </div>
              </div>
              <span className="font-display text-section font-bold tabular-nums text-lol-gold">
                {labels.length}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function ListRow({
  gameId,
  championId,
  title,
  sub,
  value,
}: {
  gameId?: string;
  championId?: number;
  title: string;
  sub: string;
  value?: ReactNode;
}) {
  const body = (
    <>
      {championId !== undefined ? (
        <ChampionIcon championId={championId} size={46} className="rounded-tile" />
      ) : (
        <span className="h-[46px] w-[46px] shrink-0 rounded-tile border border-lol-border/60" />
      )}
      <div className="min-w-0 flex-1">
        <div className="font-display text-title font-bold text-lol-text-bright [overflow-wrap:anywhere]">
          {title}
        </div>
        <div className="text-caption text-lol-text">{sub}</div>
      </div>
      {value}
    </>
  );
  const className = `flex items-center gap-3 px-3 py-2 ${ROW}`;
  return gameId ? (
    <Link
      to={`/match/${gameId}`}
      className={`${className} transition-colors hover:bg-white/[0.04]`}
    >
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

const MULTIKILLS = [
  ["doubles", "Double kills"],
  ["triples", "Triple kills"],
  ["quadras", "Quadra kills"],
  ["pentakills", "Pentakills"],
] as const;

function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="app-tile text-center">
      <p className="text-body font-semibold text-lol-text-bright">{title}</p>
      {children}
    </div>
  );
}

export function RecordsView({
  data,
  error,
  onRetry,
  refreshing,
  accountName,
  queue,
  scopedQueue,
  onQueueChange,
  account,
  accounts,
  onAccountChange,
}: {
  data: RecordsData | null;
  error: string | null;
  onRetry: () => Promise<void>;
  refreshing?: boolean;
  accountName?: string;
  queue: number | undefined;
  // The queue or mode scope the records were loaded for
  scopedQueue: number | undefined;
  onQueueChange: (queue: number | undefined) => void;
  account: string | undefined;
  accounts: AccountListItem[];
  onAccountChange: (account: string | undefined) => void;
}) {
  const champions = useChampionData();
  const ready = !!data && data.totalGames > 0 && !error;
  const groups = ready ? buildGroups(data, scopedQueue) : [];
  const count = groups.reduce((n, g) => n + g.entries.length, 0);
  const recent = ready
    ? (data.recentlyBroken ?? []).filter((r) => shownIn(r.key, scopedQueue))
    : [];
  const latest = recent[0];
  const entries = groups.flatMap((group) => group.entries);
  const featured = [
    "damage",
    "score",
    "gold",
    "healing",
    "kills",
    "assists",
    "damageTaken",
    "cs",
  ].flatMap((key) => entries.filter((entry) => entry.key === key));
  const stripRef = useRef<HTMLDivElement>(null);
  const scrollStrip = (dir: number) =>
    stripRef.current?.scrollBy({
      left: dir * stripRef.current.clientWidth,
      behavior: motionOff() ? "auto" : "smooth",
    });
  const accountLabel = accountName ?? (account ? "Selected account" : "All accounts");

  return (
    <div className="flex min-h-full w-full flex-col gap-5">
      <StatHeader
        large
        variant="inline"
        title="Personal Best"
        titleSpacing="normal"
        compactSubtitle
        artKey="Jhin"
        chips={
          <>
            <span className={CHIP}>
              <span className="h-1.5 w-1.5 rounded-full bg-lavender" />
              {scopedQueue == null ? "All matches" : scopeLabel(scopedQueue)}
            </span>
            <span className={CHIP}>{accountLabel}</span>
          </>
        }
        subtitle={
          account ? `Personal bests for ${accountLabel}` : "Personal bests across all accounts"
        }
        stats={[
          {
            label: "Records held",
            value: ready ? String(count) : "—",
            sub: ready ? `from ${formatNumber(data.totalGames)} games` : undefined,
          },
          {
            label: "Pentakills",
            value:
              ready && data.multikillTotals ? formatNumber(data.multikillTotals.pentakills) : "—",
            sub: "lifetime",
          },
          {
            label: "Best win streak",
            value: ready && data.winStreak ? String(data.winStreak.length) : "—",
            sub: "games in a row",
          },
          {
            label: "Latest record",
            value: entries.find((e) => e.key === latest?.key)?.label ?? latest?.label ?? "—",
            sub: latest ? formatDate(latest.gameCreation) : undefined,
          },
        ]}
      />
      {featured.length > 0 && (
        <section className="mt-10 [&_h2]:text-section">
          <Title
            aside={
              // Two cards fit below xl, four from there on
              featured.length > 2 && (
                <span className={`flex gap-1 ${featured.length > 4 ? "" : "xl:hidden"}`}>
                  {[-1, 1].map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      aria-label={dir < 0 ? "Previous personal bests" : "Next personal bests"}
                      onClick={() => scrollStrip(dir)}
                      className="h-9 w-9 rounded-item bg-card-active text-section leading-none text-lol-text-bright transition-colors hover:bg-white/20"
                    >
                      {dir < 0 ? "‹" : "›"}
                    </button>
                  ))}
                </span>
              )
            }
          >
            Personal bests
          </Title>
          <div
            ref={stripRef}
            className="grid snap-x snap-mandatory auto-cols-[calc((100%-1rem)/2)] grid-flow-col gap-4 overflow-x-auto [scrollbar-width:none] xl:auto-cols-[calc((100%-3rem)/4)]"
          >
            {featured.map(({ key, label, value, match }) => {
              const splash = champions[match.champion_id]?.key;
              return (
                <Link
                  key={key}
                  to={`/match/${match.game_id}`}
                  className="on-art group relative flex aspect-[1.15] min-h-52 snap-start flex-col justify-end overflow-hidden rounded-panel bg-lol-card p-5 text-lol-text-bright"
                >
                  {splash && (
                    <img
                      alt=""
                      src={CHAMPION_SPLASH_URL(splash)}
                      className="absolute inset-0 h-full w-full object-cover object-top opacity-80 transition-opacity group-hover:opacity-100 [mask-image:linear-gradient(black,transparent)]"
                    />
                  )}
                  <span className="relative font-semibold">
                    {key === "score" ? "Rift Rating" : label}
                  </span>
                  <strong className="relative text-[clamp(32px,2.7vw,56px)] leading-tight tracking-tight">
                    {value}
                  </strong>
                  <span className="relative text-caption">
                    {getChampionName(champions, match.champion_id)} ·{" "}
                    {formatDate(match.game_creation)}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}
      <div
        data-surface="operate"
        className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 rounded-panel bg-lol-card p-3"
      >
        <nav className="flex flex-wrap items-center gap-1" aria-label="Record groups">
          {groups.map((group) => (
            <button
              type="button"
              key={group.id}
              onClick={() => jumpTo(group.id)}
              className="flex items-center gap-1.5 rounded-item bg-card-active px-2.5 py-1.5 text-caption font-semibold text-lol-text transition-colors hover:text-lol-text-bright"
            >
              <i className="h-2 w-2 rounded-full" style={{ backgroundColor: group.color }} />
              {group.title}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <QueueSelect value={queue} onChange={onQueueChange} variant="segmented" />
          <FilterSelect
            value={account}
            onChange={onAccountChange}
            placeholder="All accounts"
            title="Account"
            options={accounts.map((item) => ({
              value: item.puuid,
              label: `${item.gameName ?? "Unknown account"}${item.tagLine ? `#${item.tagLine}` : ""}`,
            }))}
            allowClear
            variant="segmented"
          />
        </div>
      </div>

      {error ? (
        <Message title="Failed to load records.">
          <p className="mt-1 text-caption text-lol-text">{error}</p>
          <button
            type="button"
            onClick={() => void onRetry()}
            className="mt-4 rounded-tile border border-lol-border px-3 py-1.5 text-caption font-semibold text-lol-text transition-colors hover:border-line-hover hover:text-lol-text-bright"
          >
            Retry
          </button>
        </Message>
      ) : !data ? (
        <LoadingSkeleton layout="cards" />
      ) : data.totalGames === 0 ? (
        <Message title="No records yet">
          <p className="mt-1 text-caption text-lol-text">
            Play more matches to set personal bests.
          </p>
        </Message>
      ) : (
        <div
          className="flex flex-col gap-[var(--theme-space-gap)]"
          data-stale-data={refreshing}
          aria-busy={refreshing}
          inert={refreshing}
        >
          {groups.map((group) => (
            <section key={group.id} className="min-w-0 scroll-mt-36 xl:scroll-mt-28">
              <Title
                headingId={`records-${group.id}-title`}
                aside={aside(`${group.note} · ${group.entries.length} records`)}
              >
                <span className="inline-flex items-center gap-2">
                  <i className="h-2 w-2 rounded-full" style={{ backgroundColor: group.color }} />
                  {group.title}
                </span>
              </Title>
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {group.entries.map((entry) => (
                  <RecordCard key={entry.key} entry={entry} />
                ))}
              </div>
            </section>
          ))}

          {!groups.some((g) => g.id === "raw") && (
            <Message title="Raw Numbers: nothing recorded yet">
              <p className="mt-1 text-caption text-lol-text">
                Champion stats are saved while a game is played with the app open.
              </p>
            </Message>
          )}

          {data.multikillTotals && (
            <section className="app-tile min-w-0">
              <Title aside={aside("lifetime totals")}>Multikills</Title>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {MULTIKILLS.map(([key, label]) => (
                  <div key={key} className={`p-4 text-center ${ROW}`}>
                    <div className="font-display break-words text-[clamp(32px,2.4vw,48px)] font-semibold tracking-tight leading-none tabular-nums text-lol-text-bright">
                      <CountUp value={formatNumber(data.multikillTotals![key])} />
                    </div>
                    <div className="mt-2 text-title font-semibold text-lol-text">{label}</div>
                    <div className="mt-1 text-caption text-fg-subtle">
                      {(data.multikillTotals![key] / data.totalGames).toFixed(2)} per game
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <RecordHolders groups={groups} />
            <section className="app-tile min-w-0">
              <Title aside={aside("newest first")}>Recently broken</Title>
              <div className="flex flex-col gap-1.5">
                {recent.map((record) => {
                  const entry = groups.flatMap((g) => g.entries).find((e) => e.key === record.key);
                  return (
                    <ListRow
                      key={record.key}
                      gameId={record.gameId}
                      championId={entry?.match.champion_id}
                      title={entry?.label ?? record.label}
                      sub={formatDate(record.gameCreation)}
                      value={
                        <span className="font-display text-section font-bold tabular-nums text-lol-gold">
                          {entry?.value ?? formatValue(record.key, record.value)}
                        </span>
                      }
                    />
                  );
                })}
              </div>
            </section>
            <section className="app-tile min-w-0">
              <Title aside={aside("career moments")}>Milestones</Title>
              <div className="flex flex-col gap-1.5">
                {(data.milestones ?? []).map((milestone) => (
                  <ListRow
                    key={milestone.key}
                    gameId={milestone.gameId}
                    championId={milestone.championId}
                    title={milestone.label}
                    sub={formatDate(milestone.gameCreation)}
                  />
                ))}
              </div>
            </section>
          </div>

          {data.bestByQueue && data.bestByQueue.length > 0 && (
            <section className="app-tile min-w-0">
              <Title aside={aside("click a value to open the match")}>Best by queue</Title>
              <div className="overflow-x-auto">
                <div className="flex min-w-[820px] flex-col gap-1.5">
                  <div className="grid grid-cols-[minmax(160px,1.2fr)_repeat(3,minmax(170px,1fr))_110px] gap-3 px-3 text-title font-semibold text-lol-text">
                    <span>Queue</span>
                    <span>Most kills</span>
                    <span>Best KDA</span>
                    <span>Most damage</span>
                    <span className="text-right">Win streak</span>
                  </div>
                  {data.bestByQueue.map((row) => (
                    <div
                      key={row.queueLabel}
                      className={`grid grid-cols-[minmax(160px,1.2fr)_repeat(3,minmax(170px,1fr))_110px] items-center gap-3 px-3 py-2 ${ROW}`}
                    >
                      <b className="font-display text-title text-lol-text-bright [overflow-wrap:anywhere]">
                        {row.queueLabel}
                      </b>
                      {(
                        [
                          ["kills", row.mostKills],
                          ["kda", row.highestKda],
                          ["damage", row.mostDamage],
                        ] as const
                      ).map(([key, record]) => (
                        <Link
                          key={key}
                          to={`/match/${record.match.game_id}`}
                          className="flex items-center gap-2.5 rounded-tile px-1 py-0.5 hover:bg-white/[0.06]"
                          title={getChampionName(champions, record.match.champion_id)}
                        >
                          <ChampionIcon
                            championId={record.match.champion_id}
                            size={38}
                            className="rounded-tile"
                          />
                          <span className="font-display text-title font-bold tabular-nums text-lol-text-bright">
                            {key === "kda" && record.match.deaths === 0
                              ? "Perfect"
                              : formatValue(key, record.value)}
                          </span>
                        </Link>
                      ))}
                      <span className="text-right font-display text-title font-bold tabular-nums text-lol-win">
                        {row.bestWinStreak.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

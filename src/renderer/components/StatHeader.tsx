import { artStyle, useHeaderArt, type SplashArt } from "./ProfileSplash";
import type { CSSProperties, ReactNode } from "react";
import type { ChampionStats } from "../../shared/api";
import { useActiveAccount } from "../hooks/useActiveAccount";
import { useChampionData } from "../hooks/useChampions";
import { useIpc } from "../hooks/useIpc";
import { ALL_ACCOUNTS_SENTINEL } from "../lib/accountsEvent";
import { useSplashSrc } from "../hooks/useSplashSrc";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { useScopedQueue } from "../lib/historyScope";
import { getAccountsWithData } from "../hooks/useChampions";
import { scopeLabel } from "./QueueSelect";
import { useHoverTips } from "./HoverTips";

// Id of the champion with the most games, for pages whose art follows the player's main
export function useMostPlayedChampionId(): number | undefined {
  const [accountRaw] = useActiveAccount();
  const account = accountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : accountRaw;
  const { data } = useIpc<ChampionStats[]>(
    () => window.api.getChampionStats(undefined, undefined, account, "full"),
    [account],
  );
  return data?.reduce<ChampionStats | null>(
    (best, c) => (!best || c.games > best.games ? c : best),
    null,
  )?.champion_id;
}

export type HeaderStat = { label: string; value: string; display?: ReactNode; sub?: ReactNode };

// Page header: champion splash art, a very large title, and the headline numbers as glass tiles
export function StatHeader({
  title,
  subtitle,
  stats,
  titleSpacing = "roomy",
  championId,
  artKey,
  busy = false,
  chips,
  actions,
  titleActions,
  variant = "card",
  aboveStats,
  large = false,
  compactSubtitle = false,
  art: ownArt,
  artPicker,
}: {
  variant?: "card" | "inline";
  // Account-page scale: big grey subtitle, larger numbers, no padding under the numbers
  large?: boolean;
  compactSubtitle?: boolean;
  title: string;
  subtitle?: string;
  stats: HeaderStat[];
  titleSpacing?: "compact" | "normal" | "roomy";
  // Own art settings (url, CSS position, zoom in %) instead of the champion's default splash
  art?: SplashArt;
  // A caller with its own art settings (Profile) brings its own picker
  artPicker?: ReactNode;
  championId?: number | null;
  artKey?: string;
  busy?: boolean;
  chips?: ReactNode;
  actions?: ReactNode;
  titleActions?: ReactNode;
  // Between the title and the numbers, e.g. a row of art cards
  aboveStats?: ReactNode;
}) {
  const tips = useHoverTips();
  const champData = useChampionData();
  const key = artKey ?? (championId != null ? champData[championId]?.key : undefined);
  const header = useHeaderArt(key);
  const art = ownArt ?? header.art;
  // A page header with no champion of its own shows a landscape
  const place = championId == null && !artPicker ? header.place : undefined;
  const splash = useSplashSrc(place ? undefined : key, key && CHAMPION_SPLASH_URL(key));
  const src = place ?? splash;
  const picker = artPicker ?? header.picker;
  return (
    <section className="on-art relative -mx-[var(--rr-gutter)] -mt-4 shrink-0">
      <div className="hero-art">
        {art ? (
          <div className="absolute inset-0 bg-no-repeat" style={artStyle(art)} />
        ) : (
          src && (
            <img
              key={src}
              src={src}
              alt=""
              decoding="async"
              className={`absolute inset-0 h-full w-full object-cover ${place ? "" : "object-[50%_24%]"}`}
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          )
        )}
      </div>
      <div
        className={`relative flex flex-col px-[var(--rr-gutter)] pt-8 ${large ? "gap-3 pb-0" : "gap-4 pb-4"}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 [&:not(:has(>div>*))]:hidden">
          <div className="flex flex-wrap items-center gap-2">{chips}</div>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </div>
        <div
          className={`min-w-0 ${large ? "mb-2" : ""} ${titleSpacing === "roomy" ? "pt-[var(--theme-space-gap)]" : titleSpacing === "normal" ? "pt-3" : ""}`}
        >
          <div
            className={
              titleActions ? "flex flex-wrap items-center justify-between gap-3" : undefined
            }
          >
            <h1
              className={`text-[length:var(--rr-display)] font-[650] leading-[1.01] text-lol-text-bright ${large ? "tracking-[-0.068em]" : "tracking-[-0.079em]"}`}
            >
              {title}
            </h1>
            {titleActions && (
              <div className="relative z-30 ml-auto flex flex-wrap items-center gap-2">
                {titleActions}
                {picker}
              </div>
            )}
          </div>
          {subtitle && (
            <p
              className={
                large && !compactSubtitle
                  ? "mt-1 text-[clamp(18px,1.6vw,28px)] font-[590] leading-[1.08] tracking-[-0.055em] text-[color-mix(in_srgb,var(--theme-text-bright)_72%,var(--theme-text))]"
                  : compactSubtitle
                    ? "mt-3 text-[clamp(18px,1.4vw,24px)] font-semibold tracking-[-0.045em] text-lol-text"
                    : "mt-2 text-title font-semibold text-lol-text"
              }
            >
              {subtitle}
            </p>
          )}
        </div>
        {aboveStats}
        {stats.length === 0 ? null : variant === "inline" ? (
          <dl
            className="flex flex-wrap items-baseline gap-y-2"
            aria-busy={busy}
            aria-label={`${title} statistics`}
          >
            {stats.map((s) => (
              <div
                key={s.label}
                className={`flex min-w-0 items-baseline gap-2 border-line px-5 first:pl-0 [&:not(:first-child)]:border-l ${large ? "flex-wrap [&>dt]:order-first [&>dt]:w-full" : ""}`}
              >
                <dd
                  className="text-[length:var(--rr-context)] font-semibold leading-none tabular-nums text-lol-text-bright"
                  title={tips ? s.value : undefined}
                >
                  {s.display ?? s.value}
                </dd>
                <dt className="text-body font-medium text-lol-text-bright">{s.label}</dt>
                {s.sub && <dd className="text-caption text-lol-text">{s.sub}</dd>}
              </div>
            ))}
          </dl>
        ) : (
          <dl
            style={large ? ({ "--n": stats.length } as CSSProperties) : undefined}
            className={`grid grid-cols-2 divide-line border border-line backdrop-blur-[16px] lg:divide-x ${large ? "lg:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]" : "lg:grid-cols-4"} ${large ? "rounded-card bg-[color-mix(in_srgb,var(--theme-bg)_86%,transparent)] py-[19px]" : "rounded-panel bg-lol-card/85"}`}
            aria-busy={busy}
            aria-label={`${title} statistics`}
          >
            {stats.map((s) => (
              <div
                key={s.label}
                className={`min-w-0 px-[var(--theme-space-panel)] ${large ? "" : "py-4"}`}
              >
                <dt
                  className={
                    large
                      ? "text-stat-label font-[510] tracking-[-0.015em] text-lol-text-bright/85"
                      : "text-caption font-medium text-lol-text-bright"
                  }
                >
                  {s.label}
                </dt>
                <dd
                  className={`truncate font-semibold tabular-nums text-lol-text-bright ${large ? "mt-[7px] text-[clamp(22px,1.8vw,37px)] font-[615] leading-[1.12] tracking-[-0.047em]" : "mt-1.5 text-[length:var(--rr-context)] leading-none"}`}
                  title={tips ? s.value : undefined}
                >
                  {s.display ?? s.value}
                </dd>
                <dd
                  className={`min-h-4 truncate text-lol-text ${large ? "mt-[2px] text-[14px]" : "mt-1.5 text-caption"}`}
                >
                  {s.sub}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {!titleActions && <div className="absolute right-3 top-3 z-30">{picker}</div>}
    </section>
  );
}

export const CHIP =
  "inline-flex max-w-full items-center gap-2 rounded-item border border-line bg-black/45 px-3 py-1 text-caption font-semibold text-lol-text-bright backdrop-blur";

// Mode and account the page is showing, as the two small pills above a hero title
// `label` replaces the mode name on pages that are about the program rather than one mode
export function ScopeChips({ label }: { label?: string }) {
  const scope = useScopedQueue(undefined);
  const [accountRaw] = useActiveAccount();
  const account = accountRaw === ALL_ACCOUNTS_SENTINEL ? "all" : accountRaw;
  const { data: accounts } = useIpc(getAccountsWithData, [], false);
  const selected = accounts?.find((item) => item.puuid === account);
  const accountLabel =
    account === "all"
      ? "All accounts"
      : selected?.gameName
        ? `${selected.gameName}${selected.tagLine ? `#${selected.tagLine}` : ""}`
        : "Selected account";
  return (
    <>
      <span className={CHIP}>
        <span className="h-1.5 w-1.5 rounded-full bg-lavender" />
        {label ?? (scope === undefined ? "All matches" : scopeLabel(scope))}
      </span>
      <span className={CHIP}>{accountLabel}</span>
    </>
  );
}

import { type ReactNode } from "react";
import { useChampionData } from "../hooks/useChampions";
import { useSplashSrc } from "../hooks/useSplashSrc";
import { CHAMPION_SPLASH_URL } from "../lib/constants";
import { artStyle, useHeaderArt, type SplashArt } from "./ProfileSplash";

// Splash-art banner in the Home page style, with room for stat tiles
export function SplashHero({
  championId,
  artKey,
  art,
  place,
  picker,
  children,
  backdrop = "detail",
  compact = false,
}: {
  // The player's own pick, drawn instead of the champion's default splash
  art?: SplashArt | null;
  // A landscape drawn instead of champion art
  place?: string;
  // Art picker, pinned to the top right corner
  picker?: ReactNode;
  backdrop?: "detail" | "page" | "live";
  // A low header for views where the content below must fit the window
  compact?: boolean;
  championId: number | null | undefined;
  artKey?: string;
  children: ReactNode;
}) {
  const champData = useChampionData();
  const key = (championId != null ? champData[championId]?.key : undefined) ?? artKey;
  const splash = useSplashSrc(place ? undefined : key, key && CHAMPION_SPLASH_URL(key));
  const src = place ?? splash;
  return (
    <section className="on-art relative -mx-[var(--rr-gutter)] shrink-0 first:-mt-4">
      <div className={`hero-art ${backdrop === "page" ? "" : `hero-art-${backdrop}`}`}>
        {art && <div className="absolute inset-0 bg-no-repeat" style={artStyle(art)} />}
        {!art && src && (
          <img
            key={src}
            src={src}
            alt=""
            decoding="async"
            data-no-image-fade
            className={`absolute inset-0 h-full w-full object-cover ${place ? "" : "object-[50%_24%]"}`}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        )}
      </div>
      <div
        className={`relative grid grid-cols-1 items-center gap-6 px-[var(--rr-gutter)] ${compact ? "pb-3" : "pb-8"} pt-[calc(var(--rr-titlebar)*0.84)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]`}
      >
        {children}
      </div>
      {picker && <div className="absolute right-3 top-3 z-30">{picker}</div>}
    </section>
  );
}

// Full-width page heading: scope pills, splash art, large title, short context and the page's controls
export function PageHeader({
  title,
  titleStyle = "standard",
  subtitle,
  actions,
  subtitleActions,
  plainSubtitle,
  championId,
  artKey,
  chips,
  children,
  tip,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  // A smaller, white context line
  plainSubtitle?: boolean;
  titleStyle?: "standard" | "roomy" | "live" | "utility" | "compact";
  // Top right, level with the scope pills
  actions?: ReactNode;
  // Level with the subtitle, right edge
  subtitleActions?: ReactNode;
  // Match art takes priority over the page illustration.
  artKey?: string;
  championId?: number | null;
  // Replaces the account and mode pills for pages that are not about the saved history
  chips?: ReactNode;
  children?: ReactNode;
  // false: the header art button shows no hover text
  tip?: boolean;
}) {
  const header = useHeaderArt(artKey, undefined, tip);
  // A header showing a match or a champion keeps that art
  const pickable = championId == null;
  return (
    <SplashHero
      art={pickable ? header.art : null}
      place={pickable && artKey ? header.place : undefined}
      picker={pickable && header.picker}
      championId={championId}
      artKey={artKey}
      backdrop={titleStyle === "live" ? "live" : "page"}
      compact={titleStyle === "compact"}
    >
      {titleStyle === "compact" ? (
        // The top bar already names the page, so only the controls take height
        <div className="flex min-w-0 flex-wrap items-center gap-x-8 gap-y-2 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">{chips}</div>
          <div className="min-w-0 flex-1 basis-[440px]">{children}</div>
        </div>
      ) : (
        <div className="min-w-0 lg:col-span-2">
          <div
            className={`flex flex-wrap items-center justify-between gap-3 ${chips === false && !actions && !pickable ? "mb-4" : titleStyle === "roomy" ? "mb-5" : "mb-3"} [&:not(:has(>div>*))]:hidden`}
          >
            <div className="flex flex-wrap items-center gap-2">{chips}</div>
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          </div>
          <h1
            className={`font-[650] leading-[1.01] tracking-[-0.079em] text-lol-text-bright ${titleStyle === "live" ? "text-[length:var(--rr-display)]" : titleStyle === "utility" ? "text-[length:var(--rr-display)]" : "text-[length:var(--rr-display)]"}`}
          >
            {title}
          </h1>
          {(subtitle || subtitleActions) && (
            <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
              <p
                className={
                  plainSubtitle
                    ? "text-[18px] font-medium text-lol-text-bright"
                    : "text-[length:var(--rr-context)] font-semibold text-lol-text"
                }
              >
                {subtitle}
              </p>
              {subtitleActions}
            </div>
          )}
          {children && (
            <div className="mt-5 flex flex-wrap items-center gap-2 empty:hidden">{children}</div>
          )}
        </div>
      )}
    </SplashHero>
  );
}

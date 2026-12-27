import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAugmentData } from "../hooks/useChampions";
import { CDRAGON_ASSET_URL } from "../lib/constants";
import { knownAsset, loadAsset } from "../lib/dragonAsset";
import type { AugmentData } from "../lib/types";
import GameTooltip from "./GameTooltip";
import HoverCard from "./HoverCard";
import RiotText from "./RiotText";
import { useHoverTips } from "./HoverTips";

interface AugmentIconProps {
  augmentId: number;
  size?: number;
  showName?: boolean;
  patch?: string | null;
  // false: no hover card
  tip?: boolean;
}

const rarityBorder: Record<string, string> = {
  kSilver: "ring-1 ring-lol-border/60",
  kGold: "ring-1 ring-yellow-500/70",
  kPrismatic: "ring-1 ring-fuchsia-400/80",
};

const rarityTextColor: Record<string, string> = {
  kSilver: "text-lol-text",
  kGold: "text-yellow-400",
  kPrismatic: "text-fuchsia-400",
};

const rarityChip: Record<string, string> = {
  kSilver: "border-lol-border text-lol-text-bright",
  kGold: "border-lol-gold/60 bg-lol-gold/15 text-lol-gold-light",
  kPrismatic: "border-lol-violet/60 bg-lol-violet/20 text-lol-violet",
};

const fallbackLookups = new Map<number, Promise<string | null>>();

function lookupFallbackIcon(augmentId: number, patch?: string | null): Promise<string | null> {
  let promise = fallbackLookups.get(augmentId);
  if (!promise) {
    promise = window.api.resolveAugmentIcon(augmentId, patch ?? undefined);
    fallbackLookups.set(augmentId, promise);
    promise.then(
      (url) => {
        // The main process remembers a real miss; any other is worth asking again
        if (!url) fallbackLookups.delete(augmentId);
      },
      () => fallbackLookups.delete(augmentId),
    );
  }
  return promise;
}

export function getAugmentRarityLabel(rarity: string): string {
  if (rarity === "kSilver") return "Silver";
  if (rarity === "kGold") return "Gold";
  if (rarity === "kPrismatic") return "Prismatic";
  return "";
}

export default function AugmentIcon(props: AugmentIconProps) {
  const data = useAugmentData(props.patch);
  return <AugmentIconView {...props} aug={data[props.augmentId]} />;
}

export function AugmentTooltip({ aug, src }: { aug: AugmentData[number]; src?: string | null }) {
  return (
    <GameTooltip
      icon={src}
      title={aug.name || "Augment"}
      chip={getAugmentRarityLabel(aug.rarity) || undefined}
      chipClass={rarityChip[aug.rarity]}
      hint="Open augment page"
    >
      {aug.desc ? (
        <RiotText markup={aug.desc} />
      ) : (
        <span className="italic text-fg-subtle">No description available.</span>
      )}
    </GameTooltip>
  );
}

export function AugmentIconView({
  augmentId,
  size = 36,
  showName = false,
  patch,
  tip = true,
  aug,
  smallFirst = false,
}: AugmentIconProps & { aug?: AugmentData[number]; smallFirst?: boolean }) {
  const tips = useHoverTips();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<string | null>(null);

  const sources = useMemo(() => {
    if (!aug?.iconPath) return [];
    // Paths are only valid against the branch they were read from, and the
    // data names the small art with the large variant beside it under the
    // same name.
    const branch = aug.branch || "latest";
    const large = CDRAGON_ASSET_URL(branch, aug.iconPath.replace("small", "large"));
    const small = CDRAGON_ASSET_URL(branch, aug.iconPath);
    return [...new Set(smallFirst ? [small, large] : [large, small])];
  }, [aug?.iconPath, aug?.branch, smallFirst]);
  const src = knownAsset(sources) ?? loaded;

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    if (knownAsset(sources)) return;

    void (async () => {
      for (const candidate of sources) {
        const cached = await loadAsset(candidate);
        if (cached) {
          if (!cancelled) setLoaded(cached);
          return;
        }
      }

      const fallbackUrl = await lookupFallbackIcon(augmentId, patch);
      if (fallbackUrl) {
        const cached = await loadAsset(fallbackUrl);
        if (cached && !cancelled) setLoaded(cached);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [augmentId, patch, sources]);

  const name = aug?.name || `Augment ${augmentId}`;
  const borderClass = rarityBorder[aug?.rarity ?? ""] || "";
  const nameColor = rarityTextColor[aug?.rarity ?? ""] || "text-lol-text-bright";

  const icon = (
    <div
      className="flex min-w-0 cursor-pointer items-center gap-1.5"
      // The native tooltip stays for the moment before augment data lands.
      title={aug || !tips || !tip ? undefined : name}
      // The icon opens its page instead of whatever row or card it sits in
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/augments/${augmentId}`);
      }}
    >
      {src ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          width={size}
          height={size}
          className={`augment-art rounded-tile shrink-0 ${borderClass}`}
        />
      ) : (
        // Keeps the rarity ring and the hover tooltip so an augment with no art
        // anywhere still reads as an augment rather than a gap in the row.
        <div
          className={`rounded-tile shrink-0 bg-white/5 border border-white/10 ${borderClass}`}
          style={{ width: size, height: size }}
        />
      )}
      {showName && <span className={`text-caption truncate ${nameColor}`}>{name}</span>}
    </div>
  );
  return tips && tip && aug ? (
    <HoverCard rich width={360} content={<AugmentTooltip aug={aug} src={src} />}>
      {icon}
    </HoverCard>
  ) : (
    icon
  );
}

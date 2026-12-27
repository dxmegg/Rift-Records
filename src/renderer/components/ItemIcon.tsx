import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { getChampionDataVersion, useItemData } from "../hooks/useChampions";
import { CDRAGON_ASSET_URL } from "../lib/constants";
import { knownAsset, loadAsset } from "../lib/dragonAsset";
import { formatNumber } from "../lib/format";
import type { ItemData } from "../lib/types";
import GameTooltip from "./GameTooltip";
import HoverCard from "./HoverCard";
import RiotText from "./RiotText";
import { useHoverTips } from "./HoverTips";

interface ItemIconProps {
  itemId: number;
  size?: number;
  patch?: string | null;
  // false: no hover card
  tip?: boolean;
}

// Some Mayhem item icons carry a texture-variant suffix that CommunityDragon
// doesn't export (e.g. "3153_Blade_of_the_Ruined_King.project_jade.png" 404s
// while "3153_Blade_of_the_Ruined_King.png" exists), so keep the base path as
// a fallback.
function stripIconVariant(iconPath: string): string | null {
  const stripped = iconPath.replace(/\.[^./]+(\.\w+)$/, "$1");
  return stripped === iconPath ? null : stripped;
}

export default function ItemIcon(props: ItemIconProps) {
  const items = useItemData(props.patch);
  return <ItemIconView {...props} item={items[props.itemId]} />;
}

export function ItemTooltip({ item, src }: { item: ItemData[number]; src?: string }) {
  return (
    <GameTooltip
      icon={src}
      title={item.name}
      chip={item.price ? `${formatNumber(item.price)} g` : undefined}
      chipClass="border-lol-gold/60 bg-lol-gold/15 text-lol-gold-light"
      hint="Open item page"
    >
      <RiotText markup={item.description} />
    </GameTooltip>
  );
}

export function ItemIconView({
  itemId,
  size = 32,
  tip = true,
  item,
}: ItemIconProps & { item?: ItemData[number] }) {
  const tips = useHoverTips();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<string | null>(null);

  const sources = useMemo(() => {
    const urls: string[] = [];
    if (item?.iconPath) {
      if (item.iconPath.startsWith("http://") || item.iconPath.startsWith("https://")) {
        urls.push(item.iconPath);
      } else {
        urls.push(CDRAGON_ASSET_URL(item.branch, item.iconPath));
        const base = stripIconVariant(item.iconPath);
        if (base) urls.push(CDRAGON_ASSET_URL(item.branch, base));
      }
    }
    return urls;
  }, [item?.iconPath, item?.branch]);
  const src = knownAsset(sources) ?? loaded;

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    if (!itemId || knownAsset(sources)) return;

    void (async () => {
      let cached: string | null = null;
      for (const source of sources) {
        cached = await loadAsset(source);
        if (cached) break;
      }
      const isAbsolute =
        item?.iconPath?.startsWith("http://") || item?.iconPath?.startsWith("https://");
      // Asked last: the version waits for the network, the icons above may be on disk
      if (!cached && !isAbsolute) {
        const version = await getChampionDataVersion();
        if (!cancelled && version && version !== "none") {
          cached = await loadAsset(
            `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${itemId}.png`,
          );
        }
      }
      if (!cancelled) setLoaded(cached);
    })();

    return () => {
      cancelled = true;
    };
  }, [item?.iconPath, itemId, sources]);

  if (!src) {
    return (
      <div
        className="rounded-tile bg-white/5 border border-white/10"
        style={{ width: size, height: size }}
      />
    );
  }
  const icon = (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      // No title= — the browser's own tooltip would surface a second later
      // and sit on top of the card showing the same name.
      width={size}
      height={size}
      className="cursor-pointer rounded-tile"
      // The icon opens its page instead of whatever row or card it sits in
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/items/${itemId}`);
      }}
    />
  );
  return tips && tip && item?.name ? (
    <HoverCard rich width={360} content={<ItemTooltip item={item} src={src} />}>
      {icon}
    </HoverCard>
  ) : (
    icon
  );
}

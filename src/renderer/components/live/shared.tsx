import { useEffect, useState, type ReactNode } from "react";
import type { LivePlayer, LiveSpell } from "../../../shared/api";
import {
  findChampionIdByName,
  getChampionDataVersion,
  useChampionData,
  useRuneData,
  useSummonerSpellData,
} from "../../hooks/useChampions";
import { loadAsset } from "../../lib/dragonAsset";
import { STAT_ITEM_ICONS, spellIdByName, STAT_SPRITE_RATIOS, statIconUrl } from "../../lib/live";
import ChampionIcon from "../ChampionIcon";
import RuneIcon from "../RuneIcon";
import SummonerSpellIcon from "../SummonerSpellIcon";

// Ally and enemy get fixed colors everywhere on the tab, whichever side of the map they spawned on.
export const SIDE = {
  ally: {
    text: "text-lol-assist",
    bg: "bg-lol-assist",
    ring: "ring-lol-assist/60",
    var: "var(--color-lol-assist)",
  },
  enemy: {
    text: "text-lol-loss-text",
    bg: "bg-lol-loss",
    ring: "ring-lol-loss/60",
    var: "var(--color-lol-loss)",
  },
} as const;

export function useLiveResolvers() {
  const champData = useChampionData();
  const runeData = useRuneData();
  const spells = useSummonerSpellData();
  return {
    champData,
    runeData,
    championId: (p: Pick<LivePlayer, "championId" | "championName">): number | null =>
      p.championId ?? findChampionIdByName(champData, p.championName),
    spellId: (s: LiveSpell): number | null => s.id ?? spellIdByName(spells, s.name),
  };
}

export const PANEL_HEADING = "text-panel font-semibold tracking-[-0.03em] text-lol-text-bright";

export function Title({
  children,
  aside,
  headingId,
}: {
  children: ReactNode;
  aside?: ReactNode;
  // Set when a section jump moves focus to this heading
  headingId?: string;
}) {
  return (
    <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3">
      <h2
        id={headingId}
        tabIndex={headingId ? -1 : undefined}
        className={`flex items-center gap-2 ${PANEL_HEADING}`}
      >
        {children}
      </h2>
      {aside}
    </div>
  );
}

export function Meter({
  value,
  max,
  className,
  label,
}: {
  value: number;
  max: number;
  className: string;
  label?: ReactNode;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div>
      {label && <div className="font-mono text-caption text-lol-text-bright">{label}</div>}
      <div className="mt-0.5 h-1 overflow-hidden rounded-tile bg-card-active" aria-hidden="true">
        <div
          className={`h-full motion-safe:transition-[width] motion-safe:duration-300 ${className}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function InitialsBadge({ label, size }: { label: string; size: number }) {
  const initials = label
    .split(/[\s/&]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(8.5, size * 0.38) }}
      className="flex shrink-0 items-center justify-center rounded-tile bg-white/10 font-display font-bold text-lol-text-bright"
    >
      {initials}
    </span>
  );
}

// A representative item's icon, cached through the main process like every other dragon asset
function StatItemIcon({ itemId, label, size }: { itemId: number; label: string; size: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const version = await getChampionDataVersion();
      if (!version || version === "none") return;
      const cached = await loadAsset(
        `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${itemId}.png`,
      );
      if (!cancelled && cached) setSrc(cached);
    })();
    return () => {
      cancelled = true;
    };
  }, [itemId]);
  if (!src) return <InitialsBadge label={label} size={size} />;
  return <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-tile" />;
}

// The game's own art where it has some, then a stand-in item icon, then a badge with the stat's initials
export function StatIcon({
  iconKey,
  label,
  size = 24,
}: {
  iconKey?: string;
  label: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const url = statIconUrl(iconKey);
  const ratio = iconKey ? STAT_SPRITE_RATIOS[iconKey] : undefined;
  if (url && !failed) {
    return (
      <img
        src={url}
        alt=""
        width={size}
        height={ratio ? size / ratio : size}
        // The global img rule sets height: auto, which would show both halves of a sprite
        style={ratio ? { width: size, height: size / ratio } : undefined}
        loading="lazy"
        onError={() => setFailed(true)}
        className={ratio ? "shrink-0 object-cover object-top" : "shrink-0"}
      />
    );
  }
  const itemId = iconKey ? STAT_ITEM_ICONS[iconKey] : undefined;
  return itemId ? (
    <StatItemIcon itemId={itemId} label={label} size={size} />
  ) : (
    <InitialsBadge label={label} size={size} />
  );
}

export function Pill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-item border px-2.5 py-0.5 font-display text-label font-bold ${className}`}
    >
      {children}
    </span>
  );
}

export function SpellPair({
  player,
  stacked = false,
}: {
  player: Pick<LivePlayer, "spellOne" | "spellTwo">;
  // Two small icons on top of each other, as tall as the champion icon beside them
  stacked?: boolean;
}) {
  const { spellId } = useLiveResolvers();
  return (
    <span className={`inline-flex ${stacked ? "flex-col gap-0.5" : "gap-1"}`}>
      {[player.spellOne, player.spellTwo].map((s, i) => {
        const id = spellId(s);
        return (
          <span
            key={i}
            title={s.name || "Unknown spell"}
            className={`flex items-center justify-center overflow-hidden rounded-tile border border-lol-border/60 bg-black/30 ${stacked ? "size-4" : "size-[22px]"}`}
          >
            {id ? (
              <SummonerSpellIcon spellId={id} size={stacked ? 22 : 30} className="rounded-tile" />
            ) : (
              <span className="text-caption font-bold text-lol-text">
                {s.name.slice(0, 2).toUpperCase() || "?"}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export function RuneChip({
  rune,
  size = 30,
}: {
  rune: { id: number; name: string } | null;
  size?: number;
}) {
  const { runeData } = useLiveResolvers();
  if (!rune) return <span className="inline-block" style={{ width: size, height: size }} />;
  return (
    <span title={rune.name || `Rune ${rune.id}`} className="inline-flex shrink-0">
      <RuneIcon runeId={rune.id} path={runeData[rune.id]?.icon} size={size} />
    </span>
  );
}

export function Who({
  player,
  fallback,
  ally,
  size = 28,
}: {
  player: LivePlayer | undefined;
  fallback: string;
  ally: boolean | null;
  size?: number;
}) {
  const { championId } = useLiveResolvers();
  const id = player ? championId(player) : null;
  const tone = ally == null ? "text-lol-text-bright" : ally ? SIDE.ally.text : SIDE.enemy.text;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {id != null && <ChampionIcon championId={id} size={size} className="rounded-tile" />}
      <span className={`min-w-0 wrap-anywhere font-display text-body font-semibold ${tone}`}>
        {player ? player.gameName || player.summonerName || fallback : fallback}
      </span>
    </span>
  );
}

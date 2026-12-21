import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation } from "react-router-dom";
import type { ChampionSkin } from "../../shared/api";
import { useChampionData } from "../hooks/useChampions";
import { useSplashSrc } from "../hooks/useSplashSrc";
import { createEntrySaver } from "../lib/settingQueue";
import { ChampionCombobox } from "./ChampionCombobox";
import { FilterChip } from "./FilterChip";
import { FilterSelect } from "./FilterSelect";

export type SplashPref = {
  // null keeps the automatic pick (most played champion)
  championId: number | null;
  skin: number;
  // background-position in %, and zoom in % of the header width
  x: number;
  y: number;
  zoom: number;
  // Picked from the skin list and saved with the choice, so the header needs no lookup
  src?: string;
  variant?: "splash" | "centered";
};

export const DEFAULT_SPLASH: SplashPref = { championId: null, skin: 0, x: 50, y: 22, zoom: 100 };

const SETTING_KEY = "profile_splash";

export const splashUrl = (key: string, skin: number): string =>
  `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${key}_${skin}.jpg`;

export type SplashArt = { src: string; x: number; y: number; zoom: number };

export function splashArt(pref: SplashPref | null, key: string): SplashArt {
  const look = { ...DEFAULT_SPLASH, ...pref };
  return {
    src: look.src ?? splashUrl(key, look.skin),
    x: look.x,
    y: look.y,
    zoom: look.zoom,
  };
}

// A picked look, with the HD splash in place of the base skin's full splash
export function useSplashArt(pref: SplashPref | null, key: string | undefined) {
  const art = key ? splashArt(pref, key) : null;
  const baseSplash = !!art && !pref?.skin && pref?.variant !== "centered";
  const src = useSplashSrc(key, art?.src, baseSplash);
  // Empty while the HD file loads: nothing is drawn yet, rather than another picture
  return art && { ...art, src: src ?? "" };
}

export function artStyle(art: SplashArt): CSSProperties {
  return {
    backgroundImage: `url("${art.src}")`,
    backgroundSize: `${art.zoom}% auto`,
    backgroundPosition: `${art.x}% ${art.y}%`,
  };
}

async function readAll(): Promise<Record<string, SplashPref>> {
  try {
    const raw = await window.api.getSetting(SETTING_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SplashPref>) : {};
  } catch {
    return {};
  }
}

// Hooks with the same scope (a page header and its Settings row) stay in step through this
const PREF_EVENT = "rr:splash-pref";
type PrefChange = { scope: string; pref: SplashPref | null };

// Shared by all hooks, because every scope lives in the same setting
const saver = createEntrySaver<SplashPref>(readAll, (all) =>
  window.api.setSetting(SETTING_KEY, JSON.stringify(all)),
);

function savePref(scope: string, pref: SplashPref | null) {
  saver.save(scope, pref);
  window.dispatchEvent(new CustomEvent<PrefChange>(PREF_EVENT, { detail: { scope, pref } }));
}

// One saved look per account scope ("all" for the combined view), kept in a single setting.
export function useSplashPref(scope: string) {
  const [pref, setPref] = useState<SplashPref | null>(null);
  // Read by update(), which may run several times before a render
  const latest = useRef<SplashPref | null>(null);

  useEffect(() => {
    let stale = false;
    const apply = (next: SplashPref | null) => {
      latest.current = next;
      setPref(next);
    };
    const onChange = (event: Event) => {
      const { detail } = event as CustomEvent<PrefChange>;
      if (detail.scope !== scope) return;
      stale = true;
      apply(detail.pref);
    };
    window.addEventListener(PREF_EVENT, onChange);
    const waiting = saver.waiting(scope);
    apply(waiting?.value ?? null);
    if (!waiting) {
      void readAll().then((all) => {
        if (!stale) apply(all[scope] ?? null);
      });
    }
    return () => {
      stale = true;
      window.removeEventListener(PREF_EVENT, onChange);
    };
  }, [scope]);

  const update = useCallback(
    (patch: Partial<SplashPref>) =>
      savePref(scope, { ...DEFAULT_SPLASH, ...latest.current, ...patch }),
    [scope],
  );

  const reset = useCallback(() => savePref(scope, null), [scope]);

  return { pref, update, reset };
}

// The art button of a page header: one saved choice per page, nothing changes until one is made
export function useHeaderArt(autoKey: string | undefined, autoSkin = 0, page?: string) {
  const { pathname } = useLocation();
  const champData = useChampionData();
  const { pref, update, reset } = useSplashPref(`page:${page ?? pathname.split("/")[1]}`);
  const autoId = Object.keys(champData)
    .map(Number)
    .find((id) => champData[id]?.key === autoKey);
  const championId = pref?.championId ?? autoId ?? null;
  const key = championId != null ? champData[championId]?.key : undefined;
  const art = useSplashArt(pref, pref ? key : undefined);
  return {
    art,
    pref,
    reset,
    picker: (
      <SplashPicker
        championId={championId}
        autoSkin={autoSkin}
        pref={pref}
        onChange={update}
        onReset={reset}
      />
    ),
  };
}

function Slider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between font-display text-caption font-semibold text-lol-text">
        {label}
        <span className="font-mono tabular-nums text-lol-text-bright">{Math.round(value)}%</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[var(--theme-crimson)]"
      />
    </label>
  );
}

export function SplashPicker({
  championId,
  autoSkin = 0,
  pref,
  onChange,
  onReset,
}: {
  // The champion currently on screen, picked or automatic
  championId: number | null;
  // Skin of the automatic art, shown until the user picks one
  autoSkin?: number;
  pref: SplashPref | null;
  onChange: (patch: Partial<SplashPref>) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ championId: number; skins: ChampionSkin[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const current = { ...DEFAULT_SPLASH, ...pref };
  const skinNum = pref ? current.skin : autoSkin;
  const skins = list && list.championId === championId ? list.skins : [];
  const skin = skins.find((s) => s.num === skinNum);
  const variant = current.variant ?? "splash";

  // The first change keeps the skin that is on screen, not the default one
  const change = (patch: Partial<SplashPref>) =>
    onChange(pref ? patch : { skin: autoSkin, ...patch });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      // The skin and champion lists are portalled outside the panel
      if (target.closest("[data-radix-popper-content-wrapper]")) return;
      if (!wrapRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open || championId == null) return;
    let cancelled = false;
    setFailed(false);
    window.api.getChampionSkins(championId).then(
      (next) => {
        if (!cancelled) setList({ championId, skins: next });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, championId]);

  const pickSkin = (next: ChampionSkin, kind: "splash" | "centered") =>
    change({
      championId,
      skin: next.num,
      variant: kind,
      src: next[kind],
    });

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Change header art"
        aria-label="Change header art"
        aria-expanded={open}
        className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
          open
            ? "border-lol-crimson/60 bg-lol-crimson/25 text-lol-text-bright"
            : "border-white/15 bg-black/40 text-lol-text hover:text-lol-text-bright"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="1.5" />
          <path d="m21 16-5-5-8 8" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[310px] origin-top-right rounded-card border border-lol-crimson/30 bg-lol-card p-4 animate-in fade-in zoom-in-95">
          <div className="mb-3 font-display text-label font-bold uppercase tracking-widest text-lol-text">
            Header art
          </div>

          <div className="mb-3">
            <ChampionCombobox
              value={championId}
              onChange={(id) => {
                if (id != null) change({ championId: id, skin: 0, src: undefined });
              }}
              placeholder="Pick a champion"
            />
          </div>

          <div className="mb-4 flex flex-col gap-2">
            <FilterSelect
              className="[&>button]:w-full"
              value={skin?.num}
              options={skins.map((s) => ({
                value: s.num,
                label: s.num === 0 ? "Default skin" : s.name,
              }))}
              placeholder={failed ? "Skins unavailable offline" : "Loading skins…"}
              disabled={skins.length === 0}
              onChange={(num) => {
                const next = skins.find((s) => s.num === num);
                if (next) pickSkin(next, variant);
              }}
            />
            <div className="flex gap-1.5">
              {(["splash", "centered"] as const).map((kind) => (
                <FilterChip
                  key={kind}
                  active={variant === kind}
                  disabled={!skin}
                  onClick={() => skin && pickSkin(skin, kind)}
                >
                  {kind === "splash" ? "Full splash" : "Centered"}
                </FilterChip>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <Slider
              label="Horizontal"
              value={current.x}
              min={0}
              max={100}
              onChange={(x) => change({ x, championId })}
            />
            <Slider
              label="Vertical"
              value={current.y}
              min={0}
              max={100}
              onChange={(y) => change({ y, championId })}
            />
            <Slider
              label="Zoom"
              value={current.zoom}
              min={100}
              max={300}
              onChange={(zoom) => change({ zoom, championId })}
            />
          </div>

          <button
            type="button"
            onClick={onReset}
            className="mt-4 w-full rounded-tile border border-lol-border bg-white/[0.04] py-1.5 font-display text-caption font-semibold text-lol-text transition-colors hover:text-lol-text-bright"
          >
            Original art
          </button>
        </div>
      )}
    </div>
  );
}

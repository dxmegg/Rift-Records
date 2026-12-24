import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation } from "react-router-dom";
import type { ChampionSkin } from "../../shared/api";
import { useChampionData } from "../hooks/useChampions";
import { useSplashSrc } from "../hooks/useSplashSrc";
import { headerPlace, PLACES } from "../lib/regionArt";
import { createEntrySaver } from "../lib/settingQueue";
import { useAllChampions } from "./ChampionCombobox";
import ChampionIcon from "./ChampionIcon";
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
  // "place" draws a landscape (in src) instead of champion art
  variant?: "splash" | "centered" | "place";
};

export const DEFAULT_SPLASH: SplashPref = { championId: null, skin: 0, x: 50, y: 22, zoom: 100 };

const SETTING_KEY = "profile_splash";

export const splashUrl = (key: string, skin: number): string =>
  `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${key}_${skin}.jpg`;

export type SplashArt = { src: string; x: number; y: number; zoom: number; cover?: boolean };

export function splashArt(pref: SplashPref | null, key: string): SplashArt {
  const look = { ...DEFAULT_SPLASH, ...pref };
  return {
    src: look.src ?? splashUrl(key, look.skin),
    x: look.x,
    y: look.y,
    zoom: look.zoom,
    // Landscapes come in many shapes, so they always fill the header
    cover: look.variant === "place",
  };
}

// A picked look, with the HD splash in place of the base skin's full splash
export function useSplashArt(pref: SplashPref | null, key: string | undefined) {
  const art = key || pref?.variant === "place" ? splashArt(pref, key ?? "") : null;
  const baseSplash = !!art && !pref?.skin && (pref?.variant ?? "splash") === "splash";
  const src = useSplashSrc(key, art?.src, baseSplash);
  // Empty while the HD file loads: nothing is drawn yet, rather than another picture
  return art && { ...art, src: src ?? "" };
}

export function artStyle(art: SplashArt): CSSProperties {
  return {
    backgroundImage: `url("${art.src}")`,
    backgroundSize: art.cover ? "cover" : `${art.zoom}% auto`,
    backgroundPosition: `${art.x}% ${art.y}%`,
    // Zoom on top of "cover" scales the box; its parent clips the overflow
    ...(art.cover && {
      transform: `scale(${art.zoom / 100})`,
      transformOrigin: `${art.x}% ${art.y}%`,
    }),
  };
}

// As last read or saved, so a header mounting later starts with its own picture, not the default
let lastPrefs: Record<string, SplashPref | null> = {};

async function readAll(): Promise<Record<string, SplashPref>> {
  try {
    const raw = await window.api.getSetting(SETTING_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, SplashPref>) : {};
    lastPrefs = { ...all };
    return all;
  } catch {
    return {};
  }
}

// Hooks with the same scope (a page header and its Settings row) stay in step through this
const PREF_EVENT = "rr:splash-pref";
type PrefChange = { scope: string; pref: SplashPref | null };

// Shared by all hooks, because every scope lives in the same setting
const saver = createEntrySaver<SplashPref>(readAll, (all) => {
  lastPrefs = { ...all };
  return window.api.setSetting(SETTING_KEY, JSON.stringify(all));
});

function savePref(scope: string, pref: SplashPref | null) {
  saver.save(scope, pref);
  lastPrefs[scope] = pref;
  window.dispatchEvent(new CustomEvent<PrefChange>(PREF_EVENT, { detail: { scope, pref } }));
}

// One saved look per account scope ("all" for the combined view), kept in a single setting.
export function useSplashPref(scope: string) {
  const [pref, setPref] = useState<SplashPref | null>(() => lastPrefs[scope] ?? null);
  // Read by update(), which may run several times before a render
  const latest = useRef<SplashPref | null>(pref);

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
    apply((waiting ? waiting.value : lastPrefs[scope]) ?? null);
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
export function useHeaderArt(autoKey: string | undefined, page?: string, tip = true) {
  const { pathname } = useLocation();
  const champData = useChampionData();
  const { pref, update, reset } = useSplashPref(`page:${page ?? pathname.split("/")[1]}`);
  const autoId = Object.keys(champData)
    .map(Number)
    .find((id) => champData[id]?.key === autoKey);
  const championId = pref?.championId ?? autoId ?? null;
  const key = championId != null ? champData[championId]?.key : undefined;
  const art = useSplashArt(pref, pref ? key : undefined);
  // What the header shows until a pick is saved
  const place = autoKey ? headerPlace(page ?? pathname.split("/")[1], autoKey) : undefined;
  return {
    art,
    place,
    pref,
    reset,
    picker: (
      <SplashPicker
        championId={championId}
        defaultPlace={place}
        pref={pref}
        onChange={update}
        onReset={reset}
        tip={tip}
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
  defaultPlace,
  pref,
  onChange,
  onReset,
  tip = true,
}: {
  // The champion currently on screen, picked or automatic
  championId: number | null;
  // The landscape on screen while nothing is picked
  defaultPlace?: string;
  pref: SplashPref | null;
  onChange: (patch: Partial<SplashPref>) => void;
  onReset: () => void;
  // false: no hover text on the button
  tip?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<{ championId: number; skins: ChampionSkin[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const shownByDefault: Partial<SplashPref> = defaultPlace
    ? { variant: "place", src: defaultPlace, y: 50 }
    : {};
  const current = { ...DEFAULT_SPLASH, ...(pref ?? shownByDefault) };
  const skins = list && list.championId === championId ? list.skins : [];
  const skin = skins.find((s) => s.num === current.skin);
  const variant = current.variant === "centered" ? "centered" : "splash";
  const [chosenTab, setTab] = useState<"places" | "champions">();
  const tab = chosenTab ?? (current.variant === "place" ? "places" : "champions");
  const [query, setQuery] = useState("");
  const champions = useAllChampions().filter((c) =>
    c.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  // The first change keeps the picture that is on screen
  const change = (patch: Partial<SplashPref>) =>
    onChange(pref ? patch : { ...shownByDefault, ...patch });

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
    if (!open || tab !== "champions" || championId == null) return;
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
  }, [open, tab, championId]);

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
        title={tip ? "Change header art" : undefined}
        aria-label="Change header art"
        aria-expanded={open}
        className={`flex h-7 w-7 items-center justify-center rounded-item border transition-colors ${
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
        <div className="rr-menu rr-menu-in scroll-themed absolute right-0 top-full z-30 mt-2 max-h-[min(640px,calc(100vh-100px))] w-[440px] origin-top-right overflow-y-auto p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="font-display text-label font-bold uppercase tracking-widest text-lol-text">
              Header art
            </div>
            <div className="flex gap-1.5">
              <FilterChip active={tab === "places"} onClick={() => setTab("places")}>
                Places
              </FilterChip>
              <FilterChip active={tab === "champions"} onClick={() => setTab("champions")}>
                Champions
              </FilterChip>
            </div>
          </div>

          {tab === "places" ? (
            <div className="scroll-themed mb-4 grid max-h-72 grid-cols-3 gap-2 overflow-y-auto pr-1">
              {PLACES.map((p) => {
                const active = current.variant === "place" && current.src === p.src;
                return (
                  <button
                    key={p.src}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      change({ variant: "place", src: p.src, skin: 0, x: 50, y: 50, zoom: 100 })
                    }
                    className={`overflow-hidden rounded-tile border text-left transition-colors ${
                      active ? "border-lol-crimson" : "border-lol-border hover:border-white/30"
                    }`}
                  >
                    <img
                      src={p.src.replace("w=1920", "w=240")}
                      alt=""
                      loading="lazy"
                      className="h-16 w-full object-cover"
                    />
                    <span className="block truncate px-1.5 py-1 text-caption text-lol-text-bright">
                      {p.name}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search champion"
                className="mb-2 w-full rounded-tile border border-lol-border bg-lol-card py-2 pl-3 pr-3 text-body text-lol-text-bright outline-none placeholder:text-fg-subtle focus:border-lol-crimson/60"
              />
              <div className="scroll-themed mb-3 grid max-h-60 grid-cols-5 gap-1 overflow-y-auto pr-1">
                {champions.map((c) => {
                  const active = current.variant !== "place" && championId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        change({
                          championId: c.id,
                          skin: 0,
                          src: undefined,
                          variant: "splash",
                          y: DEFAULT_SPLASH.y,
                        })
                      }
                      className={`flex min-w-0 flex-col items-center gap-1 rounded-tile border px-0.5 py-1.5 ${
                        active
                          ? "border-lol-crimson bg-lol-crimson/20"
                          : "border-transparent hover:bg-white/[0.06]"
                      }`}
                    >
                      <ChampionIcon championId={c.id} size={40} />
                      <span className="w-full truncate text-center text-caption text-lol-text">
                        {c.name}
                      </span>
                    </button>
                  );
                })}
              </div>
              {current.variant !== "place" && (
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <FilterSelect
                    className="min-w-0 flex-1 [&>button]:w-full"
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
              )}
            </>
          )}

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
            Default art
          </button>
        </div>
      )}
    </div>
  );
}

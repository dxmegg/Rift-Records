import { useEffect, useState } from "react";
import { HD_SPLASH_URL } from "../../shared/championSkins";
import { useChampionData } from "./useChampions";

// The HD wiki splash of a champion's base skin when it loads, the given art otherwise.
// Undefined while the HD file is still loading, so a header never shows one picture then the other.
export function useSplashSrc(
  championKey: string | undefined,
  fallback: string | undefined,
  baseSkin = true,
): string | undefined {
  const champData = useChampionData();
  const name =
    baseSkin && championKey
      ? Object.values(champData).find((c) => c.key === championKey)?.name
      : undefined;
  const hd = name ? HD_SPLASH_URL(name) : undefined;
  const [result, setResult] = useState<{ url: string; ok: boolean }>();

  useEffect(() => {
    if (!hd) return;
    const img = new Image();
    img.onload = () => setResult({ url: hd, ok: true });
    img.onerror = () => setResult({ url: hd, ok: false });
    img.src = hd;
    return () => {
      img.onload = img.onerror = null;
    };
  }, [hd]);

  if (!hd) return fallback;
  if (result?.url !== hd) return undefined;
  return result.ok ? hd : fallback;
}

// Downloaded game art by its remote address, so an icon drawn again needs no trip to the main process.
// Only successes are kept: a failed one may work later.
const known = new Map<string, string>();

export function knownAsset(remoteUrls: string[]): string | undefined {
  for (const url of remoteUrls) {
    const local = known.get(url);
    if (local) return local;
  }
  return undefined;
}

export async function loadAsset(remoteUrl: string): Promise<string | null> {
  const local = known.get(remoteUrl) ?? (await window.api.cacheDragonAsset(remoteUrl));
  if (local) known.set(remoteUrl, local);
  return local;
}

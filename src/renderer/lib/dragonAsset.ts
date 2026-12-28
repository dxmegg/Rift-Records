// Downloaded game art by its remote address, so an icon drawn again needs no trip to the main process.
// Only successes are kept: a failed one may work later.
const known = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

export function knownAsset(remoteUrls: string[]): string | undefined {
  for (const url of remoteUrls) {
    const local = known.get(url);
    if (local) return local;
  }
  return undefined;
}

export async function loadAsset(remoteUrl: string): Promise<string | null> {
  const local = known.get(remoteUrl);
  if (local) return local;
  const existing = pending.get(remoteUrl);
  if (existing) return existing;

  const request = window.api
    .cacheDragonAsset(remoteUrl)
    .then((cached) => {
      if (cached) known.set(remoteUrl, cached);
      return cached;
    })
    .finally(() => pending.delete(remoteUrl));
  pending.set(remoteUrl, request);
  return request;
}

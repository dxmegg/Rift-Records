/**
 * Caches remote Dragon PNGs on disk so repeated history renders do not
 * re-download unchanged assets. Failed URLs are remembered for the session to
 * avoid retry storms during a CDN outage. SHA-1 of the full URL gives each
 * variant a stable collision-resistant filename without exposing URL syntax in
 * the cache path. A custom protocol serves the bytes without granting the
 * renderer broad file:// access to the application's data directory.
 */
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { protocol } from "electron";
import { getDataDir } from "./paths";
import { userAgent } from "./user-agent";

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_FETCH_ATTEMPTS = 3;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504, 522, 524]);
const DRAGON_ASSET_SCHEME = "dragon-asset";
const DRAGON_IMAGE_DIR = "dragon-images";
const ALLOWED_REMOTE_HOSTS = new Set(["raw.communitydragon.org", "ddragon.leagueoflegends.com"]);

// When a failed icon may be asked for again: never this session, or once a network outage may be over
const retryAt = new Map<string, number>();
const RETRY_AFTER_MS = 60_000;
const loggedErrors = new Set<string>();

function logUnexpectedOnce(remoteUrl: string, error: unknown): void {
  if (loggedErrors.has(remoteUrl)) return;
  loggedErrors.add(remoteUrl);
  console.error("[dragon-assets] unexpected asset error:", { remoteUrl, error });
}

function assetHash(remoteUrl: string): string {
  return crypto.createHash("sha1").update(remoteUrl).digest("hex");
}

function assetPath(hash: string): string {
  return path.join(getDataDir(), DRAGON_IMAGE_DIR, `${hash}.png`);
}

function isAllowedRemoteUrl(remoteUrl: string): boolean {
  try {
    const url = new URL(remoteUrl);
    return url.protocol === "https:" && ALLOWED_REMOTE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function assetHashFromRequest(requestUrl: string): string | null {
  try {
    const url = new URL(requestUrl);
    const candidate = `${url.hostname}${url.pathname}`.replace(/^\/+|\/+$/g, "");
    return /^[a-f0-9]{40}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

export function registerDragonAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: DRAGON_ASSET_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
    },
  ]);
}

export function registerDragonAssetProtocol(): void {
  protocol.handle(DRAGON_ASSET_SCHEME, async (request) => {
    const hash = assetHashFromRequest(request.url);
    if (!hash) return new Response(null, { status: 404 });

    const cacheDir = path.resolve(getDataDir(), DRAGON_IMAGE_DIR);
    const localPath = path.resolve(cacheDir, `${hash}.png`);
    if (
      localPath !== path.join(cacheDir, `${hash}.png`) ||
      !localPath.startsWith(`${cacheDir}${path.sep}`)
    ) {
      return new Response(null, { status: 404 });
    }

    try {
      const bytes = await fs.promises.readFile(localPath);
      return new Response(bytes, {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        logUnexpectedOnce(`dragon-asset://${hash}`, error);
      }
      return new Response(null, { status: 404 });
    }
  });
}

const MAX_REDIRECTS = 5;
// CommunityDragon redirects its /latest/ paths, so redirects are followed, by hand: a request
// never goes to a host outside the allowed ones. Null when a redirect leaves them or loops.
async function fetchOnAllowedHosts(remoteUrl: string): Promise<Response | null> {
  let url = remoteUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isAllowedRemoteUrl(url)) return null;
    const response = await fetch(url, {
      headers: { "User-Agent": userAgent() },
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return response;
    void response.body?.cancel();
    url = new URL(location, url).href;
  }
  return null;
}

const inFlight = new Map<string, Promise<string | null>>();
const MAX_ACTIVE_DOWNLOADS = 4;
let activeDownloads = 0;
const downloadQueue: (() => void)[] = [];

// A page shows the same icon dozens of times at once; they share one download, so the file is
// written once and never read half-written
export function cacheDragonAsset(remoteUrl: string): Promise<string | null> {
  let pending = inFlight.get(remoteUrl);
  if (!pending) {
    pending = downloadDragonAsset(remoteUrl).finally(() => inFlight.delete(remoteUrl));
    inFlight.set(remoteUrl, pending);
  }
  return pending;
}

async function downloadDragonAsset(remoteUrl: string): Promise<string | null> {
  const hash = assetHash(remoteUrl);
  const localPath = assetPath(hash);

  try {
    const stat = await fs.promises.stat(localPath);
    if (stat.isFile() && stat.size > 0) return `${DRAGON_ASSET_SCHEME}://${hash}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      logUnexpectedOnce(remoteUrl, error);
      retryAt.set(remoteUrl, Date.now() + RETRY_AFTER_MS);
      return null;
    }
  }

  if (!isAllowedRemoteUrl(remoteUrl) || (retryAt.get(remoteUrl) ?? 0) > Date.now()) return null;

  if (activeDownloads >= MAX_ACTIVE_DOWNLOADS) {
    await new Promise<void>((resolve) => downloadQueue.push(resolve));
  } else {
    activeDownloads++;
  }

  try {
    let bytes: Buffer | null = null;
    for (let attempt = 0; attempt < MAX_FETCH_ATTEMPTS; attempt++) {
      try {
        const response = await fetchOnAllowedHosts(remoteUrl);
        if (!response) {
          console.error(`[dragon-assets] redirected off the allowed hosts: ${hash.slice(0, 8)}`);
          retryAt.set(remoteUrl, Infinity);
          return null;
        }
        if (!response.ok) {
          void response.body?.cancel();
          if (!RETRYABLE_STATUSES.has(response.status) || attempt === MAX_FETCH_ATTEMPTS - 1) {
            console.error(
              `[dragon-assets] ${response.status} after ${attempt + 1} attempts: ${remoteUrl}`,
            );
            retryAt.set(
              remoteUrl,
              RETRYABLE_STATUSES.has(response.status) ? Date.now() + RETRY_AFTER_MS : Infinity,
            );
            return null;
          }
          console.warn(`[dragon-assets] retrying ${hash.slice(0, 8)} after ${response.status}`);
          await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
          continue;
        }

        bytes = Buffer.from(await response.arrayBuffer());
        break;
      } catch (error) {
        if (attempt === MAX_FETCH_ATTEMPTS - 1) {
          console.error(`[dragon-assets] failed after ${attempt + 1} attempts ${hash.slice(0, 8)}`);
          retryAt.set(remoteUrl, Date.now() + RETRY_AFTER_MS);
          return null;
        }
        const reason = error instanceof Error ? error.message : String(error);
        console.warn(`[dragon-assets] retrying ${hash.slice(0, 8)} after ${reason}`);
        await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
      }
    }

    if (!bytes) {
      console.error(
        `[dragon-assets] failed after ${MAX_FETCH_ATTEMPTS} attempts ${hash.slice(0, 8)}`,
      );
      retryAt.set(remoteUrl, Date.now() + RETRY_AFTER_MS);
      return null;
    }
    await fs.promises.mkdir(path.dirname(localPath), { recursive: true });
    // Renamed into place: a half-written icon would count as downloaded forever
    await fs.promises.writeFile(`${localPath}.part`, bytes);
    await fs.promises.rename(`${localPath}.part`, localPath);
    retryAt.delete(remoteUrl);
    return `${DRAGON_ASSET_SCHEME}://${hash}`;
  } catch (error) {
    retryAt.set(remoteUrl, Date.now() + RETRY_AFTER_MS);
    if (error instanceof TypeError || (error as { name?: string }).name === "TimeoutError") {
      return null;
    }
    logUnexpectedOnce(remoteUrl, error);
    return null;
  } finally {
    const next = downloadQueue.shift();
    if (next) next();
    else activeDownloads--;
  }
}

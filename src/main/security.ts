import { app, session, shell, type IpcMainInvokeEvent } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";

// A URL reaching the main process can name any protocol the OS is willing to
// launch — file:, a UNC path, ms-msdt:. Everything this app opens is a web
// page, so anything else is refused rather than handed to the shell.
export function isAllowedExternalUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

export function openExternalUrl(url: string): boolean {
  if (!isAllowedExternalUrl(url)) {
    console.warn("Refused to open external URL:", url);
    return false;
  }
  void shell.openExternal(url);
  return true;
}

// The renderer is the only page this app ever hosts: the Vite server in dev, a
// file:// bundle in production. In-app routing is HashRouter, which changes the
// fragment rather than navigating, so nothing legitimate ever triggers a real
// navigation — treat every one as an escape attempt.
function isRendererDocument(url: string): boolean {
  try {
    const target = new URL(url);
    // An installed program never takes its page from the environment.
    const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
    if (devUrl && ["http:", "https:"].includes(target.protocol)) {
      const dev = new URL(devUrl);
      return (
        target.origin === dev.origin &&
        (target.pathname === dev.pathname ||
          target.pathname === new URL("index.html", dev).pathname)
      );
    }
    if (target.protocol !== "file:") return false;
    const own = pathToFileURL(path.join(__dirname, "../renderer/index.html")).href;
    return target.href.split(/[?#]/)[0] === own;
  } catch {
    return false;
  }
}

export function requireRenderer(event: IpcMainInvokeEvent): void {
  const frame = event.senderFrame;
  if (!frame || frame.parent !== null || !isRendererDocument(frame.url)) {
    throw new Error("This action is available only in the application window.");
  }
}

// Call once, after the app is ready and before any window is created.
export function applySecurityPolicy() {
  // Nothing here uses the camera, microphone, geolocation or notifications, so
  // no request for one can be genuine.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });

  app.on("web-contents-created", (_event, contents) => {
    // Links that would open a new window go to the system browser instead; the
    // app never opens a second Electron window.
    contents.setWindowOpenHandler(({ url }) => {
      openExternalUrl(url);
      return { action: "deny" };
    });

    contents.on("will-navigate", (event, url) => {
      // Keep native DevTools and empty documents outside the browser policy.
      if (isRendererDocument(url) || url === "about:blank" || url.startsWith("devtools:")) return;
      event.preventDefault();
      openExternalUrl(url);
    });

    // No <webview> is used anywhere; refuse to attach one
    contents.on("will-attach-webview", (event) => {
      event.preventDefault();
    });
  });
}

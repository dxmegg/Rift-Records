import { dirname, resolve } from "path";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { normalizePath, type Plugin } from "vite";

// Icons are the only remote content the renderer loads; everything else comes
// over IPC. 'unsafe-inline' stays in style-src because React writes inline
// style attributes (progress bars, stat widths) — never in script-src.
//
// 'self' is paired with file: throughout: the production renderer is loaded
// from disk via loadFile, and a file:// document's origin is opaque, so 'self'
// alone is not reliably a match for its own sibling bundles.
const BASE_CSP = [
  "default-src 'none'",
  "style-src 'self' file: 'unsafe-inline'",
  "img-src 'self' file: data: dragon-asset: https://ddragon.leagueoflegends.com https://ddragon.canisback.com https://raw.communitydragon.org https://cmsassets.rgpub.io https://wiki.leagueoflegends.com",
  "font-src 'self' file: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  // No frame-ancestors: it is only honoured in an HTTP header and warns when
  // delivered via <meta>. Nothing is lost — it restricts who may embed this
  // page, and a top-level window loaded from disk has no embedder. Framing in
  // the other direction is already denied by default-src 'none'.
];

const PROD_CSP = [...BASE_CSP, "script-src 'self' file:", "connect-src 'self'"].join("; ");

// Vite's dev server injects an inline preamble for React Refresh and talks to
// the renderer over a websocket. Dev only — the packaged app gets PROD_CSP.
const DEV_CSP = [
  ...BASE_CSP,
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  // Vite waits for a restarted dev server in a worker built from a blob
  "worker-src 'self' blob:",
  "connect-src 'self' ws://localhost:* ws://127.0.0.1:* http://localhost:* http://127.0.0.1:*",
].join("; ");

function cspPlugin(policy: string, apply: "serve" | "build"): Plugin {
  return {
    name: "inject-csp",
    apply,
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        html.replace(
          "<head>",
          `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        ),
    },
  };
}

const geistLatin = "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2";
const preloadGeist: Plugin = {
  name: "preload-geist",
  // Chromium cannot reuse this preload for the CSS font request on file://.
  apply: "serve",
  transformIndexHtml: {
    order: "pre",
    handler: (_html, { filename }) => [
      {
        tag: "link",
        attrs: {
          rel: "preload",
          as: "font",
          type: "font/woff2",
          crossorigin: "anonymous",
          href: `/@fs/${normalizePath(resolve(dirname(filename), "../../", geistLatin))}`,
        },
        injectTo: "head-prepend",
      },
    ],
  },
};

// The installed app has no "electron" module on a worker thread (dev resolves it from node_modules),
// and the threads load chunks shared with the main process
const noElectronInWorkers: Plugin = {
  name: "no-electron-in-workers",
  renderChunk: (code) => ({
    code: code.replace(
      /require\(["']electron["']\)/g,
      '(require("node:worker_threads").isMainThread ? require("electron") : {})',
    ),
    map: null,
  }),
};

export default defineConfig({
  main: {
    // Keep league-connect and its JavaScript dependencies together in the main bundle.
    plugins: [externalizeDepsPlugin({ exclude: ["league-connect"] }), noElectronInWorkers],
    build: {
      rollupOptions: {
        // ws's optional speed-ups are not installed; bundled, the dev build throws on them
        external: ["better-sqlite3", "bufferutil", "utf-8-validate"],
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    root: resolve("src/renderer"),
    resolve: {
      // Same alias as tsconfig.web.json; the shadcn/ui components import from "@/..."
      alias: { "@": resolve("src/renderer") },
    },
    build: {
      minify: true,
      rollupOptions: {
        input: resolve("src/renderer/index.html"),
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      preloadGeist,
      cspPlugin(DEV_CSP, "serve"),
      cspPlugin(PROD_CSP, "build"),
    ],
  },
});

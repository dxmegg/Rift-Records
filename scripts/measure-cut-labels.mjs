// Dev tool, not a test: lists texts cut off with an ellipsis on every main screen of the running dev app.
// Start the app with `npm run dev -- --remoteDebuggingPort 9222`, then: node scripts/measure-cut-labels.mjs [width]
// Checks both modes (Mayhem, All) at the given window width (default 1440, the window's minimum).
const width = Number(process.argv[2] ?? 1440);
const SCREENS = [
  "#/test",
  "#/home",
  "#/profile",
  "#/match-history",
  "#/champions",
  "#/items",
  "#/augments",
  "#/trends",
  "#/records",
  "#/ranking",
  "#/online-records",
  "#/tier-list/champions",
  "#/tier-list/augments",
  "#/tier-list/items",
  "#/tier-list/runes",
  "#/runes",
  "#/friends",
  "#/achievements",
  "#/misc",
  "#/data",
  "#/settings",
  "#/tools",
];

const list = await (await fetch("http://127.0.0.1:9222/json/list")).json();
const page = list.find((t) => t.type === "page" && !t.url.startsWith("devtools"));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (!pending.has(m.id)) return;
  pending.get(m.id)(m);
  pending.delete(m.id);
});
const send = (method, params = {}) =>
  new Promise((r) => {
    const i = ++id;
    pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
const ev = async (expression) =>
  (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result
    ?.result?.value;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pickMode = (mode) =>
  ev(
    `[...document.querySelectorAll("button")].find(b => b.textContent.trim().startsWith(${JSON.stringify(mode)}))?.click()`,
  );

// A text counts as cut when it overflows its box sideways and shows an ellipsis or a line clamp.
// Elements with a title (hover shows the full text) are reported separately.
const PROBE = `(() => {
  document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* finished already */ } });
  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    const clamp = cs.webkitLineClamp && cs.webkitLineClamp !== "none";
    if (cs.textOverflow !== "ellipsis" && !clamp) continue;
    const cut = el.scrollWidth > el.clientWidth + 1 || (clamp && el.scrollHeight > el.clientHeight + 1);
    if (!cut || !el.getBoundingClientRect().width) continue;
    const hover = el.title || el.closest("[title]") ? " (title)" : "";
    out.push(el.textContent.trim().slice(0, 48) + hover);
  }
  // Text that sticks out of an ancestor which clips without scrolling (overflow hidden, no ellipsis)
  const clips = (cs) => cs.overflowX === "hidden" || cs.overflowX === "clip";
  for (const el of document.querySelectorAll("body *")) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX === "auto" || cs.overflowX === "scroll") break;
      if (!clips(cs)) continue;
      const b = a.getBoundingClientRect();
      if (b.width && (r.right > b.right + 1 || r.left < b.left - 1)) out.push(el.textContent.trim().slice(0, 48) + " (clipped)");
      break;
    }
  }
  return [...new Set(out)];
})()`;

const startMode = await ev(`document.documentElement.dataset.mode`);
await send("Emulation.setDeviceMetricsOverride", {
  width,
  height: 900,
  deviceScaleFactor: 1,
  mobile: false,
});
let total = 0;
for (const mode of ["MAYHEM", "ALL"]) {
  await pickMode(mode);
  await wait(800);
  for (const hash of SCREENS) {
    await ev(`location.hash = ${JSON.stringify(hash)}`);
    await wait(3000);
    const cut = (await ev(PROBE)) ?? [];
    total += cut.length;
    if (cut.length) console.log(`${mode} ${hash}: ${cut.join(" | ")}`);
  }
}
await pickMode((startMode ?? "mayhem").toUpperCase());
await ev(`location.hash = "#/home"`);
await send("Emulation.clearDeviceMetricsOverride");
ws.close();
console.log(`${total} cut text(s) at ${width}px`);

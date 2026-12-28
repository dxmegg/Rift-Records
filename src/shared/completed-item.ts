import { purchaseOrder } from "./match-build.ts";
import { tierItemIds } from "./tiers.ts";

export type CompletedItem = { itemId: number; ms: number };

// Use the same patch for the inventory value and the list of eligible purchases.
export function recordItemCatalog(payload: unknown) {
  const prices = new Map<number, number>();
  const items: Parameters<typeof tierItemIds>[0] = {};
  const data = (payload as { data?: Record<string, unknown> } | null)?.data;
  for (const [key, entry] of Object.entries(data ?? {})) {
    const id = Number(key);
    const item = entry as {
      name?: string;
      gold?: { total?: number };
      from?: string[];
      tags?: string[];
    };
    const price = item?.gold?.total;
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      typeof price !== "number" ||
      !Number.isFinite(price) ||
      price < 0
    )
      continue;
    prices.set(id, price);
    if (!item.name) continue;
    items[id] = {
      name: item.name,
      price,
      from: Array.isArray(item.from) ? item.from.map(Number).filter(Number.isSafeInteger) : [],
      categories: Array.isArray(item.tags) ? item.tags : [],
    };
  }
  return { prices, completed: tierItemIds(items) };
}

// The caller verifies the game and maps timeline participant ids to the uploaded roster.
// First purchase of each completed item per participant, in purchase order.
export function completedPurchases(
  timeline: unknown,
  durationSeconds: number,
  completed: Readonly<Record<number, number>>,
) {
  const bought = new Map<number, CompletedItem[]>();
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return bought;
  type Frames = { frames?: { events?: Record<string, unknown>[] }[] };
  const raw = timeline as (Frames & { info?: Frames }) | null;
  const frames = raw?.info?.frames ?? raw?.frames;
  if (!Array.isArray(frames)) return bought;
  const events: Parameters<typeof purchaseOrder>[0] = [];
  for (const frame of frames) {
    if (!Array.isArray(frame?.events)) continue;
    for (const event of frame.events) {
      const { type, participantId, timestamp } = event ?? {};
      if (type !== "ITEM_PURCHASED" && type !== "ITEM_UNDO" && type !== "ITEM_SOLD") continue;
      if (
        typeof participantId !== "number" ||
        !Number.isInteger(participantId) ||
        participantId < 1 ||
        participantId > 10
      )
        continue;
      if (
        typeof timestamp !== "number" ||
        !Number.isSafeInteger(timestamp) ||
        timestamp < 0 ||
        timestamp > durationSeconds * 1000
      )
        continue;
      const id = type === "ITEM_UNDO" ? event.beforeId || event.afterId : event.itemId;
      events.push({
        event_type: type,
        participant_id: participantId,
        timestamp_ms: timestamp,
        item_id: typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null,
      });
    }
  }
  events.sort((a, b) => a.timestamp_ms - b.timestamp_ms);
  for (let participant = 1; participant <= 10; participant++) {
    const seen = new Map<number, number>();
    for (const p of purchaseOrder(events, participant)) {
      if (!p.sold && p.ms > 0 && completed[p.itemId] && !seen.has(p.itemId))
        seen.set(p.itemId, p.ms);
    }
    if (seen.size)
      bought.set(
        participant,
        [...seen].map(([itemId, ms]) => ({ itemId, ms })),
      );
  }
  return bought;
}

import type { FitIntent, Item, SelectedBySlot, Slot } from "./types.js";

export const STYLE_TABS = ["All", "Casual", "Sport", "Classic"] as const;
export type StyleTab = (typeof STYLE_TABS)[number];
export type CatalogStyle = "all" | "casual" | "sport" | "classic";
const FIT_INTENTS: readonly FitIntent[] = ["fitted", "regular", "relaxed", "oversized"];

export function normalizeFitIntent(value: unknown): FitIntent {
  return typeof value === "string" && FIT_INTENTS.includes(value as FitIntent)
    ? value as FitIntent
    : "regular";
}

export function styleForTab(tab: StyleTab): CatalogStyle {
  return tab.toLowerCase() as CatalogStyle;
}

export function buildCatalogQuery(style: CatalogStyle, limit?: number) {
  const query = new URLSearchParams();
  if (style !== "all") query.set("style", style);
  if (limit) query.set("limit", String(limit));
  return query.toString();
}

export function createLatestRequestGuard() {
  let latest = 0;
  return {
    begin() {
      latest += 1;
      return latest;
    },
    isCurrent(requestId: number) {
      return requestId === latest;
    },
  };
}

export function reconcileSelectedItems(
  selected: SelectedBySlot,
  availableItems: Item[]
): SelectedBySlot {
  const available = new Set(
    availableItems.map((item) => `${item.category}:${String(item.id)}`)
  );
  return Object.fromEntries(
    (Object.entries(selected) as Array<[Slot, Item | undefined]>).filter(
      ([slot, item]) => item && available.has(`${slot}:${String(item.id)}`)
    )
  ) as SelectedBySlot;
}

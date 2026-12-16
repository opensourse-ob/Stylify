import type { FitIntent, Item, SelectedBySlot, Slot } from "./types.js";
import { isItemReadyForPreset, resolveCatalogImagePath } from "../../config/overlayPlacements.js";
import { normalizeFitIntent } from "./catalogState.js";
import { resolveCatalogDisplayName } from "./catalogDisplayNames.js";

export type SavedOutfitCanonicalItem = {
  id: string;
  name: string;
  category: string;
  image: string;
  fitIntent?: FitIntent | null;
  universal_fit?: boolean;
  style_tags?: string[];
  z_index?: number;
};

export type SavedOutfitItem = {
  slot: Slot;
  itemId: string | null;
  item: SavedOutfitCanonicalItem | null;
};

export type SavedOutfit = {
  id: string;
  created_at: string;
  items: SavedOutfitItem[];
};

export type SaveOutfitPayload = {
  items: Array<{ slot: Slot; itemId: string }>;
};

const SLOT_ORDER: Slot[] = ["top", "bottom", "outerwear", "shoes"];

export function buildSaveOutfitPayload(
  selected: SelectedBySlot
): SaveOutfitPayload | null {
  const items = SLOT_ORDER.flatMap((slot) => {
    const item = selected[slot];
    return item ? [{ slot, itemId: item.id }] : [];
  });
  return items.length > 0 ? { items } : null;
}

export function normalizeSavedItemCategory(category: string): Slot | null {
  if (category === "tops" || category === "top") return "top";
  if (category === "bottoms" || category === "bottom") return "bottom";
  if (category === "outerwear") return "outerwear";
  if (category === "shoes") return "shoes";
  return null;
}

export function reopenSavedOutfit(outfit: SavedOutfit) {
  const selected: SelectedBySlot = {};
  const unavailableSlots: Slot[] = [];

  for (const saved of outfit.items) {
    if (!saved.item || saved.itemId == null) {
      unavailableSlots.push(saved.slot);
      continue;
    }
    const slot = normalizeSavedItemCategory(saved.item.category);
    if (!slot || slot !== saved.slot) {
      unavailableSlots.push(saved.slot);
      continue;
    }
    const item: Item = {
      id: saved.item.id,
      name: resolveCatalogDisplayName(saved.item),
      category: slot,
      image: resolveCatalogImagePath({ id: saved.item.id, image: saved.item.image }),
      fitIntent: normalizeFitIntent(saved.item.fitIntent),
      ...(saved.item.style_tags ? { style_tags: saved.item.style_tags } : {}),
    };
    if (saved.item.universal_fit === false || !isItemReadyForPreset(item, "rectangle")) {
      unavailableSlots.push(slot);
      continue;
    }
    selected[slot] = item;
  }

  return { selected, unavailableSlots };
}

export function prependSavedOutfit(outfits: SavedOutfit[], saved: SavedOutfit) {
  return [saved, ...outfits.filter((outfit) => outfit.id !== saved.id)];
}

export function removeSavedOutfit(outfits: SavedOutfit[], outfitId: string) {
  return outfits.filter((outfit) => outfit.id !== outfitId);
}

export function selectAvailableSavedOutfitId(
  outfits: SavedOutfit[],
  preferredId: string | null
) {
  return preferredId && outfits.some((outfit) => outfit.id === preferredId)
    ? preferredId
    : outfits[0]?.id ?? null;
}

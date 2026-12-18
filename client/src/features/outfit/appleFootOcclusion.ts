import type { BodyPreset } from "../../config/bodyPresets.js";
import { ITEM_OVERLAY_PLACEMENTS, isItemReadyForPreset, resolveBodyPlacement } from "../../config/overlayPlacements.js";
import type { Item } from "./types.js";

const APPLE_SHOE_ASSETS: Readonly<Record<string, string>> = {
  black_wavy_sole_sneakers: "/images/shoes/black_sneakers_apple_wear.png",
  camel_short_shearling_boots: "/images/shoes/camel_boots_apple_wear.png",
};

// Experimental background restoration for the current Apple reference canvas only.
export function resolveAppleFootOcclusion(
  bodyPreset: BodyPreset,
  shoe: Pick<Item, "id" | "image" | "category"> | undefined,
): string | null {
  if (bodyPreset !== "apple" || !shoe || shoe.category !== "shoes") return null;
  const expectedWear = APPLE_SHOE_ASSETS[shoe.id];
  if (!expectedWear || !isItemReadyForPreset(shoe, bodyPreset)) return null;
  const resolved = resolveBodyPlacement(ITEM_OVERLAY_PLACEMENTS[shoe.id], bodyPreset);
  return resolved?.overlayImagePath === expectedWear
    ? "/images/shoes/apple_feet_occlusion.png"
    : null;
}

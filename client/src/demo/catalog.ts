import type { Item } from "../features/outfit/types.js";
import { isItemReadyForPreset, resolveCatalogImagePath } from "../config/overlayPlacements.js";
import { resolveCatalogDisplayName } from "../features/outfit/catalogDisplayNames.js";

// Curated snapshot of /api/outfits/simple with the shipped, calibrated garments.
const snapshot: Item[] = [
  {
    "id": "forest_green_striped_oversized_long_sleeve",
    "name": "Forest Green Striped Oversized Long Sleeve",
    "image": "/images/catalog/tops/forest_green_striped_oversized_long_sleeve.png",
    "fitIntent": "oversized",
    "category": "top"
  },
  {
    "id": "gray_sweater",
    "name": "Gray Oversized Sweater",
    "image": "/images/tops/gray_sweater.png",
    "fitIntent": "oversized",
    "category": "top"
  },
  {
    "id": "ivory_fitted_tee",
    "name": "Ivory Fitted Tee",
    "image": "/images/tops/ivory_fitted_tee.png",
    "fitIntent": "fitted",
    "category": "top"
  },
  {
    "id": "blue_denim_bermuda_shorts",
    "name": "Blue Denim Bermuda Shorts",
    "image": "/images/catalog/bottoms/blue_denim_bermuda_shorts.png",
    "fitIntent": "relaxed",
    "category": "bottom"
  },
  {
    "id": "bottom_001",
    "name": "jeans baggy dark blue",
    "image": "/images/bottoms/jeans_baggy_fall_blue.png",
    "fitIntent": "relaxed",
    "category": "bottom"
  },
  {
    "id": "ripped_wideleg_jeans",
    "name": "Ripped Wide-Leg Jeans",
    "image": "/images/catalog/bottoms/ripped_wideleg_jeans.png",
    "fitIntent": "relaxed",
    "category": "bottom"
  },
  {
    "id": "oversized_chocolate_leather_jacket",
    "name": "Oversized Chocolate Leather Jacket",
    "image": "/images/catalog/outerwear/oversized_chocolate_leather_jacket.png",
    "fitIntent": "oversized",
    "category": "outerwear"
  },
  {
    "id": "oversized_red_plaid_shirt",
    "name": "Oversized Red Plaid Shirt",
    "image": "/images/catalog/outerwear/oversized_red_plaid_shirt.png",
    "fitIntent": "oversized",
    "category": "outerwear"
  },
  {
    "id": "black_wavy_sole_sneakers",
    "name": "Black Wavy-Sole Sneakers",
    "image": "/images/catalog/shoes/black_wavy_sole_sneakers_catalog.png",
    "fitIntent": "regular",
    "category": "shoes"
  },
  {
    "id": "camel_short_shearling_boots",
    "name": "Camel Short Shearling Boots",
    "image": "/images/catalog/shoes/camel_short_shearling_boots.png",
    "fitIntent": "regular",
    "category": "shoes"
  }
];

export const demoCatalog = snapshot.filter(item => isItemReadyForPreset(item, "rectangle")).map(item => ({
  ...item,
  name: resolveCatalogDisplayName(item),
  image: resolveCatalogImagePath(item),
}));

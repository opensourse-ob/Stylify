const DISPLAY_NAMES = new Map([
  ["forest_green_striped_oversized_long_sleeve", "Green Striped Sweater"],
  ["gray_sweater", "Gray Sweater"],
  ["ivory_fitted_tee", "White T-Shirt"],
  ["bottom_001", "Dark Wash Jeans"],
  ["ripped_wideleg_jeans", "Light Wash Ripped Jeans"],
  ["blue_denim_bermuda_shorts", "Denim Bermuda Shorts"],
  ["oversized_red_plaid_shirt", "Red Plaid Shirt"],
  ["oversized_chocolate_leather_jacket", "Brown Leather Jacket"],
  ["black_wavy_sole_sneakers", "Black Sneakers"],
  ["camel_short_shearling_boots", "Camel Shearling Boots"],
]);

export function resolveCatalogDisplayName(item: { id: string; name: string }): string {
  return DISPLAY_NAMES.get(item.id) ?? item.name;
}

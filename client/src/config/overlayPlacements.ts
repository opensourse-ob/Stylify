import type { BodyPreset } from "./bodyPresets.js";
import { bodyLandmarkProfiles } from "./bodyLandmarkProfiles.js";

export type OverlayPlacement = {
  rect: {
    topPct: number;
    leftPct: number;
    widthPct: number;
    heightPct: number;
  };
  translateXPct: number;
  translateYPct: number;
  scaleX: number;
  scaleY: number;
  transformOrigin: "center top" | "center center";
  zIndex: number;
};

export type BodyOverlayPlacement = OverlayPlacement & {
  overlayImagePath?: string;
};

export type OverlayPlacementConfig = {
  catalogImagePath: string;
  legacyCatalogImagePaths?: readonly string[];
  base?: BodyOverlayPlacement;
  bodyPresets?: Partial<Record<BodyPreset, BodyOverlayPlacement>>;
};

// These Wear images already occupy the exact avatar canvas; keep their native placement.
const fullCanvasShoeOverlay = (overlayImagePath: string): BodyOverlayPlacement => ({
  overlayImagePath,
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
  translateXPct: 0,
  translateYPct: 0,
  scaleX: 1,
  scaleY: 1,
  transformOrigin: "center top",
  zIndex: 1,
});

export const ITEM_OVERLAY_PLACEMENTS: Record<string, OverlayPlacementConfig> = {
  black_wavy_sole_sneakers: {
    catalogImagePath: "/images/catalog/shoes/black_wavy_sole_sneakers_catalog.png",
    bodyPresets: {
      apple: fullCanvasShoeOverlay("/images/shoes/black_sneakers_apple_wear.png"),
      rectangle: {
        overlayImagePath: "/images/shoes/black_wavy_sole_sneakers_worn.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0,
        translateYPct: 0,
        scaleX: 1,
        scaleY: 1,
        transformOrigin: "center top",
        zIndex: 1,
      },
    },
  },
  camel_short_shearling_boots: {
    catalogImagePath: "/images/catalog/shoes/camel_short_shearling_boots.png",
    bodyPresets: {
      apple: fullCanvasShoeOverlay("/images/shoes/camel_boots_apple_wear.png"),
      rectangle: fullCanvasShoeOverlay("/images/shoes/camel_short_shearling_boots_overlay.png"),
    },
  },
  forest_green_striped_oversized_long_sleeve: {
    catalogImagePath: "/images/catalog/tops/forest_green_striped_oversized_long_sleeve.png",
    legacyCatalogImagePaths: [
      "/images/tops/forest_green_striped_oversized_long_sleeve_overlay.png",
    ],
    bodyPresets: {
      rectangle: {
        overlayImagePath: "/images/tops/forest_green_striped_oversized_long_sleeve_overlay.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0,
        translateYPct: 0,
        scaleX: 1,
        scaleY: 1,
        transformOrigin: "center top",
        zIndex: 2,
      },
    },
  },
  blue_denim_bermuda_shorts: {
    catalogImagePath: "/images/catalog/bottoms/blue_denim_bermuda_shorts.png",
    legacyCatalogImagePaths: [
      "/images/bottoms/blue_denim_bermuda_shorts_overlay.png",
    ],
    bodyPresets: {
      rectangle: {
        overlayImagePath: "/images/bottoms/blue_denim_bermuda_shorts_overlay.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0,
        translateYPct: 0,
        scaleX: 1,
        scaleY: 1,
        transformOrigin: "center top",
        zIndex: 1,
      },
    },
  },
  oversized_chocolate_leather_jacket: {
    catalogImagePath: "/images/catalog/outerwear/oversized_chocolate_leather_jacket.png",
    legacyCatalogImagePaths: [
      "/images/outerwear/oversized_chocolate_leather_jacket_overlay.png",
    ],
    bodyPresets: {
      rectangle: {
        overlayImagePath: "/images/outerwear/oversized_chocolate_leather_jacket_overlay.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0,
        translateYPct: 0,
        scaleX: 0.87,
        scaleY: 0.96,
        transformOrigin: "center top",
        zIndex: 3,
      },
    },
  },
  oversized_red_plaid_shirt: {
    catalogImagePath: "/images/catalog/outerwear/oversized_red_plaid_shirt.png",
    legacyCatalogImagePaths: [
      "/images/outerwear/oversized_red_plaid_shirt_overlay.png",
    ],
    bodyPresets: {
      rectangle: {
        overlayImagePath: "/images/outerwear/oversized_red_plaid_shirt_overlay.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0,
        translateYPct: 0,
        scaleX: 1,
        scaleY: 1,
        transformOrigin: "center top",
        zIndex: 3,
      },
    },
  },
  gray_sweater: {
    catalogImagePath: "/images/catalog/tops/gray_sweater.png",
    legacyCatalogImagePaths: ["/images/tops/gray_sweater.png"],
    bodyPresets: {
      rectangle: {
        overlayImagePath: "/images/tops/gray_sweater.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0.4,
        translateYPct: 1.0,
        scaleX: 1,
        scaleY: 1,
        transformOrigin: "center top",
        zIndex: 3,
      },
    },
  },
  ripped_wideleg_jeans: {
    catalogImagePath: "/images/catalog/bottoms/ripped_wideleg_jeans.png",
    legacyCatalogImagePaths: [
      "/images/bottoms/ripped_wideleg_jeans_overlay.png",
    ],
    bodyPresets: {
      rectangle: {
        overlayImagePath: "/images/bottoms/ripped_wideleg_jeans_overlay.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0,
        translateYPct: 0,
        scaleX: 1,
        scaleY: 1,
        transformOrigin: "center top",
        zIndex: 1,
      },
    },
  },
  bottom_001: {
    catalogImagePath: "/images/catalog/bottoms/jeans_baggy_fall_blue.png",
    legacyCatalogImagePaths: ["/images/bottoms/jeans_baggy_fall_blue.png"],
    bodyPresets: {
      rectangle: {
        overlayImagePath: "/images/overlays/rectangle/bottoms/jeans_baggy_fall_blue.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0,
        translateYPct: 0,
        scaleX: 1,
        scaleY: 1,
        transformOrigin: "center top",
        zIndex: 1,
      },
    },
  },
  ivory_fitted_tee: {
    catalogImagePath: "/images/catalog/tops/ivory_fitted_tee.png",
    legacyCatalogImagePaths: ["/images/tops/ivory_fitted_tee.png"],
    bodyPresets: {
      rectangle: {
        overlayImagePath: "/images/tops/ivory_fitted_tee.png",
        rect: {
          topPct: 0,
          leftPct: 0,
          widthPct: 100,
          heightPct: 100,
        },
        translateXPct: 0.3,
        translateYPct: 4.5,
        scaleX: 0.64,
        scaleY: 0.63,
        transformOrigin: "center top",
        zIndex: 2,
      },
    },
  },
};

export function resolveBodyPlacement(
  config: OverlayPlacementConfig,
  bodyPreset: BodyPreset
) {
  return config.bodyPresets?.[bodyPreset] ?? config.base;
}

type OverlayItemIdentity = {
  id: string;
  image: string;
};

type OverlaySelection = Partial<Record<"top" | "bottom" | "outerwear" | "shoes", OverlayItemIdentity>>;

function matchesCatalogIdentity(
  item: OverlayItemIdentity,
  config: OverlayPlacementConfig
) {
  return item.image === config.catalogImagePath ||
    config.legacyCatalogImagePaths?.includes(item.image) === true;
}

export function resolveCatalogImagePath(item: OverlayItemIdentity) {
  const configured = ITEM_OVERLAY_PLACEMENTS[item.id];
  return configured && matchesCatalogIdentity(item, configured)
    ? configured.catalogImagePath
    : item.image;
}

export function isItemReadyForPreset(
  item: OverlayItemIdentity,
  bodyPreset: BodyPreset
) {
  const configured = ITEM_OVERLAY_PLACEMENTS[item.id];
  return Boolean(
    configured &&
    matchesCatalogIdentity(item, configured) &&
    configured.bodyPresets?.[bodyPreset]
  );
}

export function resolveOverlayPlacement(
  item: OverlayItemIdentity,
  bodyPreset: BodyPreset,
  fallback: OverlayPlacement
): {
  placement: OverlayPlacement;
  imagePath: string;
  source: "manifest" | "fallback";
  reference?: Pick<typeof bodyLandmarkProfiles.pear, "canvas" | "ankle" | "floorBaseline">;
} {
  const configured = ITEM_OVERLAY_PLACEMENTS[item.id];
  if (!configured || !matchesCatalogIdentity(item, configured)) {
    return { placement: fallback, imagePath: item.image, source: "fallback" as const };
  }

  const resolved = resolveBodyPlacement(configured, bodyPreset);
  if (!resolved) {
    return { placement: fallback, imagePath: item.image, source: "fallback" as const };
  }
  const { overlayImagePath, ...placement } = resolved;
  return {
    placement,
    imagePath: overlayImagePath ?? item.image,
    source: "manifest" as const,
  };
}

export function resolvePearShoePlacement(item: OverlayItemIdentity, fallback: OverlayPlacement) {
  const config = ITEM_OVERLAY_PLACEMENTS[item.id];
  if (config && matchesCatalogIdentity(item, config)) {
    const wear = [config.bodyPresets?.pear, config.bodyPresets?.rectangle, config.base]
      .find((candidate) => candidate?.overlayImagePath);
    if (wear?.overlayImagePath) {
      const { overlayImagePath, ...placement } = wear;
      const { canvas, ankle, floorBaseline } = bodyLandmarkProfiles.pear;
      // Keep the source placement until Wear-space ankle and sole anchors are calibrated.
      return { placement, imagePath: overlayImagePath, source: "manifest" as const,
        reference: { canvas, ankle, floorBaseline } };
    }
  }
  return resolveOverlayPlacement(item, "pear", fallback);
}

export function resolveOverlayZIndex(
  item: OverlayItemIdentity,
  selectedBySlot: OverlaySelection,
  defaultZIndex: number
) {
  const top = selectedBySlot.top;
  const bottom = selectedBySlot.bottom;
  const isTuckedPair =
    item.id === "bottom_001" &&
    item.image === ITEM_OVERLAY_PLACEMENTS.bottom_001.catalogImagePath &&
    bottom?.id === "bottom_001" &&
    bottom.image === ITEM_OVERLAY_PLACEMENTS.bottom_001.catalogImagePath &&
    top?.id === "ivory_fitted_tee" &&
    top.image === ITEM_OVERLAY_PLACEMENTS.ivory_fitted_tee.catalogImagePath;

  return isTuckedPair ? 3 : defaultZIndex;
}

export function overlayPlacementStyle(placement: OverlayPlacement) {
  return {
    position: "absolute" as const,
    top: `${placement.rect.topPct}%`,
    left: `${placement.rect.leftPct}%`,
    width: `${placement.rect.widthPct}%`,
    height: `${placement.rect.heightPct}%`,
    transform: `translate(${placement.translateXPct}%, ${placement.translateYPct}%) scale(${placement.scaleX}, ${placement.scaleY})`,
    transformOrigin: placement.transformOrigin,
    zIndex: placement.zIndex,
  };
}

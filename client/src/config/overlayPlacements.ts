import type { BodyPreset } from "./bodyPresets.js";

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

export const ITEM_OVERLAY_PLACEMENTS: Record<string, OverlayPlacementConfig> = {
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
    catalogImagePath: "/images/tops/ivory_fitted_tee.png",
    bodyPresets: {
      rectangle: {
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

export function resolveOverlayPlacement(
  item: OverlayItemIdentity,
  bodyPreset: BodyPreset,
  fallback: OverlayPlacement
) {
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

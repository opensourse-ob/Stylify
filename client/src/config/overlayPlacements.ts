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

export type OverlayPlacementConfig = {
  expectedImagePath: string;
  base?: OverlayPlacement;
  bodyPresets?: Partial<Record<BodyPreset, OverlayPlacement>>;
};

export const ITEM_OVERLAY_PLACEMENTS: Record<string, OverlayPlacementConfig> = {
  ivory_fitted_tee: {
    expectedImagePath: "/images/tops/ivory_fitted_tee.png",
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

export function resolveOverlayPlacement(
  item: OverlayItemIdentity,
  bodyPreset: BodyPreset,
  fallback: OverlayPlacement
) {
  const configured = ITEM_OVERLAY_PLACEMENTS[item.id];
  if (!configured || configured.expectedImagePath !== item.image) {
    return { placement: fallback, source: "fallback" as const };
  }

  const placement = resolveBodyPlacement(configured, bodyPreset);
  return placement
    ? { placement, source: "manifest" as const }
    : { placement: fallback, source: "fallback" as const };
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

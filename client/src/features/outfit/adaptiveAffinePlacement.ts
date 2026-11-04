import type { BodyLandmarkProfile, CanvasPoint } from "../../config/bodyLandmarkProfiles.js";
import type { BodyPreset } from "../../config/bodyPresets.js";
import type { OverlayPlacement } from "../../config/overlayPlacements.js";
import type { FitIntent } from "./types.js";

export type AdaptiveAffineCategory = "tops" | "bottoms" | "shoes";

export type AdaptiveAffinePlacementResult =
  | { status: "identity" | "accepted"; placement: OverlayPlacement; reason: string }
  | { status: "fallback"; reason: string };

export type AdaptiveAffinePlacementInput = Readonly<{
  calibratedPlacement: OverlayPlacement;
  category: AdaptiveAffineCategory | string;
  fitIntent: FitIntent;
  sourceBodyPreset: BodyPreset;
  destinationBodyPreset: BodyPreset;
  sourceLandmarks: BodyLandmarkProfile;
  destinationLandmarks: BodyLandmarkProfile;
}>;

// Ease affects width only: garment length remains governed by body landmarks.
// These deliberately small normalized multipliers preserve the source silhouette.
export const FIT_INTENT_WIDTH_MULTIPLIERS: Readonly<Record<FitIntent, number>> = {
  fitted: 0.98,
  regular: 1,
  relaxed: 1.015,
  oversized: 1.03,
};

const SCALE_X_LIMITS = { min: 0.8, max: 1.6 } as const;
const SCALE_Y_LIMITS = { min: 0.85, max: 1.4 } as const;
const MAX_TRANSLATION_PCT = 10;

const center = (left: CanvasPoint, right: CanvasPoint): CanvasPoint => ({
  x: (left.x + right.x) / 2,
  y: (left.y + right.y) / 2,
});
const distanceX = (left: CanvasPoint, right: CanvasPoint) => Math.abs(right.x - left.x);
const finitePoint = (value: CanvasPoint) => Number.isFinite(value.x) && Number.isFinite(value.y);

function measurements(category: string, profile: BodyLandmarkProfile) {
  if (category === "tops") {
    return {
      anchor: profile.neckCenter,
      width: distanceX(profile.shoulder.viewerLeft, profile.shoulder.viewerRight) * 0.75
        + distanceX(profile.waist.viewerLeft, profile.waist.viewerRight) * 0.25,
      height: center(profile.hips.viewerLeft, profile.hips.viewerRight).y - profile.neckCenter.y,
      points: [profile.neckCenter, profile.shoulder.viewerLeft, profile.shoulder.viewerRight,
        profile.waist.viewerLeft, profile.waist.viewerRight, profile.hips.viewerLeft, profile.hips.viewerRight],
    };
  }
  if (category === "bottoms") {
    const waist = center(profile.waist.viewerLeft, profile.waist.viewerRight);
    const ankles = center(profile.ankle.viewerLeft, profile.ankle.viewerRight);
    return {
      anchor: waist,
      width: (distanceX(profile.waist.viewerLeft, profile.waist.viewerRight)
        + distanceX(profile.hips.viewerLeft, profile.hips.viewerRight)) / 2,
      height: ankles.y - waist.y,
      points: [profile.waist.viewerLeft, profile.waist.viewerRight, profile.hips.viewerLeft,
        profile.hips.viewerRight, profile.ankle.viewerLeft, profile.ankle.viewerRight],
    };
  }
  if (category === "shoes") {
    const feet = center(profile.footCenter.viewerLeft, profile.footCenter.viewerRight);
    const ankles = center(profile.ankle.viewerLeft, profile.ankle.viewerRight);
    return {
      anchor: feet,
      width: distanceX(profile.footCenter.viewerLeft, profile.footCenter.viewerRight),
      height: profile.floorBaseline - ankles.y,
      points: [profile.footCenter.viewerLeft, profile.footCenter.viewerRight,
        profile.ankle.viewerLeft, profile.ankle.viewerRight],
    };
  }
  return null;
}

export function calculateAdaptiveAffinePlacement(
  input: AdaptiveAffinePlacementInput,
): AdaptiveAffinePlacementResult {
  if (input.sourceBodyPreset === "rectangle" && input.destinationBodyPreset === "rectangle") {
    return { status: "identity", placement: input.calibratedPlacement, reason: "same_body_preset" };
  }
  if (input.sourceBodyPreset !== "rectangle" || input.destinationBodyPreset !== "apple") {
    return { status: "fallback", reason: "unsupported_body_pair" };
  }

  const source = measurements(input.category, input.sourceLandmarks);
  const destination = measurements(input.category, input.destinationLandmarks);
  if (!source || !destination) return { status: "fallback", reason: "unsupported_category" };

  const canvasValues = [input.sourceLandmarks.canvas.width, input.sourceLandmarks.canvas.height,
    input.destinationLandmarks.canvas.width, input.destinationLandmarks.canvas.height];
  if ([...source.points, ...destination.points].some((point) => !finitePoint(point))
    || canvasValues.some((value) => !Number.isFinite(value) || value <= 0)
    || source.width <= 0 || source.height <= 0 || destination.width <= 0 || destination.height <= 0) {
    return { status: "fallback", reason: "invalid_landmarks" };
  }

  const scaleX = destination.width / source.width * FIT_INTENT_WIDTH_MULTIPLIERS[input.fitIntent];
  const scaleY = destination.height / source.height;
  const translateXPct = (destination.anchor.x / input.destinationLandmarks.canvas.width
    - source.anchor.x / input.sourceLandmarks.canvas.width) * 100;
  const translateYPct = (destination.anchor.y / input.destinationLandmarks.canvas.height
    - source.anchor.y / input.sourceLandmarks.canvas.height) * 100;

  if (scaleX < SCALE_X_LIMITS.min || scaleX > SCALE_X_LIMITS.max
    || scaleY < SCALE_Y_LIMITS.min || scaleY > SCALE_Y_LIMITS.max
    || Math.abs(translateXPct) > MAX_TRANSLATION_PCT
    || Math.abs(translateYPct) > MAX_TRANSLATION_PCT) {
    return { status: "fallback", reason: "transform_out_of_bounds" };
  }

  return {
    status: "accepted",
    reason: "canonical_landmark_affine_fit",
    placement: {
      ...input.calibratedPlacement,
      translateXPct: input.calibratedPlacement.translateXPct + translateXPct,
      translateYPct: input.calibratedPlacement.translateYPct + translateYPct,
      scaleX: input.calibratedPlacement.scaleX * scaleX,
      scaleY: input.calibratedPlacement.scaleY * scaleY,
    },
  };
}

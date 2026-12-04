import type { BodyLandmarkProfile, CanvasPoint } from "../../config/bodyLandmarkProfiles.js";
import type { BodyPreset } from "../../config/bodyPresets.js";
import type { OverlayPlacement } from "../../config/overlayPlacements.js";
import type { FitIntent } from "./types.js";

export type AdaptiveAffineCategory = "tops" | "bottoms" | "outerwear";

type AffineLandmarks = Pick<BodyLandmarkProfile, "canvas" | "neckCenter" | "shoulder" | "waist" | "hips">
  & Partial<Pick<BodyLandmarkProfile, "ankle">>;

export type AdaptiveAffinePlacementResult =
  | { status: "identity" | "accepted"; placement: OverlayPlacement; reason: string }
  | { status: "fallback"; reason: string };

export type AdaptiveAffinePlacementInput = Readonly<{
  calibratedPlacement: OverlayPlacement;
  category: AdaptiveAffineCategory | string;
  fitIntent: FitIntent;
  sourceBodyPreset: BodyPreset;
  destinationBodyPreset: BodyPreset;
  sourceLandmarks: AffineLandmarks;
  destinationLandmarks: AffineLandmarks;
}>;

// Ease affects width only: garment length remains governed by body landmarks.
// These deliberately small normalized multipliers preserve the source silhouette.
export const FIT_INTENT_WIDTH_MULTIPLIERS: Readonly<Record<FitIntent, number>> = {
  fitted: 0.98,
  regular: 1,
  relaxed: 1.015,
  oversized: 1.03,
};

export const RELATIVE_SCALE_LIMITS = {
  scaleX: {
    min: 0.9,
    maxByCategory: { tops: 1.25, bottoms: 1.28, outerwear: 1.3 },
  },
  scaleY: { min: 0.92, max: 1.12 },
} as const;
const RAW_SCALE_SAFETY_LIMITS = { min: 0.5, max: 2 } as const;
const MAX_TRANSLATION_PCT = 10;

const center = (left: CanvasPoint, right: CanvasPoint): CanvasPoint => ({
  x: (left.x + right.x) / 2,
  y: (left.y + right.y) / 2,
});
const distanceX = (left: CanvasPoint, right: CanvasPoint) => Math.abs(right.x - left.x);
const finitePoint = (value: CanvasPoint) => Number.isFinite(value.x) && Number.isFinite(value.y);

function measurements(category: string, profile: AffineLandmarks) {
  if (category === "tops" || category === "outerwear") {
    return {
      anchor: profile.neckCenter,
      widths: [
        distanceX(profile.shoulder.viewerLeft, profile.shoulder.viewerRight),
        distanceX(profile.waist.viewerLeft, profile.waist.viewerRight),
        distanceX(profile.hips.viewerLeft, profile.hips.viewerRight),
      ] as const,
      height: center(profile.hips.viewerLeft, profile.hips.viewerRight).y - profile.neckCenter.y,
      points: [profile.neckCenter, profile.shoulder.viewerLeft, profile.shoulder.viewerRight,
        profile.waist.viewerLeft, profile.waist.viewerRight, profile.hips.viewerLeft, profile.hips.viewerRight],
    };
  }
  if (category === "bottoms" && profile.ankle) {
    const waist = center(profile.waist.viewerLeft, profile.waist.viewerRight);
    const ankles = center(profile.ankle.viewerLeft, profile.ankle.viewerRight);
    return {
      anchor: waist,
      widths: [
        distanceX(profile.waist.viewerLeft, profile.waist.viewerRight),
        distanceX(profile.hips.viewerLeft, profile.hips.viewerRight),
        distanceX(profile.hips.viewerLeft, profile.hips.viewerRight),
      ] as const,
      height: ankles.y - waist.y,
      points: [profile.waist.viewerLeft, profile.waist.viewerRight, profile.hips.viewerLeft,
        profile.hips.viewerRight, profile.ankle.viewerLeft, profile.ankle.viewerRight],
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
  if (input.sourceBodyPreset !== "rectangle"
    || (input.destinationBodyPreset !== "apple" && !(input.destinationBodyPreset === "pear" && input.category === "tops"))) {
    return { status: "fallback", reason: "unsupported_body_pair" };
  }

  const source = measurements(input.category, input.sourceLandmarks);
  const destination = measurements(input.category, input.destinationLandmarks);
  if (!source || !destination) return { status: "fallback", reason: "unsupported_category" };

  const canvasValues = [input.sourceLandmarks.canvas.width, input.sourceLandmarks.canvas.height,
    input.destinationLandmarks.canvas.width, input.destinationLandmarks.canvas.height];
  if ([...source.points, ...destination.points].some((point) => !finitePoint(point))
    || canvasValues.some((value) => !Number.isFinite(value) || value <= 0)
    || source.widths.some((width) => width <= 0)
    || destination.widths.some((width) => width <= 0)
    || source.height <= 0 || destination.height <= 0) {
    return { status: "fallback", reason: "invalid_landmarks" };
  }

  const widthRatio = input.category === "tops"
    ? destination.widths[0] / source.widths[0] * 0.45
      + destination.widths[1] / source.widths[1] * 0.55
    : input.category === "bottoms"
      ? destination.widths[0] / source.widths[0] * 0.35
        + destination.widths[1] / source.widths[1] * 0.65
      : input.category === "outerwear"
        ? destination.widths[0] / source.widths[0] * 0.4
          + destination.widths[1] / source.widths[1] * 0.25
          + destination.widths[2] / source.widths[2] * 0.35
        : destination.widths[0] / source.widths[0];
  const rawScaleX = widthRatio * FIT_INTENT_WIDTH_MULTIPLIERS[input.fitIntent];
  const rawScaleY = destination.height / source.height;
  if (!Number.isFinite(rawScaleX) || !Number.isFinite(rawScaleY)
    || rawScaleX < RAW_SCALE_SAFETY_LIMITS.min || rawScaleX > RAW_SCALE_SAFETY_LIMITS.max
    || rawScaleY < RAW_SCALE_SAFETY_LIMITS.min || rawScaleY > RAW_SCALE_SAFETY_LIMITS.max) {
    return { status: "fallback", reason: "transform_out_of_bounds" };
  }

  const categoryMaxScaleX = RELATIVE_SCALE_LIMITS.scaleX.maxByCategory[
    input.category as AdaptiveAffineCategory
  ];
  const scaleX = Math.min(categoryMaxScaleX,
    Math.max(RELATIVE_SCALE_LIMITS.scaleX.min, rawScaleX));
  const scaleY = Math.min(RELATIVE_SCALE_LIMITS.scaleY.max,
    Math.max(RELATIVE_SCALE_LIMITS.scaleY.min, rawScaleY));
  const sourceAnchorX = source.anchor.x / input.sourceLandmarks.canvas.width;
  const sourceAnchorY = source.anchor.y / input.sourceLandmarks.canvas.height;
  const destinationAnchorX = destination.anchor.x / input.destinationLandmarks.canvas.width;
  const destinationAnchorY = destination.anchor.y / input.destinationLandmarks.canvas.height;
  const translateXPct = (destinationAnchorX - sourceAnchorX) * 100;
  const translateYPct = (destinationAnchorY - sourceAnchorY) * 100;

  if (Math.abs(translateXPct) > MAX_TRANSLATION_PCT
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

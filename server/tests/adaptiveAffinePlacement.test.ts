import assert from "node:assert/strict";
import test from "node:test";

import { bodyLandmarkProfiles, type BodyLandmarkProfile } from "../../client/src/config/bodyLandmarkProfiles.js";
import {
  calculateAdaptiveAffinePlacement,
  FIT_INTENT_WIDTH_MULTIPLIERS,
  RELATIVE_SCALE_LIMITS,
} from "../../client/src/features/outfit/adaptiveAffinePlacement.js";

const placement = {
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
  translateXPct: 0.4,
  translateYPct: 1,
  scaleX: 0.9,
  scaleY: 0.95,
  transformOrigin: "center top" as const,
  zIndex: 2,
};

const calculate = (category: string, fitIntent: "fitted" | "regular" | "relaxed" | "oversized") =>
  calculateAdaptiveAffinePlacement({
    calibratedPlacement: placement,
    category,
    fitIntent,
    sourceBodyPreset: "rectangle",
    destinationBodyPreset: "apple",
    sourceLandmarks: bodyLandmarkProfiles.rectangle,
    destinationLandmarks: bodyLandmarkProfiles.apple,
  });

test("Rectangle identity preserves the exact calibrated placement", () => {
  const result = calculateAdaptiveAffinePlacement({
    calibratedPlacement: placement,
    category: "tops",
    fitIntent: "oversized",
    sourceBodyPreset: "rectangle",
    destinationBodyPreset: "rectangle",
    sourceLandmarks: bodyLandmarkProfiles.rectangle,
    destinationLandmarks: bodyLandmarkProfiles.rectangle,
  });
  assert.equal(result.status, "identity");
  assert.ok("placement" in result);
  assert.strictEqual(result.placement, placement);
});

test("Apple fitted top composes with calibrated placement without mutating it", () => {
  const before = structuredClone(placement);
  const fitted = calculate("tops", "fitted");
  assert.equal(fitted.status, "accepted");
  assert.ok("placement" in fitted);
  assert.ok(Math.abs(fitted.placement.translateXPct
    - (placement.translateXPct + 3 / 1024 * 100)) < 1e-12);
  assert.ok(Math.abs(fitted.placement.translateYPct
    - (placement.translateYPct - 11 / 1536 * 100)) < 1e-12);
  assert.ok(fitted.placement.scaleX > placement.scaleX);
  assert.ok(fitted.placement.scaleY > placement.scaleY);
  assert.deepEqual(placement, before);
});

test("Apple oversized top remains bounded when fit ease saturates the clamp", () => {
  const fitted = calculate("tops", "fitted");
  const oversized = calculate("tops", "oversized");
  assert.equal(fitted.status, "accepted");
  assert.equal(oversized.status, "accepted");
  assert.ok("placement" in fitted && "placement" in oversized);
  assert.equal(oversized.placement.scaleX / placement.scaleX,
    RELATIVE_SCALE_LIMITS.scaleX.maxByCategory.tops);
  assert.equal(fitted.placement.scaleX / placement.scaleX,
    RELATIVE_SCALE_LIMITS.scaleX.maxByCategory.tops);
  assert.ok(FIT_INTENT_WIDTH_MULTIPLIERS.oversized > FIT_INTENT_WIDTH_MULTIPLIERS.fitted);
});

test("Apple relaxed bottom uses waist/hip and waist-to-ankle geometry", () => {
  const result = calculate("bottoms", "relaxed");
  assert.equal(result.status, "accepted");
  assert.ok("placement" in result && result.placement.scaleX > placement.scaleX);
});

test("Apple corrections are clamped before composing with calibrated placement", () => {
  for (const [category, fitIntent] of [
    ["tops", "oversized"], ["bottoms", "relaxed"], ["outerwear", "oversized"],
  ] as const) {
    const result = calculate(category, fitIntent);
    assert.equal(result.status, "accepted");
    assert.ok("placement" in result);
    const relativeScaleX = result.placement.scaleX / placement.scaleX;
    const relativeScaleY = result.placement.scaleY / placement.scaleY;
    assert.ok(relativeScaleX >= RELATIVE_SCALE_LIMITS.scaleX.min);
    assert.ok(relativeScaleX <= RELATIVE_SCALE_LIMITS.scaleX.maxByCategory[category]);
    assert.ok(relativeScaleY >= RELATIVE_SCALE_LIMITS.scaleY.min);
    assert.ok(relativeScaleY <= RELATIVE_SCALE_LIMITS.scaleY.max);
  }
});

test("Apple width uses category-weighted shoulder/waist and waist/hip ratios", () => {
  const destination = {
    ...bodyLandmarkProfiles.rectangle,
    shoulder: { viewerLeft: { x: 378.9, y: 302 }, viewerRight: { x: 645.1, y: 302 } },
    waist: { viewerLeft: { x: 437.6, y: 640 }, viewerRight: { x: 586.4, y: 640 } },
    hips: { viewerLeft: { x: 405.05, y: 719 }, viewerRight: { x: 618.95, y: 719 } },
  } as BodyLandmarkProfile;
  const input = {
    calibratedPlacement: placement,
    fitIntent: "regular" as const,
    sourceBodyPreset: "rectangle" as const,
    destinationBodyPreset: "apple" as const,
    sourceLandmarks: bodyLandmarkProfiles.rectangle,
    destinationLandmarks: destination,
  };
  const top = calculateAdaptiveAffinePlacement({ ...input, category: "tops" });
  const bottom = calculateAdaptiveAffinePlacement({ ...input, category: "bottoms" });
  assert.equal(top.status, "accepted");
  assert.equal(bottom.status, "accepted");
  assert.ok("placement" in top && "placement" in bottom);
  assert.ok(Math.abs(top.placement.scaleX / placement.scaleX - (1.1 * 0.45 + 1.2 * 0.55)) < 1e-12);
  assert.ok(Math.abs(bottom.placement.scaleX / placement.scaleX - (1.2 * 0.35 + 1.15 * 0.65)) < 1e-12);
});

test("Apple outerwear uses weighted shoulder, waist, and hip geometry", () => {
  const result = calculate("outerwear", "oversized");
  assert.equal(result.status, "accepted");
  assert.ok("placement" in result);
  assert.equal(result.placement.scaleX / placement.scaleX,
    RELATIVE_SCALE_LIMITS.scaleX.maxByCategory.outerwear);
});

test("missing landmarks return fallback", () => {
  const invalid = {
    ...bodyLandmarkProfiles.apple,
    neckCenter: { x: Number.NaN, y: 271 },
  } as BodyLandmarkProfile;
  const result = calculateAdaptiveAffinePlacement({
    calibratedPlacement: placement, category: "tops", fitIntent: "regular",
    sourceBodyPreset: "rectangle", destinationBodyPreset: "apple",
    sourceLandmarks: bodyLandmarkProfiles.rectangle, destinationLandmarks: invalid,
  });
  assert.deepEqual(result, { status: "fallback", reason: "invalid_landmarks" });
});

test("unsupported categories return fallback without item-specific behavior", () => {
  assert.deepEqual(calculate("accessories", "regular"), {
    status: "fallback", reason: "unsupported_category",
  });
});

test("extreme transforms return fallback", () => {
  const extreme = {
    ...bodyLandmarkProfiles.apple,
    shoulder: { viewerLeft: { x: 1, y: 302 }, viewerRight: { x: 1023, y: 302 } },
    waist: { viewerLeft: { x: 1, y: 653 }, viewerRight: { x: 1023, y: 653 } },
  } as BodyLandmarkProfile;
  const result = calculateAdaptiveAffinePlacement({
    calibratedPlacement: placement, category: "tops", fitIntent: "regular",
    sourceBodyPreset: "rectangle", destinationBodyPreset: "apple",
    sourceLandmarks: bodyLandmarkProfiles.rectangle, destinationLandmarks: extreme,
  });
  assert.deepEqual(result, { status: "fallback", reason: "transform_out_of_bounds" });
});

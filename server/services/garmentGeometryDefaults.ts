import type {
  GarmentEaseAllowances,
  GarmentFitIntent,
  GarmentRigidityWeights,
} from "../types/garmentGeometry";

const FIT_EASE: Record<GarmentFitIntent, GarmentEaseAllowances> = {
  fitted: { shoulder: -0.01, chest: 0.005, waist: 0, hip: 0.005, sleeve: 0.005, length: 0 },
  regular: { shoulder: 0.005, chest: 0.025, waist: 0.02, hip: 0.02, sleeve: 0.015, length: 0.005 },
  relaxed: { shoulder: 0.015, chest: 0.05, waist: 0.045, hip: 0.04, sleeve: 0.035, length: 0.01 },
  oversized: { shoulder: 0.035, chest: 0.09, waist: 0.085, hip: 0.075, sleeve: 0.065, length: 0.025 },
};

export function easeForFitIntent(fitIntent: GarmentFitIntent): GarmentEaseAllowances {
  return FIT_EASE[fitIntent];
}

export const DEFAULT_TOP_RIGIDITY: GarmentRigidityWeights = {
  collar: 0.95,
  cuffs: 0.95,
  seams: 0.9,
  sleeves: 0.62,
  torso: 0.55,
  transitions: 0.72,
};

export const DEFAULT_TOP_DEFORMATION_LIMITS = {
  minLocalScale: 0.8,
  maxLocalScale: 1.3,
  maxShear: 0.25,
  minTriangleAreaRatio: 0.65,
  maxTriangleAreaRatio: 1.4,
} as const;

export const STRIPE_SENSITIVE_MAX_SHEAR = 0.15;

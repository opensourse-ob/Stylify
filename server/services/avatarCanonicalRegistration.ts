import { normalizedPoint } from "./avatarGeometryCoordinates";
import { validateAvatarGeometryProfile } from "./avatarGeometryValidator";
import type {
  AvatarGeometryProfile,
  NormalizedPoint,
} from "../types/avatarGeometry";

export const CANONICAL_REGISTRATION_GATES = {
  minSilhouetteIoU: 0.94,
  maxCenterlineShift: 0.025,
  maxShoulderWidthDifference: 0.08,
  maxWaistWidthDifference: 0.1,
  maxHipWidthDifference: 0.1,
  maxWristDisplacement: 0.045,
  maxAnkleDisplacement: 0.035,
  maxRegistrationDisplacement: 0.06,
  minLocalScale: 0.85,
  maxLocalScale: 1.18,
  maxLocalShear: 0.18,
  minJacobian: 0.65,
  maxJacobian: 1.45,
} as const;

export type CanonicalRegistrationMeasurement = Readonly<{
  silhouetteIoU: number;
  centerlineShift: number;
  shoulderWidthDifference: number;
  waistWidthDifference: number;
  hipWidthDifference: number;
  wristDisplacement: number;
  ankleDisplacement: number;
  maxRegistrationDisplacement: number;
  minLocalScale: number;
  maxLocalScale: number;
  maxLocalShear: number;
  minJacobian: number;
  maxJacobian: number;
}>;

export interface CanonicalRegistrationField {
  map(point: NormalizedPoint): NormalizedPoint;
}

export function createAffineRegistrationField(transform: Readonly<{
  scaleX: number;
  scaleY: number;
  translateX: number;
  translateY: number;
}>): CanonicalRegistrationField {
  return {
    map: (point) => transformPoint(point, transform.scaleX, transform.scaleY, transform.translateX, transform.translateY),
  };
}

export type CanonicalAvatarRegistrationResult =
  | Readonly<{
      status: "geometry_ready";
      profile: AvatarGeometryProfile;
      measurements: CanonicalRegistrationMeasurement;
      errors: readonly string[];
    }>
  | Readonly<{
      status: "geometry_review_required" | "geometry_failed";
      profile: null;
      measurements: CanonicalRegistrationMeasurement;
      errors: readonly string[];
    }>;

function transformPoint(point: NormalizedPoint, scaleX: number, scaleY: number, translateX: number, translateY: number) {
  return normalizedPoint(point.x * scaleX + translateX, point.y * scaleY + translateY);
}

function transformProfile(
  canonical: AvatarGeometryProfile,
  input: Readonly<{
    avatarGenerationId: number;
    imageSha256: string;
    field: CanonicalRegistrationField;
  }>
): AvatarGeometryProfile {
  const t = (point: NormalizedPoint) => input.field.map(point);
  const cp = <T extends { point: NormalizedPoint; confidence: number }>(entry: T) => ({ ...entry, point: t(entry.point) });
  const segment = <T extends { inner: NormalizedPoint; outer: NormalizedPoint; confidence: number }>(entry: T) => ({ ...entry, inner: t(entry.inner), outer: t(entry.outer) });
  return {
    ...canonical,
    avatarGenerationId: input.avatarGenerationId,
    image: { ...canonical.image, sha256: input.imageSha256 },
    extractor: { name: "canonical-bounded-registration", version: "1" },
    landmarks: {
      ...canonical.landmarks,
      bodyCenterline: canonical.landmarks.bodyCenterline.map(cp),
      neckCenter: cp(canonical.landmarks.neckCenter),
      neckBoundary: segment(canonical.landmarks.neckBoundary),
      shoulders: { viewerLeft: cp(canonical.landmarks.shoulders.viewerLeft), viewerRight: cp(canonical.landmarks.shoulders.viewerRight) },
      armpits: { viewerLeft: cp(canonical.landmarks.armpits.viewerLeft), viewerRight: cp(canonical.landmarks.armpits.viewerRight) },
      elbows: { viewerLeft: cp(canonical.landmarks.elbows.viewerLeft), viewerRight: cp(canonical.landmarks.elbows.viewerRight) },
      wristCenters: { viewerLeft: cp(canonical.landmarks.wristCenters.viewerLeft), viewerRight: cp(canonical.landmarks.wristCenters.viewerRight) },
      handStartBoundaries: {
        viewerLeft: segment(canonical.landmarks.handStartBoundaries.viewerLeft),
        viewerRight: segment(canonical.landmarks.handStartBoundaries.viewerRight),
      },
      waist: segment(canonical.landmarks.waist),
      hips: segment(canonical.landmarks.hips),
      crotch: cp(canonical.landmarks.crotch),
      knees: { viewerLeft: cp(canonical.landmarks.knees.viewerLeft), viewerRight: cp(canonical.landmarks.knees.viewerRight) },
      ankles: { viewerLeft: segment(canonical.landmarks.ankles.viewerLeft), viewerRight: segment(canonical.landmarks.ankles.viewerRight) },
      footCenters: { viewerLeft: cp(canonical.landmarks.footCenters.viewerLeft), viewerRight: cp(canonical.landmarks.footCenters.viewerRight) },
      footBounds: { viewerLeft: segment(canonical.landmarks.footBounds.viewerLeft), viewerRight: segment(canonical.landmarks.footBounds.viewerRight) },
      floorBaseline: { ...canonical.landmarks.floorBaseline, y: t(normalizedPoint(0.5, canonical.landmarks.floorBaseline.y)).y },
    },
    silhouette: { ...canonical.silhouette, points: canonical.silhouette.points.map(t) },
    validation: { valid: false, errors: [], warnings: [] },
  };
}

export function registerCanonicalAvatarGeometry(input: Readonly<{
  canonical: AvatarGeometryProfile;
  avatarGenerationId: number;
  imageSha256: string;
  field: CanonicalRegistrationField;
  measurements: CanonicalRegistrationMeasurement;
}>): CanonicalAvatarRegistrationResult {
  const m = input.measurements;
  const failures = [
    m.silhouetteIoU < CANONICAL_REGISTRATION_GATES.minSilhouetteIoU && "SILHOUETTE_IOU",
    m.centerlineShift > CANONICAL_REGISTRATION_GATES.maxCenterlineShift && "CENTERLINE_SHIFT",
    m.shoulderWidthDifference > CANONICAL_REGISTRATION_GATES.maxShoulderWidthDifference && "SHOULDER_WIDTH",
    m.waistWidthDifference > CANONICAL_REGISTRATION_GATES.maxWaistWidthDifference && "WAIST_WIDTH",
    m.hipWidthDifference > CANONICAL_REGISTRATION_GATES.maxHipWidthDifference && "HIP_WIDTH",
    m.wristDisplacement > CANONICAL_REGISTRATION_GATES.maxWristDisplacement && "WRIST_DISPLACEMENT",
    m.ankleDisplacement > CANONICAL_REGISTRATION_GATES.maxAnkleDisplacement && "ANKLE_DISPLACEMENT",
    m.maxRegistrationDisplacement > CANONICAL_REGISTRATION_GATES.maxRegistrationDisplacement && "MAX_DISPLACEMENT",
    (m.minLocalScale < CANONICAL_REGISTRATION_GATES.minLocalScale || m.maxLocalScale > CANONICAL_REGISTRATION_GATES.maxLocalScale) && "LOCAL_SCALE",
    m.maxLocalShear > CANONICAL_REGISTRATION_GATES.maxLocalShear && "LOCAL_SHEAR",
    (m.minJacobian < CANONICAL_REGISTRATION_GATES.minJacobian || m.maxJacobian > CANONICAL_REGISTRATION_GATES.maxJacobian) && "JACOBIAN",
  ].filter((value): value is string => Boolean(value));
  if (failures.length) {
    const severe = m.silhouetteIoU < 0.85 || m.minJacobian <= 0 || m.maxRegistrationDisplacement > 0.12;
    return { status: severe ? "geometry_failed" : "geometry_review_required", profile: null, measurements: m, errors: failures };
  }
  const transferred = transformProfile(input.canonical, { field: input.field, avatarGenerationId: input.avatarGenerationId, imageSha256: input.imageSha256 });
  const validation = validateAvatarGeometryProfile(transferred, transferred.image);
  if (!validation.valid) return { status: "geometry_failed", profile: null, measurements: m, errors: validation.errors.map((issue) => issue.code) };
  return {
    status: "geometry_ready",
    profile: { ...transferred, status: "valid", validation },
    measurements: m,
    errors: [],
  };
}

import type {
  AvatarGeometryProfile,
  AvatarGeometryValidationIssue,
  AvatarGeometryValidationResult,
  ConfidencePoint,
  ConfidenceSegment,
  NormalizedPoint,
} from "../types/avatarGeometry";

export const AVATAR_GEOMETRY_MIN_CONFIDENCE = 0.75;
export const AVATAR_GEOMETRY_MIN_LANDMARK_CONFIDENCE = 0.6;

type ImageIdentity = Readonly<{ width: number; height: number; sha256: string }>;

function distance(a: NormalizedPoint, b: NormalizedPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function bounds(points: readonly NormalizedPoint[]) {
  return points.reduce((result, point) => ({
    minX: Math.min(result.minX, point.x),
    minY: Math.min(result.minY, point.y),
    maxX: Math.max(result.maxX, point.x),
    maxY: Math.max(result.maxY, point.y),
  }), { minX: 1, minY: 1, maxX: 0, maxY: 0 });
}

function boundsIoU(a: ReturnType<typeof bounds>, b: ReturnType<typeof bounds>) {
  const intersectionWidth = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
  const intersectionHeight = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
  const intersection = intersectionWidth * intersectionHeight;
  const areaA = Math.max(0, a.maxX - a.minX) * Math.max(0, a.maxY - a.minY);
  const areaB = Math.max(0, b.maxX - b.minX) * Math.max(0, b.maxY - b.minY);
  return intersection / Math.max(Number.EPSILON, areaA + areaB - intersection);
}

export function validateAvatarGeometryProfile(
  profile: AvatarGeometryProfile,
  expectedImage?: ImageIdentity
): AvatarGeometryValidationResult {
  const errors: AvatarGeometryValidationIssue[] = [];
  const warnings: AvatarGeometryValidationIssue[] = [];
  const issue = (
    severity: "error" | "warning",
    code: string,
    path: string,
    message: string
  ) => (severity === "error" ? errors : warnings).push({ severity, code, path, message });

  if (expectedImage && (
    profile.image.width !== expectedImage.width ||
    profile.image.height !== expectedImage.height ||
    profile.image.sha256 !== expectedImage.sha256
  )) {
    issue("error", "IMAGE_IDENTITY_MISMATCH", "image", "Profile dimensions or checksum do not match the avatar image");
  }
  if (profile.image.width <= 0 || profile.image.height <= 0) {
    issue("error", "INVALID_DIMENSIONS", "image", "Image dimensions must be positive");
  }
  if (!/^[a-f0-9]{64}$/i.test(profile.image.sha256)) {
    issue("error", "INVALID_CHECKSUM", "image.sha256", "Image checksum must be SHA-256 hex");
  }

  const points: Array<[string, ConfidencePoint]> = [
    ["neckCenter", profile.landmarks.neckCenter],
    ["shoulders.viewerLeft", profile.landmarks.shoulders.viewerLeft],
    ["shoulders.viewerRight", profile.landmarks.shoulders.viewerRight],
    ["armpits.viewerLeft", profile.landmarks.armpits.viewerLeft],
    ["armpits.viewerRight", profile.landmarks.armpits.viewerRight],
    ["elbows.viewerLeft", profile.landmarks.elbows.viewerLeft],
    ["elbows.viewerRight", profile.landmarks.elbows.viewerRight],
    ["wristCenters.viewerLeft", profile.landmarks.wristCenters.viewerLeft],
    ["wristCenters.viewerRight", profile.landmarks.wristCenters.viewerRight],
    ["crotch", profile.landmarks.crotch],
    ["knees.viewerLeft", profile.landmarks.knees.viewerLeft],
    ["knees.viewerRight", profile.landmarks.knees.viewerRight],
    ["footCenters.viewerLeft", profile.landmarks.footCenters.viewerLeft],
    ["footCenters.viewerRight", profile.landmarks.footCenters.viewerRight],
    ...profile.landmarks.bodyCenterline.map((entry, index) => [`bodyCenterline.${index}`, entry] as [string, ConfidencePoint]),
  ];
  const segments: Array<[string, ConfidenceSegment]> = [
    ["neckBoundary", profile.landmarks.neckBoundary],
    ["handStartBoundaries.viewerLeft", profile.landmarks.handStartBoundaries.viewerLeft],
    ["handStartBoundaries.viewerRight", profile.landmarks.handStartBoundaries.viewerRight],
    ["waist", profile.landmarks.waist],
    ["hips", profile.landmarks.hips],
    ["ankles.viewerLeft", profile.landmarks.ankles.viewerLeft],
    ["ankles.viewerRight", profile.landmarks.ankles.viewerRight],
    ["footBounds.viewerLeft", profile.landmarks.footBounds.viewerLeft],
    ["footBounds.viewerRight", profile.landmarks.footBounds.viewerRight],
  ];

  if (profile.landmarks.bodyCenterline.length < 2) {
    issue("error", "MISSING_CENTERLINE", "landmarks.bodyCenterline", "At least two centerline points are required");
  }
  const checkPoint = (path: string, entry: ConfidencePoint) => {
    if (!entry || !Number.isFinite(entry.point?.x) || !Number.isFinite(entry.point?.y)) {
      issue("error", "MISSING_LANDMARK", `landmarks.${path}`, "Required landmark is missing");
      return;
    }
    if (entry.point.x < 0 || entry.point.x > 1 || entry.point.y < 0 || entry.point.y > 1) {
      issue("error", "OUT_OF_BOUNDS", `landmarks.${path}`, "Normalized coordinate is outside the image");
    }
    if (entry.confidence < AVATAR_GEOMETRY_MIN_LANDMARK_CONFIDENCE) {
      issue("warning", "LOW_LANDMARK_CONFIDENCE", `landmarks.${path}`, "Landmark confidence is below threshold");
    }
  };
  points.forEach(([path, entry]) => checkPoint(path, entry));
  segments.forEach(([path, segment]) => {
    checkPoint(`${path}.inner`, { point: segment.inner, confidence: segment.confidence });
    checkPoint(`${path}.outer`, { point: segment.outer, confidence: segment.confidence });
    const width = distance(segment.inner, segment.outer);
    if (width < 0.003) issue("error", "ZERO_WIDTH_SEGMENT", `landmarks.${path}`, "Boundary segment is zero or implausibly narrow");
    if (width > 0.45) issue("error", "IMPLAUSIBLE_SEGMENT_WIDTH", `landmarks.${path}`, "Boundary segment is implausibly wide");
  });

  const leftRightPairs: Array<[string, NormalizedPoint, NormalizedPoint]> = [
    ["shoulders", profile.landmarks.shoulders.viewerLeft.point, profile.landmarks.shoulders.viewerRight.point],
    ["armpits", profile.landmarks.armpits.viewerLeft.point, profile.landmarks.armpits.viewerRight.point],
    ["waist", profile.landmarks.waist.inner, profile.landmarks.waist.outer],
    ["hips", profile.landmarks.hips.inner, profile.landmarks.hips.outer],
  ];
  leftRightPairs.forEach(([path, left, right]) => {
    if (left.x >= right.x) issue("error", "INVALID_LEFT_RIGHT_ORDER", `landmarks.${path}`, "Viewer-left point must be left of viewer-right point");
  });

  for (const side of ["viewerLeft", "viewerRight"] as const) {
    const shoulder = profile.landmarks.shoulders[side].point;
    const elbow = profile.landmarks.elbows[side].point;
    const wrist = profile.landmarks.wristCenters[side].point;
    if (!(shoulder.y < elbow.y && elbow.y < wrist.y)) {
      issue("error", "IMPLAUSIBLE_LIMB_CHAIN", `landmarks.${side}`, "Shoulder, elbow and wrist must descend in order");
    }
    const upper = distance(shoulder, elbow);
    const lower = distance(elbow, wrist);
    if (upper < 0.04 || lower < 0.04 || upper / lower > 2.5 || lower / upper > 2.5) {
      issue("error", "IMPLAUSIBLE_LIMB_LENGTH", `landmarks.${side}`, "Arm segment lengths are implausible");
    }
  }

  const neckWidth = distance(profile.landmarks.neckBoundary.inner, profile.landmarks.neckBoundary.outer);
  const waistWidth = distance(profile.landmarks.waist.inner, profile.landmarks.waist.outer);
  const hipWidth = distance(profile.landmarks.hips.inner, profile.landmarks.hips.outer);
  if (neckWidth < 0.03 || neckWidth > 0.25) issue("error", "IMPLAUSIBLE_NECK_WIDTH", "landmarks.neckBoundary", "Neck width is implausible");
  if (waistWidth < 0.08 || waistWidth > 0.55) issue("error", "IMPLAUSIBLE_WAIST_WIDTH", "landmarks.waist", "Waist width is implausible");
  if (hipWidth < 0.1 || hipWidth > 0.65) issue("error", "IMPLAUSIBLE_HIP_WIDTH", "landmarks.hips", "Hip width is implausible");

  const floor = profile.landmarks.floorBaseline.y;
  if (floor < 0.75 || floor > 1) issue("error", "INVALID_FLOOR_BASELINE", "landmarks.floorBaseline", "Floor baseline is outside the lower image region");
  for (const side of ["viewerLeft", "viewerRight"] as const) {
    if (profile.landmarks.footCenters[side].point.y > floor + 0.01) {
      issue("error", "FOOT_BELOW_FLOOR", `landmarks.footCenters.${side}`, "Foot center lies below the floor baseline");
    }
  }
  if (profile.overallConfidence < AVATAR_GEOMETRY_MIN_CONFIDENCE) {
    issue("error", "LOW_OVERALL_CONFIDENCE", "overallConfidence", "Overall confidence is below the production threshold");
  }
  if (profile.poseOrientation !== "front") {
    issue("warning", "NON_FRONT_POSE", "poseOrientation", "Pose is not front-facing");
  }
  if (profile.silhouette.points.length < 8) {
    issue("error", "INSUFFICIENT_SILHOUETTE", "silhouette.points", "Silhouette contour is too sparse");
  } else {
    profile.silhouette.points.forEach((point, index) => {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) {
        issue("error", "INVALID_SILHOUETTE_POINT", `silhouette.points.${index}`, "Silhouette point is invalid or outside the image");
      }
    });
    const poseBounds = bounds(points
      .filter(([, entry]) => entry?.point)
      .map(([, entry]) => entry.point));
    const silhouetteBounds = bounds(profile.silhouette.points);
    if (boundsIoU(poseBounds, silhouetteBounds) < 0.4) {
      issue("error", "POSE_SILHOUETTE_MISMATCH", "silhouette", "Pose and silhouette extents disagree excessively");
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

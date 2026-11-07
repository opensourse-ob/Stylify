import type {
  GarmentGeometryProfile,
  GarmentGeometryValidationIssue,
  GarmentGeometryValidationResult,
  NormalizedSegment,
} from "../types/garmentGeometry";
import type { NormalizedPoint } from "../types/avatarGeometry";

function segmentLength(segment: NormalizedSegment) {
  return Math.hypot(segment.outer.x - segment.inner.x, segment.outer.y - segment.inner.y);
}

export function validateGarmentGeometryProfile(
  profile: GarmentGeometryProfile
): GarmentGeometryValidationResult {
  const errors: GarmentGeometryValidationIssue[] = [];
  const warnings: GarmentGeometryValidationIssue[] = [];
  const add = (severity: "error" | "warning", code: string, path: string, message: string) =>
    (severity === "error" ? errors : warnings).push({ severity, code, path, message });
  const checkPoint = (point: NormalizedPoint, path: string) => {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y) || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) {
      add("error", "INVALID_NORMALIZED_POINT", path, "Normalized garment coordinate must be finite and inside the source canvas");
    }
  };
  const checkSegment = (segment: NormalizedSegment, path: string) => {
    checkPoint(segment.inner, `${path}.inner`);
    checkPoint(segment.outer, `${path}.outer`);
  };
  if (!profile.itemId.trim()) add("error", "MISSING_ITEM_ID", "itemId", "Item ID is required");
  if (!profile.sourceAvatarGeometryProfileId.trim()) add("error", "MISSING_SOURCE_AVATAR_PROFILE", "sourceAvatarGeometryProfileId", "Source avatar geometry identity is required");
  if (!profile.sourceCoordinateSpaceVersion.trim()) add("error", "MISSING_SOURCE_COORDINATE_VERSION", "sourceCoordinateSpaceVersion", "Source coordinate-space version is required");
  if (!profile.sourcePlacementSignature.trim()) add("error", "MISSING_SOURCE_PLACEMENT_SIGNATURE", "sourcePlacementSignature", "Source placement signature is required");
  if (profile.sourcePlacementSignature !== JSON.stringify(profile.sourcePlacement)) {
    add("error", "SOURCE_PLACEMENT_SIGNATURE_MISMATCH", "sourcePlacementSignature", "Source placement signature must match the exact approved source placement");
  }
  if (profile.sourceAvatarChecksum && !/^[a-f0-9]{64}$/i.test(profile.sourceAvatarChecksum)) {
    add("error", "INVALID_SOURCE_AVATAR_CHECKSUM", "sourceAvatarChecksum", "Source avatar checksum must be SHA-256 hex");
  }
  if (!profile.sourceImagePath.startsWith("/images/") &&
      !profile.sourceImagePath.startsWith("client/") &&
      !/^\/api\/wear-assets\/[0-9a-f]{64}$/.test(profile.sourceImagePath)) {
    add("error", "INVALID_SOURCE_PATH", "sourceImagePath", "Source image path must be an approved repository image path");
  }
  if (!/^[a-f0-9]{64}$/i.test(profile.sourceImageSha256)) {
    add("error", "INVALID_CHECKSUM", "sourceImageSha256", "Source checksum must be SHA-256 hex");
  }
  if (profile.sourceDimensions.width <= 0 || profile.sourceDimensions.height <= 0) {
    add("error", "INVALID_DIMENSIONS", "sourceDimensions", "Source dimensions must be positive");
  }
  if (profile.sourceDimensions.width !== 1024 || profile.sourceDimensions.height !== 1536) {
    add("error", "NON_STANDARD_CANVAS", "sourceDimensions", "Wear overlays must use the 1024x1536 garment canvas");
  }
  const b = profile.alpha.alphaBounds;
  if (b.left < 0 || b.top < 0 || b.right >= profile.sourceDimensions.width || b.bottom >= profile.sourceDimensions.height) {
    add("error", "ALPHA_BOUNDS_OUTSIDE_IMAGE", "alpha.alphaBounds", "Alpha bounds exceed source dimensions");
  }
  if (profile.alpha.externalContour.length < 8) {
    add("error", "INSUFFICIENT_EXTERNAL_CONTOUR", "alpha.externalContour", "External contour is too sparse");
  }
  profile.alpha.externalContour.forEach((point, index) => checkPoint(point, `alpha.externalContour.${index}`));
  profile.alpha.internalOpenings.forEach((contour, contourIndex) => contour.forEach((point, pointIndex) => (
    checkPoint(point, `alpha.internalOpenings.${contourIndex}.${pointIndex}`)
  )));
  if (profile.alpha.connectedComponents.length > 1) {
    add("warning", "DISCONNECTED_GARMENT_COMPONENTS", "alpha.connectedComponents", "Disconnected alpha components require owner review");
  }
  if (profile.category === "top" && profile.anchors.necklineInnerContour.length < 4) {
    add("warning", "NECKLINE_REQUIRES_REVIEW", "anchors.necklineInnerContour", "Alpha did not prove a complete neckline contour");
  }
  for (const side of ["viewerLeft", "viewerRight"] as const) {
    const cuff = profile.anchors.cuffOpenings[side];
    checkPoint(profile.anchors.shoulders[side], `anchors.shoulders.${side}`);
    checkPoint(profile.anchors.armholes[side], `anchors.armholes.${side}`);
    checkPoint(profile.anchors.elbows[side], `anchors.elbows.${side}`);
    checkSegment(profile.anchors.cuffTopSeams[side], `anchors.cuffTopSeams.${side}`);
    checkSegment(cuff, `anchors.cuffOpenings.${side}`);
    if (segmentLength(cuff) < 0.005) add("error", "INVALID_CUFF_OPENING", `anchors.cuffOpenings.${side}`, "Cuff opening is too narrow");
    const shoulder = profile.anchors.shoulders[side];
    const elbow = profile.anchors.elbows[side];
    const armhole = profile.anchors.armholes[side];
    if (!(shoulder.y <= armhole.y && armhole.y < elbow.y && elbow.y < cuff.inner.y + 0.05)) {
      add("error", "INVALID_SLEEVE_ORDER", `anchors.${side}`, "Shoulder, armhole, elbow and cuff must descend in order");
    }
  }
  const left = profile.anchors.torsoSides.viewerLeftUpper.x;
  const right = profile.anchors.torsoSides.viewerRightUpper.x;
  if (left >= right) add("error", "INVALID_TORSO_ORDER", "anchors.torsoSides", "Viewer-left torso edge must precede viewer-right edge");
  checkPoint(profile.anchors.necklineCenter, "anchors.necklineCenter");
  profile.anchors.necklineInnerContour.forEach((point, index) => checkPoint(point, `anchors.necklineInnerContour.${index}`));
  Object.entries(profile.anchors.torsoSides).forEach(([name, point]) => checkPoint(point, `anchors.torsoSides.${name}`));
  Object.entries(profile.anchors.hem).forEach(([name, point]) => checkPoint(point, `anchors.hem.${name}`));
  if (profile.deformationLimits.minLocalScale <= 0 ||
      profile.deformationLimits.minLocalScale >= profile.deformationLimits.maxLocalScale) {
    add("error", "INVALID_SCALE_LIMITS", "deformationLimits", "Local scale limits are invalid");
  }
  if (profile.deformationLimits.maxShear < 0 || profile.deformationLimits.maxShear > 0.5) {
    add("error", "INVALID_SHEAR_LIMIT", "deformationLimits.maxShear", "Maximum shear must be between zero and 0.5");
  }
  if (profile.status === "approved" && (!profile.approvedBy || !profile.approvedAt)) {
    add("error", "MISSING_APPROVAL_METADATA", "status", "Approved profiles require approver and approval time");
  }
  if (profile.status === "approved" && profile.anchorProvenance.status !== "owner_reviewed") {
    add("error", "UNREVIEWED_SEMANTIC_ANCHORS", "anchorProvenance", "Guessed semantic anchors cannot be approved automatically");
  }
  if (profile.status === "approved" && profile.validation.errors.length > 0) {
    add("error", "APPROVED_INVALID_PROFILE", "validation", "An approved profile cannot retain validation errors");
  }
  return { valid: errors.length === 0, errors, warnings };
}

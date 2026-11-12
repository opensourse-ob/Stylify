import type {
  GarmentAnchorCorrection,
  GarmentGeometryProfile,
  GarmentSemanticAnchors,
} from "../types/garmentGeometry";
import { validateGarmentGeometryProfile } from "./garmentGeometryValidator";

function applyAnchorCorrection(anchors: GarmentSemanticAnchors, correction: GarmentAnchorCorrection) {
  const next = structuredClone(anchors) as unknown as Record<string, unknown>;
  const parts = correction.path.split(".");
  let target = next;
  for (const part of parts.slice(0, -1)) {
    if (["__proto__", "prototype", "constructor"].includes(part)) throw new Error(`UNKNOWN_ANCHOR_PATH:${correction.path}`);
    if (!target[part] || typeof target[part] !== "object") throw new Error(`UNKNOWN_ANCHOR_PATH:${correction.path}`);
    target = target[part] as Record<string, unknown>;
  }
  const value = correction.point ?? correction.segment ?? correction.contour;
  if (!value) throw new Error(`EMPTY_ANCHOR_CORRECTION:${correction.path}`);
  const leaf = parts[parts.length - 1];
  if (["__proto__", "prototype", "constructor"].includes(leaf) || !(leaf in target)) {
    throw new Error(`UNKNOWN_ANCHOR_PATH:${correction.path}`);
  }
  const existing = target[leaf];
  const kinds = [correction.point, correction.segment, correction.contour].filter((entry) => entry !== undefined);
  if (kinds.length !== 1 ||
      (Array.isArray(existing) && correction.contour === undefined) ||
      (!Array.isArray(existing) && "inner" in (existing as object) && correction.segment === undefined) ||
      (!Array.isArray(existing) && !("inner" in (existing as object)) && correction.point === undefined)) {
    throw new Error(`INVALID_ANCHOR_CORRECTION:${correction.path}`);
  }
  target[leaf] = value;
  return next as unknown as GarmentSemanticAnchors;
}

export function serializeGarmentAnchorCorrections(corrections: readonly GarmentAnchorCorrection[]) {
  return JSON.stringify(corrections);
}

export function applyGarmentGeometryCorrections(
  profile: GarmentGeometryProfile,
  corrections: readonly GarmentAnchorCorrection[]
): GarmentGeometryProfile {
  if (profile.status === "approved") throw new Error("APPROVED_PROFILE_IMMUTABLE");
  const paths = corrections.map(({ path }) => path);
  if (paths.some((path) => typeof path !== "string" || !path) || new Set(paths).size !== paths.length) {
    throw new Error("DUPLICATE_OR_INVALID_ANCHOR_CORRECTION");
  }
  const anchors = corrections.reduce(applyAnchorCorrection, profile.anchors);
  const corrected = { ...profile, anchors, status: "needs_review" as const };
  return { ...corrected, validation: validateGarmentGeometryProfile(corrected) };
}

export function approveGarmentGeometryProfile(
  profile: GarmentGeometryProfile,
  approvedBy: string,
  approvedAt: string
): GarmentGeometryProfile {
  if (profile.status === "approved") throw new Error("APPROVED_PROFILE_IMMUTABLE");
  const validation = validateGarmentGeometryProfile({ ...profile, status: "needs_review" });
  if (!validation.valid) throw new Error("GARMENT_GEOMETRY_INVALID");
  return {
    ...profile,
    anchorProvenance: { status: "owner_reviewed", reviewedBy: approvedBy, reviewedAt: approvedAt },
    status: "approved",
    approvedBy,
    approvedAt,
    validation,
  };
}

export function createSupersedingGarmentGeometryProfile(
  approved: GarmentGeometryProfile,
  approvedProfileId: string,
  createdBy: string
): GarmentGeometryProfile {
  if (approved.status !== "approved") throw new Error("ONLY_APPROVED_PROFILE_CAN_BE_SUPERSEDED");
  return {
    ...approved,
    status: "needs_review",
    profileVersion: approved.profileVersion + 1,
    createdBy,
    approvedBy: null,
    approvedAt: null,
    supersedesProfileId: approvedProfileId,
  };
}

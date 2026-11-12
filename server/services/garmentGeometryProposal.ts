import { analyzeGarmentAlpha } from "./garmentAlphaAnalyzer";
import { normalizedPoint } from "./avatarGeometryCoordinates";
import { DEFAULT_TOP_DEFORMATION_LIMITS, DEFAULT_TOP_RIGIDITY, easeForFitIntent } from "./garmentGeometryDefaults";
import { validateGarmentGeometryProfile } from "./garmentGeometryValidator";
import type {
  GarmentAlphaAnalysis,
  GarmentGeometryProfile,
  GarmentGeometryProposalInput,
  NormalizedContour,
  NormalizedSegment,
} from "../types/garmentGeometry";
import type { WearPngMetadata } from "./wearPngStorage";

export const GARMENT_ANALYZER_VERSION = "garment-alpha-v1";
export const GARMENT_COORDINATE_VERSION = "garment-normalized-v1" as const;
export const GARMENT_PROPOSAL_VERSION = 1;

function contourBounds(contour: NormalizedContour) {
  return contour.reduce((result, point) => ({
    left: Math.min(result.left, point.x), top: Math.min(result.top, point.y),
    right: Math.max(result.right, point.x), bottom: Math.max(result.bottom, point.y),
  }), { left: 1, top: 1, right: 0, bottom: 0 });
}

function segment(x1: number, y1: number, x2: number, y2: number): NormalizedSegment {
  return { inner: normalizedPoint(x1, y1), outer: normalizedPoint(x2, y2) };
}

export function proposeTopAnchors(alpha: GarmentAlphaAnalysis) {
  const b = alpha.alphaBounds;
  const width = alpha.width;
  const height = alpha.height;
  const left = b.left / width;
  const right = b.right / width;
  const top = b.top / height;
  const bottom = b.bottom / height;
  const garmentWidth = right - left;
  const garmentHeight = bottom - top;
  const center = alpha.centerlineX;
  const neckline = alpha.internalOpenings
    .map((contour) => ({ contour, bounds: contourBounds(contour) }))
    .filter(({ bounds }) => bounds.top < top + garmentHeight * 0.32 && bounds.left < center && bounds.right > center)
    .sort((a, b2) => b2.contour.length - a.contour.length)[0]?.contour ?? [];
  const necklineBounds = neckline.length ? contourBounds(neckline) : {
    left: center - garmentWidth * 0.08, right: center + garmentWidth * 0.08,
    top, bottom: top + garmentHeight * 0.06,
  };
  const shoulderY = top + garmentHeight * 0.075;
  const armholeY = top + garmentHeight * 0.28;
  const elbowY = top + garmentHeight * 0.54;
  const cuffY = top + garmentHeight * 0.84;
  const hemY = bottom;
  return {
    necklineInnerContour: neckline,
    necklineCenter: normalizedPoint((necklineBounds.left + necklineBounds.right) / 2, (necklineBounds.top + necklineBounds.bottom) / 2),
    shoulders: {
      viewerLeft: normalizedPoint(left + garmentWidth * 0.28, shoulderY),
      viewerRight: normalizedPoint(right - garmentWidth * 0.28, shoulderY),
    },
    armholes: {
      viewerLeft: normalizedPoint(left + garmentWidth * 0.29, armholeY),
      viewerRight: normalizedPoint(right - garmentWidth * 0.29, armholeY),
    },
    elbows: {
      viewerLeft: normalizedPoint(left + garmentWidth * 0.12, elbowY),
      viewerRight: normalizedPoint(right - garmentWidth * 0.12, elbowY),
    },
    cuffTopSeams: {
      viewerLeft: segment(left, cuffY - 0.012, left + garmentWidth * 0.12, cuffY - 0.012),
      viewerRight: segment(right - garmentWidth * 0.12, cuffY - 0.012, right, cuffY - 0.012),
    },
    cuffOpenings: {
      viewerLeft: segment(left + garmentWidth * 0.11, cuffY, left, cuffY),
      viewerRight: segment(right - garmentWidth * 0.11, cuffY, right, cuffY),
    },
    torsoSides: {
      viewerLeftUpper: normalizedPoint(left + garmentWidth * 0.3, armholeY),
      viewerLeftLower: normalizedPoint(left + garmentWidth * 0.31, hemY),
      viewerRightUpper: normalizedPoint(right - garmentWidth * 0.3, armholeY),
      viewerRightLower: normalizedPoint(right - garmentWidth * 0.31, hemY),
    },
    hem: {
      viewerLeft: normalizedPoint(left + garmentWidth * 0.31, hemY),
      center: normalizedPoint(center, hemY),
      viewerRight: normalizedPoint(right - garmentWidth * 0.31, hemY),
    },
  };
}

export async function buildTopGarmentProposal(
  wearPng: Buffer,
  metadata: WearPngMetadata,
  fitIntent: GarmentGeometryProfile["fitIntent"],
  createdBy: string,
): Promise<GarmentGeometryProfile> {
  const alpha = await analyzeGarmentAlpha(wearPng);
  const anchors = proposeTopAnchors(alpha);
  const placement: GarmentGeometryProfile["sourcePlacement"] = {
    rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
    translateXPct: 0, translateYPct: 0, scaleX: 1, scaleY: 1,
    transformOrigin: "center top", zIndex: 0,
  };
  const draft: GarmentGeometryProfile = {
    itemId: `proposal_${metadata.checksum}`,
    sourceImagePath: `/api/wear-assets/${metadata.checksum}`,
    sourceImageSha256: metadata.checksum,
    sourceDimensions: { width: metadata.width, height: metadata.height },
    sourceAvatarGeometryProfileId: "canonical-avatar-34-rectangle-v1",
    sourceBodyPreset: "rectangle",
    sourceCoordinateSpaceVersion: "avatar-normalized-v1",
    sourcePlacement: placement,
    sourcePlacementSignature: JSON.stringify(placement),
    sourceAvatarChecksum: "461f7a0d982401f1e7290d0b13680aaaa01b4f84e908bc8267a1d121c3b8ac65",
    category: "top", fitIntent, textureSensitivity: "standard",
    coordinateSystemVersion: GARMENT_COORDINATE_VERSION,
    alpha, anchors, anchorProvenance: { status: "automatic_proposal" },
    regions: {
      collar: anchors.necklineInnerContour,
      viewerLeftSleeve: undefined, viewerRightSleeve: undefined, torso: undefined,
      hem: [anchors.hem.viewerLeft, anchors.hem.center, anchors.hem.viewerRight],
      openFront: undefined,
    },
    ease: easeForFitIntent(fitIntent), rigidity: DEFAULT_TOP_RIGIDITY,
    deformationLimits: DEFAULT_TOP_DEFORMATION_LIMITS,
    validation: { valid: false, errors: [], warnings: [] }, status: "needs_review",
    profileVersion: GARMENT_PROPOSAL_VERSION, provenanceKind: "human", createdBy,
    approvedBy: null, approvedAt: null, supersedesProfileId: null,
  };
  return { ...draft, validation: validateGarmentGeometryProfile(draft) };
}

export async function proposeGarmentGeometry(
  input: GarmentGeometryProposalInput
): Promise<GarmentGeometryProfile> {
  if (input.category !== "top") throw new Error("GARMENT_CATEGORY_NOT_IMPLEMENTED");
  const alpha = await analyzeGarmentAlpha(input.sourceFilePath ?? input.sourceImagePath);
  const anchors = proposeTopAnchors(alpha);
  const draft: GarmentGeometryProfile = {
    itemId: input.itemId,
    sourceImagePath: input.sourceImagePath,
    sourceImageSha256: input.sourceImageSha256,
    sourceAvatarGeometryProfileId: input.sourceAvatarGeometryProfileId,
    sourceBodyPreset: input.sourceBodyPreset,
    sourceCoordinateSpaceVersion: input.sourceCoordinateSpaceVersion,
    sourcePlacement: input.sourcePlacement,
    sourcePlacementSignature: input.sourcePlacementSignature,
    sourceAvatarChecksum: input.sourceAvatarChecksum ?? null,
    category: input.category,
    fitIntent: input.fitIntent,
    textureSensitivity: input.textureSensitivity ?? "standard",
    createdBy: input.createdBy,
    sourceDimensions: { width: alpha.width, height: alpha.height },
    coordinateSystemVersion: "garment-normalized-v1",
    alpha,
    anchors,
    anchorProvenance: { status: "automatic_proposal" },
    regions: {
      collar: anchors.necklineInnerContour,
      viewerLeftSleeve: undefined,
      viewerRightSleeve: undefined,
      torso: undefined,
      hem: [anchors.hem.viewerLeft, anchors.hem.center, anchors.hem.viewerRight],
      openFront: undefined,
    },
    ease: easeForFitIntent(input.fitIntent),
    rigidity: DEFAULT_TOP_RIGIDITY,
    deformationLimits: DEFAULT_TOP_DEFORMATION_LIMITS,
    validation: { valid: false, errors: [], warnings: [] },
    status: "needs_review",
    profileVersion: 1,
  };
  return { ...draft, validation: validateGarmentGeometryProfile(draft) };
}

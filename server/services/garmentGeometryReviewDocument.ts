import type {
  GarmentAnchorCorrection,
  GarmentGeometryProfile,
  GarmentGeometryValidationIssue,
} from "../types/garmentGeometry";

export type GarmentGeometryReviewDocument = Readonly<{
  itemId: string;
  sourceImagePath: string;
  sourceImageSha256: string;
  sourceDimensions: Readonly<{ width: number; height: number }>;
  status: GarmentGeometryProfile["status"];
  profileVersion: number;
  anchorProvenance: GarmentGeometryProfile["anchorProvenance"];
  overlays: Readonly<{
    alphaBounds: GarmentGeometryProfile["alpha"]["alphaBounds"];
    externalContour: GarmentGeometryProfile["alpha"]["externalContour"];
    internalOpenings: GarmentGeometryProfile["alpha"]["internalOpenings"];
    connectedComponents: GarmentGeometryProfile["alpha"]["connectedComponents"];
    anchors: GarmentGeometryProfile["anchors"];
    regions: GarmentGeometryProfile["regions"];
  }>;
  warnings: readonly GarmentGeometryValidationIssue[];
  allowedActions: readonly ("approve" | "correct_anchor" | "correct_segment" | "mark_region" | "reclassify" | "reject")[];
  correctionFormat: Readonly<{
    coordinateSpace: "garment-normalized-v1";
    example: GarmentAnchorCorrection;
  }>;
}>;

export function createGarmentGeometryReviewDocument(profile: GarmentGeometryProfile): GarmentGeometryReviewDocument {
  if (profile.status === "approved" || profile.status === "superseded") {
    throw new Error("GARMENT_PROFILE_NOT_EDITABLE");
  }
  return {
    itemId: profile.itemId,
    sourceImagePath: profile.sourceImagePath,
    sourceImageSha256: profile.sourceImageSha256,
    sourceDimensions: profile.sourceDimensions,
    status: profile.status,
    profileVersion: profile.profileVersion,
    anchorProvenance: profile.anchorProvenance,
    overlays: {
      alphaBounds: profile.alpha.alphaBounds,
      externalContour: profile.alpha.externalContour,
      internalOpenings: profile.alpha.internalOpenings,
      connectedComponents: profile.alpha.connectedComponents,
      anchors: profile.anchors,
      regions: profile.regions,
    },
    warnings: [...profile.validation.errors, ...profile.validation.warnings],
    allowedActions: ["approve", "correct_anchor", "correct_segment", "mark_region", "reclassify", "reject"],
    correctionFormat: {
      coordinateSpace: "garment-normalized-v1",
      example: { path: "cuffOpenings.viewerLeft", segment: profile.anchors.cuffOpenings.viewerLeft },
    },
  };
}

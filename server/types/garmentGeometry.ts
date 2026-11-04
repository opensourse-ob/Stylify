import type { AvatarBodyPreset, NormalizedPoint } from "./avatarGeometry";

export type GarmentCategory = "top" | "bottom" | "outerwear" | "shoes";
export type GarmentFitIntent = "fitted" | "regular" | "relaxed" | "oversized";
export type GarmentTextureSensitivity = "standard" | "stripe_sensitive";
export type GarmentAnchorProvenance = Readonly<{
  status: "automatic_proposal" | "owner_reviewed";
  reviewedBy?: string;
  reviewedAt?: string;
}>;

export type GarmentSourcePlacement = Readonly<{
  rect: Readonly<{ topPct: number; leftPct: number; widthPct: number; heightPct: number }>;
  translateXPct: number;
  translateYPct: number;
  scaleX: number;
  scaleY: number;
  transformOrigin: string;
  zIndex: number;
}>;
export type GarmentGeometryStatus =
  | "pending_analysis"
  | "needs_review"
  | "approved"
  | "rejected"
  | "superseded";

export type NormalizedSegment = Readonly<{ inner: NormalizedPoint; outer: NormalizedPoint }>;
export type NormalizedContour = readonly NormalizedPoint[];
export type GarmentRegionName =
  | "collar"
  | "viewerLeftSleeve"
  | "viewerRightSleeve"
  | "torso"
  | "hem"
  | "openFront";

export type GarmentSemanticAnchors = Readonly<{
  necklineInnerContour: NormalizedContour;
  necklineCenter: NormalizedPoint;
  shoulders: Readonly<{ viewerLeft: NormalizedPoint; viewerRight: NormalizedPoint }>;
  armholes: Readonly<{ viewerLeft: NormalizedPoint; viewerRight: NormalizedPoint }>;
  elbows: Readonly<{ viewerLeft: NormalizedPoint; viewerRight: NormalizedPoint }>;
  cuffTopSeams: Readonly<{ viewerLeft: NormalizedSegment; viewerRight: NormalizedSegment }>;
  cuffOpenings: Readonly<{ viewerLeft: NormalizedSegment; viewerRight: NormalizedSegment }>;
  torsoSides: Readonly<{
    viewerLeftUpper: NormalizedPoint;
    viewerLeftLower: NormalizedPoint;
    viewerRightUpper: NormalizedPoint;
    viewerRightLower: NormalizedPoint;
  }>;
  hem: Readonly<{ viewerLeft: NormalizedPoint; center: NormalizedPoint; viewerRight: NormalizedPoint }>;
  openFront?: Readonly<{ viewerLeft: NormalizedContour; viewerRight: NormalizedContour }>;
}>;

export type GarmentEaseAllowances = Readonly<{
  shoulder: number;
  chest: number;
  waist: number;
  hip: number;
  sleeve: number;
  length: number;
}>;

export type GarmentRigidityWeights = Readonly<{
  collar: number;
  cuffs: number;
  seams: number;
  sleeves: number;
  torso: number;
  transitions: number;
}>;

export type GarmentGeometryValidationIssue = Readonly<{
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning";
}>;

export type GarmentGeometryValidationResult = Readonly<{
  valid: boolean;
  errors: readonly GarmentGeometryValidationIssue[];
  warnings: readonly GarmentGeometryValidationIssue[];
}>;

export type GarmentAlphaAnalysis = Readonly<{
  width: number;
  height: number;
  alphaThreshold: number;
  alphaBounds: Readonly<{ left: number; top: number; right: number; bottom: number }>;
  externalContour: NormalizedContour;
  internalOpenings: readonly NormalizedContour[];
  connectedComponents: readonly Readonly<{
    pixelCount: number;
    bounds: Readonly<{ left: number; top: number; right: number; bottom: number }>;
  }>[];
  extrema: Readonly<{
    top: NormalizedPoint;
    bottom: NormalizedPoint;
    viewerLeft: NormalizedPoint;
    viewerRight: NormalizedPoint;
  }>;
  centerlineX: number;
  symmetryScore: number;
}>;

export type GarmentGeometryProfile = Readonly<{
  itemId: string;
  sourceImagePath: string;
  sourceImageSha256: string;
  sourceDimensions: Readonly<{ width: number; height: number }>;
  sourceAvatarGeometryProfileId: string;
  sourceBodyPreset: AvatarBodyPreset;
  sourceCoordinateSpaceVersion: string;
  sourcePlacement: GarmentSourcePlacement;
  sourcePlacementSignature: string;
  sourceAvatarChecksum?: string | null;
  category: GarmentCategory;
  fitIntent: GarmentFitIntent;
  textureSensitivity: GarmentTextureSensitivity;
  coordinateSystemVersion: "garment-normalized-v1";
  alpha: GarmentAlphaAnalysis;
  anchors: GarmentSemanticAnchors;
  anchorProvenance: GarmentAnchorProvenance;
  regions: Readonly<Record<GarmentRegionName, NormalizedContour | undefined>>;
  ease: GarmentEaseAllowances;
  rigidity: GarmentRigidityWeights;
  deformationLimits: Readonly<{
    minLocalScale: number;
    maxLocalScale: number;
    maxShear: number;
    minTriangleAreaRatio: number;
    maxTriangleAreaRatio: number;
  }>;
  validation: GarmentGeometryValidationResult;
  status: GarmentGeometryStatus;
  profileVersion: number;
  provenanceKind?: "human" | "system";
  createdBy: string | null;
  createdAt?: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  supersedesProfileId?: string | null;
}>;

export type GarmentGeometryProposalInput = Readonly<{
  itemId: string;
  sourceImagePath: string;
  sourceFilePath?: string;
  sourceImageSha256: string;
  sourceAvatarGeometryProfileId: string;
  sourceBodyPreset: AvatarBodyPreset;
  sourceCoordinateSpaceVersion: string;
  sourcePlacement: GarmentSourcePlacement;
  sourcePlacementSignature: string;
  sourceAvatarChecksum?: string | null;
  category: GarmentCategory;
  fitIntent: GarmentFitIntent;
  textureSensitivity?: GarmentTextureSensitivity;
  createdBy: string;
}>;

export type GarmentAnchorCorrection = Readonly<{
  path: string;
  point?: NormalizedPoint;
  segment?: NormalizedSegment;
  contour?: NormalizedContour;
}>;

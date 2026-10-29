export type AvatarBodyPreset = "rectangle" | "pear" | "hourglass" | "apple";
export type AvatarGeometryProfileStatus = "pending" | "valid" | "invalid" | "review_required";
export type PoseOrientation = "front" | "left_oblique" | "right_oblique" | "side" | "unknown";

export type CoordinateSpace =
  | "normalized-avatar"
  | "native-avatar-pixels"
  | "garment-source-pixels"
  | "warp-destination-pixels"
  | "composite-1024x1536-pixels"
  | "css-display-pixels";

declare const coordinateSpaceBrand: unique symbol;
export type CoordinatePoint<S extends CoordinateSpace> = Readonly<{
  x: number;
  y: number;
  [coordinateSpaceBrand]: S;
}>;

export type NormalizedPoint = CoordinatePoint<"normalized-avatar">;
export type NativeAvatarPoint = CoordinatePoint<"native-avatar-pixels">;
export type GarmentSourcePoint = CoordinatePoint<"garment-source-pixels">;
export type WarpDestinationPoint = CoordinatePoint<"warp-destination-pixels">;
export type CompositePoint = CoordinatePoint<"composite-1024x1536-pixels">;
export type CssDisplayPoint = CoordinatePoint<"css-display-pixels">;

export type ConfidencePoint = Readonly<{
  point: NormalizedPoint;
  confidence: number;
}>;

export type ConfidenceSegment = Readonly<{
  inner: NormalizedPoint;
  outer: NormalizedPoint;
  confidence: number;
}>;

export type BilateralPoint = Readonly<{
  viewerLeft: ConfidencePoint;
  viewerRight: ConfidencePoint;
}>;

export type BilateralSegment = Readonly<{
  viewerLeft: ConfidenceSegment;
  viewerRight: ConfidenceSegment;
}>;

export type AvatarGeometryLandmarks = Readonly<{
  bodyCenterline: readonly ConfidencePoint[];
  neckCenter: ConfidencePoint;
  neckBoundary: ConfidenceSegment;
  shoulders: BilateralPoint;
  armpits: BilateralPoint;
  elbows: BilateralPoint;
  wristCenters: BilateralPoint;
  handStartBoundaries: BilateralSegment;
  waist: ConfidenceSegment;
  hips: ConfidenceSegment;
  crotch: ConfidencePoint;
  knees: BilateralPoint;
  ankles: BilateralSegment;
  footCenters: BilateralPoint;
  footBounds: BilateralSegment;
  floorBaseline: Readonly<{ y: number; confidence: number }>;
}>;

export type AvatarSilhouette = Readonly<{
  kind: "normalized-contour";
  points: readonly NormalizedPoint[];
  confidence: number;
  maskReference?: string | null;
}>;

export type AvatarGeometryValidationIssue = Readonly<{
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning";
}>;

export type AvatarGeometryValidationResult = Readonly<{
  valid: boolean;
  errors: readonly AvatarGeometryValidationIssue[];
  warnings: readonly AvatarGeometryValidationIssue[];
}>;

export type AvatarGeometryProfile = Readonly<{
  avatarGenerationId: number;
  image: Readonly<{ width: number; height: number; sha256: string }>;
  declaredBodyPreset?: AvatarBodyPreset | null;
  coordinateSystemVersion: string;
  extractor: Readonly<{ name: string; version: string }>;
  status: AvatarGeometryProfileStatus;
  overallConfidence: number;
  poseOrientation: PoseOrientation;
  landmarks: AvatarGeometryLandmarks;
  silhouette: AvatarSilhouette;
  validation: AvatarGeometryValidationResult;
  createdAt?: string;
  updatedAt?: string;
}>;

export type AvatarGeometryExtractionInput = Readonly<{
  avatarGenerationId: number;
  imagePath: string;
  imageSha256: string;
  imageWidth: number;
  imageHeight: number;
  declaredBodyPreset?: AvatarBodyPreset | null;
}>;

export type PoseExtractionResult = Readonly<{
  orientation: PoseOrientation;
  landmarks: Partial<AvatarGeometryLandmarks>;
  confidence: number;
}>;

export type SilhouetteExtractionResult = Readonly<{
  silhouette: AvatarSilhouette;
  confidence: number;
}>;

export type AvatarGeometryExtractionResult = Readonly<{
  profile: AvatarGeometryProfile | null;
  validation: AvatarGeometryValidationResult;
}>;

export interface AvatarGeometryExtractor {
  readonly name: string;
  readonly version: string;
  extract(input: AvatarGeometryExtractionInput): Promise<AvatarGeometryExtractionResult>;
}

export interface AvatarPoseExtractor {
  extractPose(input: AvatarGeometryExtractionInput): Promise<PoseExtractionResult>;
}

export interface AvatarSilhouetteExtractor {
  extractSilhouette(input: AvatarGeometryExtractionInput): Promise<SilhouetteExtractionResult>;
}

export interface AvatarGeometryDeriver {
  derive(
    input: AvatarGeometryExtractionInput,
    pose: PoseExtractionResult,
    silhouette: SilhouetteExtractionResult
  ): AvatarGeometryProfile;
}

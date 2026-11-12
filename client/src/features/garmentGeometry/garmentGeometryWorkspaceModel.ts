import type {
  EditorPointAnchor,
  EditorSegmentAnchor,
  GarmentGeometryCorrection,
  NormalizedPoint,
} from "./garmentGeometryEditorModel.js";

export type WorkspaceCategory = "tops" | "bottoms" | "outerwear" | "shoes";
export type WorkspaceFitIntent = "fitted" | "regular" | "relaxed" | "oversized";
export type GarmentStyleTag = "casual" | "sport" | "classic";

export type GarmentProposalIdentity = Readonly<{
  checksum: string;
  dimensions: Readonly<{ width: number; height: number }>;
  category: "tops";
  fitIntent: WorkspaceFitIntent;
  analyzerVersion: string;
  coordinateSystemVersion: string;
  proposalVersion: number;
}>;

type ProposedAnchors = Readonly<{
  necklineCenter: NormalizedPoint;
  shoulders: Readonly<{ viewerLeft: NormalizedPoint; viewerRight: NormalizedPoint }>;
  armholes: Readonly<{ viewerLeft: NormalizedPoint; viewerRight: NormalizedPoint }>;
  elbows: Readonly<{ viewerLeft: NormalizedPoint; viewerRight: NormalizedPoint }>;
  cuffTopSeams: Readonly<{ viewerLeft: EditorSegmentAnchor["segment"]; viewerRight: EditorSegmentAnchor["segment"] }>;
  cuffOpenings: Readonly<{ viewerLeft: EditorSegmentAnchor["segment"]; viewerRight: EditorSegmentAnchor["segment"] }>;
  torsoSides: Readonly<{
    viewerLeftUpper: NormalizedPoint; viewerLeftLower: NormalizedPoint;
    viewerRightUpper: NormalizedPoint; viewerRightLower: NormalizedPoint;
  }>;
  hem: Readonly<{ viewerLeft: NormalizedPoint; center: NormalizedPoint; viewerRight: NormalizedPoint }>;
}>;

export type GarmentProposalResponse = Readonly<{
  proposalIdentity: GarmentProposalIdentity;
  reviewDocument: Readonly<{
    status: "needs_review";
    overlays: Readonly<{
      externalContour: readonly NormalizedPoint[];
      anchors: ProposedAnchors;
    }>;
  }>;
}>;

export type SaveReviewedGarmentPayload = Readonly<{
  catalog: Readonly<{
    name: string;
    category: "tops";
    styleTags: readonly GarmentStyleTag[];
    zIndex: number;
    universalFit: boolean;
    fitIntent: WorkspaceFitIntent;
  }>;
  proposalIdentity: GarmentProposalIdentity;
  corrections: readonly GarmentGeometryCorrection[];
}>;

export type SaveReviewedGarmentResult = Readonly<{
  item: Readonly<{ id: string; imageUrl: string }>;
  draft: Readonly<{ id: string; version: number; status: string }>;
  reconciliation: "not_required" | "reconciliation_required";
  do_not_retry?: boolean;
}>;

export function validGarmentItemName(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 120;
}

export function parseGarmentZIndex(value: string) {
  if (!/^-?\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= -100 && parsed <= 100 ? parsed : null;
}

export type WorkspaceGeometry = Readonly<{
  contour: readonly NormalizedPoint[];
  pointAnchors: readonly EditorPointAnchor[];
  segmentAnchors: readonly EditorSegmentAnchor[];
}>;

type ObjectUrlApi = Readonly<{
  createObjectURL: (file: Blob) => string;
  revokeObjectURL: (url: string) => void;
}>;

const point = (path: string, label: string, x: number, y: number): EditorPointAnchor => ({
  path, label, point: { x, y },
});
const segment = (
  path: string,
  label: string,
  innerX: number,
  innerY: number,
  outerX: number,
  outerY: number,
): EditorSegmentAnchor => ({
  path, label, segment: { inner: { x: innerX, y: innerY }, outer: { x: outerX, y: outerY } },
});

const TOP_TEMPLATE: WorkspaceGeometry = {
  contour: [
    { x: 0.36, y: 0.18 }, { x: 0.5, y: 0.14 }, { x: 0.64, y: 0.18 },
    { x: 0.78, y: 0.3 }, { x: 0.82, y: 0.68 }, { x: 0.7, y: 0.82 },
    { x: 0.3, y: 0.82 }, { x: 0.18, y: 0.68 }, { x: 0.22, y: 0.3 }, { x: 0.36, y: 0.18 },
  ],
  pointAnchors: [
    point("neckline.center", "Neckline center", 0.5, 0.2),
    point("shoulders.viewerLeft", "Viewer-left shoulder", 0.36, 0.2),
    point("shoulders.viewerRight", "Viewer-right shoulder", 0.64, 0.2),
    point("armpits.viewerLeft", "Viewer-left armpit", 0.32, 0.38),
    point("armpits.viewerRight", "Viewer-right armpit", 0.68, 0.38),
    point("waist.viewerLeft", "Viewer-left waist", 0.36, 0.65),
    point("waist.viewerRight", "Viewer-right waist", 0.64, 0.65),
    point("hem.viewerLeft", "Viewer-left hem", 0.32, 0.8),
    point("hem.center", "Hem center", 0.5, 0.8),
    point("hem.viewerRight", "Viewer-right hem", 0.68, 0.8),
  ],
  segmentAnchors: [
    segment("cuffs.viewerLeft", "Viewer-left cuff", 0.28, 0.7, 0.2, 0.7),
    segment("cuffs.viewerRight", "Viewer-right cuff", 0.72, 0.7, 0.8, 0.7),
  ],
};

const BOTTOM_TEMPLATE: WorkspaceGeometry = {
  contour: [
    { x: 0.3, y: 0.18 }, { x: 0.7, y: 0.18 }, { x: 0.72, y: 0.82 },
    { x: 0.53, y: 0.82 }, { x: 0.5, y: 0.38 }, { x: 0.47, y: 0.82 },
    { x: 0.28, y: 0.82 }, { x: 0.3, y: 0.18 },
  ],
  pointAnchors: [
    point("waist.viewerLeft", "Viewer-left waist", 0.3, 0.2),
    point("waist.viewerRight", "Viewer-right waist", 0.7, 0.2),
    point("hips.viewerLeft", "Viewer-left hip", 0.28, 0.34),
    point("hips.viewerRight", "Viewer-right hip", 0.72, 0.34),
    point("crotch", "Crotch", 0.5, 0.42),
  ],
  segmentAnchors: [
    segment("legOpenings.viewerLeft", "Viewer-left leg opening", 0.47, 0.82, 0.28, 0.82),
    segment("legOpenings.viewerRight", "Viewer-right leg opening", 0.53, 0.82, 0.72, 0.82),
  ],
};

const SHOE_TEMPLATE: WorkspaceGeometry = {
  contour: [
    { x: 0.14, y: 0.45 }, { x: 0.44, y: 0.45 }, { x: 0.45, y: 0.7 },
    { x: 0.55, y: 0.7 }, { x: 0.56, y: 0.45 }, { x: 0.86, y: 0.45 },
    { x: 0.88, y: 0.8 }, { x: 0.12, y: 0.8 }, { x: 0.14, y: 0.45 },
  ],
  pointAnchors: [],
  segmentAnchors: [
    segment("openings.viewerLeft", "Viewer-left opening", 0.2, 0.48, 0.38, 0.48),
    segment("openings.viewerRight", "Viewer-right opening", 0.62, 0.48, 0.8, 0.48),
    segment("soles.viewerLeft", "Viewer-left sole", 0.14, 0.78, 0.44, 0.78),
    segment("soles.viewerRight", "Viewer-right sole", 0.56, 0.78, 0.86, 0.78),
  ],
};

const cloneGeometry = (geometry: WorkspaceGeometry): WorkspaceGeometry => structuredClone(geometry);

export function createCategoryTemplate(category: WorkspaceCategory): WorkspaceGeometry {
  if (category === "bottoms") return cloneGeometry(BOTTOM_TEMPLATE);
  if (category === "shoes") return cloneGeometry(SHOE_TEMPLATE);
  return cloneGeometry(TOP_TEMPLATE);
}

export function applyWorkspaceCorrection(
  geometry: WorkspaceGeometry,
  correction: GarmentGeometryCorrection,
): WorkspaceGeometry {
  if ("point" in correction) {
    return {
      ...geometry,
      pointAnchors: geometry.pointAnchors.map((anchor) => anchor.path === correction.path
        ? { ...anchor, point: { ...correction.point } }
        : anchor),
    };
  }
  return {
    ...geometry,
    segmentAnchors: geometry.segmentAnchors.map((anchor) => anchor.path === correction.path
      ? { ...anchor, segment: structuredClone(correction.segment) }
      : anchor),
  };
}

export function workspaceGeometryFromProposal(response: GarmentProposalResponse): WorkspaceGeometry {
  const anchors = response.reviewDocument.overlays.anchors;
  return {
    contour: structuredClone(response.reviewDocument.overlays.externalContour),
    pointAnchors: [
      point("necklineCenter", "Neckline center", anchors.necklineCenter.x, anchors.necklineCenter.y),
      point("shoulders.viewerLeft", "Viewer-left shoulder", anchors.shoulders.viewerLeft.x, anchors.shoulders.viewerLeft.y),
      point("shoulders.viewerRight", "Viewer-right shoulder", anchors.shoulders.viewerRight.x, anchors.shoulders.viewerRight.y),
      point("armholes.viewerLeft", "Viewer-left armhole", anchors.armholes.viewerLeft.x, anchors.armholes.viewerLeft.y),
      point("armholes.viewerRight", "Viewer-right armhole", anchors.armholes.viewerRight.x, anchors.armholes.viewerRight.y),
      point("elbows.viewerLeft", "Viewer-left elbow", anchors.elbows.viewerLeft.x, anchors.elbows.viewerLeft.y),
      point("elbows.viewerRight", "Viewer-right elbow", anchors.elbows.viewerRight.x, anchors.elbows.viewerRight.y),
      ...Object.entries(anchors.torsoSides).map(([path, value]) => point(`torsoSides.${path}`, `Torso ${path}`, value.x, value.y)),
      ...Object.entries(anchors.hem).map(([path, value]) => point(`hem.${path}`, `Hem ${path}`, value.x, value.y)),
    ],
    segmentAnchors: [
      { path: "cuffTopSeams.viewerLeft", label: "Viewer-left cuff top seam", segment: structuredClone(anchors.cuffTopSeams.viewerLeft) },
      { path: "cuffTopSeams.viewerRight", label: "Viewer-right cuff top seam", segment: structuredClone(anchors.cuffTopSeams.viewerRight) },
      { path: "cuffOpenings.viewerLeft", label: "Viewer-left cuff opening", segment: structuredClone(anchors.cuffOpenings.viewerLeft) },
      { path: "cuffOpenings.viewerRight", label: "Viewer-right cuff opening", segment: structuredClone(anchors.cuffOpenings.viewerRight) },
    ],
  };
}

export function upsertCorrection(
  corrections: readonly GarmentGeometryCorrection[],
  correction: GarmentGeometryCorrection,
) {
  return [...corrections.filter((entry) => entry.path !== correction.path), structuredClone(correction)];
}

export function validatePngFile(file: Pick<File, "name" | "type">) {
  return file.type === "image/png" && file.name.toLowerCase().endsWith(".png")
    ? null
    : "Select a PNG file.";
}

export function validatePrototypeDimensions(width: number, height: number) {
  return width === 1024 && height === 1536
    ? null
    : "Image must be exactly 1024×1536 pixels.";
}

export function replaceObjectUrl(
  currentUrl: string | null,
  file: Blob,
  api: ObjectUrlApi = URL,
) {
  if (currentUrl) api.revokeObjectURL(currentUrl);
  return api.createObjectURL(file);
}

export function releaseObjectUrl(currentUrl: string | null, api: ObjectUrlApi = URL) {
  if (currentUrl) api.revokeObjectURL(currentUrl);
}

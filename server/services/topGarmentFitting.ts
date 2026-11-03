import { createHash } from "node:crypto";
import { normalizedPoint } from "./avatarGeometryCoordinates";
import { validateAvatarGeometryProfile } from "./avatarGeometryValidator";
import { validateGarmentGeometryProfile } from "./garmentGeometryValidator";
import type { AvatarGeometryProfile, NormalizedPoint } from "../types/avatarGeometry";
import type { GarmentGeometryProfile, NormalizedSegment } from "../types/garmentGeometry";

export type FittingPlacement = Readonly<{
  translateX: number;
  translateY: number;
  scale: number;
}>;

export type FitTriangle = Readonly<{
  region: "torso" | "viewerLeftSleeve" | "viewerRightSleeve" | "collar" | "viewerLeftCuff" | "viewerRightCuff";
  source: readonly [NormalizedPoint, NormalizedPoint, NormalizedPoint];
  destination: readonly [NormalizedPoint, NormalizedPoint, NormalizedPoint];
}>;

export type TopFitMetrics = Readonly<{
  maxDisplacement: number;
  minAreaRatio: number;
  maxAreaRatio: number;
  minLocalScale: number;
  maxLocalScale: number;
  minLocalScaleX: number;
  maxLocalScaleX: number;
  minLocalScaleY: number;
  maxLocalScaleY: number;
  maxShear: number;
  foldovers: number;
}>;

// This isolated foundation is not connected to OutfitPreview. Source-geometry
// identity is supported; non-identity fitting remains experimental. Callers
// must never render rejected or review_required candidates.
export type FitGarmentResult =
  | Readonly<{ status: "identity"; cacheKey: string; triangles: readonly []; metrics: TopFitMetrics; sourcePlacement: GarmentGeometryProfile["sourcePlacement"] }>
  | Readonly<{ status: "accepted"; cacheKey: string; triangles: readonly FitTriangle[]; metrics: TopFitMetrics; sourcePlacement: GarmentGeometryProfile["sourcePlacement"] }>
  | Readonly<{ status: "review_required"; cacheKey: string; triangles: readonly FitTriangle[]; reason: string; reviewRequirements: readonly string[]; metrics: TopFitMetrics }>
  | Readonly<{ status: "rejected"; cacheKey: string; triangles: readonly FitTriangle[]; reason: string; failedGates: readonly string[]; reviewRequirements: readonly string[]; metrics: TopFitMetrics }>
  | Readonly<{ status: "fallback"; cacheKey: string; triangles: readonly []; reason: string; metrics?: TopFitMetrics }>;

export type RegionFitMetrics = Readonly<Record<FitTriangle["region"], TopFitMetrics | undefined>>;

const midpoint = (segment: NormalizedSegment) => normalizedPoint(
  (segment.inner.x + segment.outer.x) / 2,
  (segment.inner.y + segment.outer.y) / 2
);
const length = (a: NormalizedPoint, b: NormalizedPoint) => Math.hypot(b.x - a.x, b.y - a.y);
const canvasDistance = (a: NormalizedPoint, b: NormalizedPoint) => Math.hypot(
  (b.x - a.x) * 1024,
  (b.y - a.y) * 1536
);
const p = (x: number, y: number) => normalizedPoint(x, y);
const outward = (side: "viewerLeft" | "viewerRight") => side === "viewerLeft" ? -1 : 1;

function bounds(contour: readonly NormalizedPoint[]) {
  return contour.reduce((result, point) => ({
    left: Math.min(result.left, point.x), top: Math.min(result.top, point.y),
    right: Math.max(result.right, point.x), bottom: Math.max(result.bottom, point.y),
  }), { left: 1, top: 1, right: 0, bottom: 0 });
}

function preserveSegment(source: NormalizedSegment, target: NormalizedSegment, minScale: number, maxScale: number): NormalizedSegment {
  const sourceLength = canvasDistance(source.inner, source.outer);
  const targetLength = canvasDistance(target.inner, target.outer);
  const desired = Math.min(sourceLength * maxScale, Math.max(sourceLength * minScale, targetLength));
  const center = midpoint(target);
  const dx = (target.outer.x - target.inner.x) * 1024;
  const dy = (target.outer.y - target.inner.y) * 1536;
  const magnitude = Math.hypot(dx, dy) || 1;
  const ux = dx / magnitude;
  const uy = dy / magnitude;
  return {
    inner: p(center.x - ux * desired / 2 / 1024, center.y - uy * desired / 2 / 1536),
    outer: p(center.x + ux * desired / 2 / 1024, center.y + uy * desired / 2 / 1536),
  };
}

function mapPointBySegmentSimilarity(point: NormalizedPoint, source: NormalizedSegment, target: NormalizedSegment) {
  const sourceCenter = midpoint(source);
  const targetCenter = midpoint(target);
  const sourceDx = (source.outer.x - source.inner.x) * 1024;
  const sourceDy = (source.outer.y - source.inner.y) * 1536;
  const targetDx = (target.outer.x - target.inner.x) * 1024;
  const targetDy = (target.outer.y - target.inner.y) * 1536;
  const sourceLength = Math.hypot(sourceDx, sourceDy) || 1;
  const targetLength = Math.hypot(targetDx, targetDy) || 1;
  const scale = targetLength / sourceLength;
  const sourceAngle = Math.atan2(sourceDy, sourceDx);
  const targetAngle = Math.atan2(targetDy, targetDx);
  const angle = targetAngle - sourceAngle;
  const dx = (point.x - sourceCenter.x) * 1024;
  const dy = (point.y - sourceCenter.y) * 1536;
  return p(
    targetCenter.x + scale * (dx * Math.cos(angle) - dy * Math.sin(angle)) / 1024,
    targetCenter.y + scale * (dx * Math.sin(angle) + dy * Math.cos(angle)) / 1536
  );
}

function triangleArea(triangle: readonly [NormalizedPoint, NormalizedPoint, NormalizedPoint]) {
  const [a, b, c] = triangle;
  return ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
}

function triangleMetrics(triangle: FitTriangle) {
  const physical = (point: NormalizedPoint) => ({ x: point.x * 1024, y: point.y * 1536 });
  const [s0, s1, s2] = triangle.source.map(physical);
  const [d0, d1, d2] = triangle.destination.map(physical);
  const sx1 = s1.x - s0.x; const sy1 = s1.y - s0.y;
  const sx2 = s2.x - s0.x; const sy2 = s2.y - s0.y;
  const det = sx1 * sy2 - sx2 * sy1;
  if (Math.abs(det) < 1e-9) return { areaRatio: 0, scaleX: 0, scaleY: 0, minScale: 0, maxScale: Infinity, shear: Infinity, foldover: true };
  const inv00 = sy2 / det; const inv01 = -sx2 / det;
  const inv10 = -sy1 / det; const inv11 = sx1 / det;
  const dx1 = d1.x - d0.x; const dy1 = d1.y - d0.y;
  const dx2 = d2.x - d0.x; const dy2 = d2.y - d0.y;
  const a = dx1 * inv00 + dx2 * inv10;
  const c = dx1 * inv01 + dx2 * inv11;
  const b = dy1 * inv00 + dy2 * inv10;
  const d = dy1 * inv01 + dy2 * inv11;
  const col1 = Math.hypot(a, b);
  const col2 = Math.hypot(c, d);
  const shear = Math.abs(a * c + b * d) / Math.max(1e-9, col1 * col2);
  const areaRatio = Math.abs(triangleArea(triangle.destination) / triangleArea(triangle.source));
  return {
    areaRatio,
    scaleX: col1,
    scaleY: col2,
    minScale: Math.min(col1, col2),
    maxScale: Math.max(col1, col2),
    shear,
    foldover: triangleArea(triangle.source) * triangleArea(triangle.destination) <= 0,
  };
}

function quad(region: FitTriangle["region"], source: readonly [NormalizedPoint, NormalizedPoint, NormalizedPoint, NormalizedPoint], destination: readonly [NormalizedPoint, NormalizedPoint, NormalizedPoint, NormalizedPoint]) {
  return [
    { region, source: [source[0], source[1], source[2]], destination: [destination[0], destination[1], destination[2]] },
    { region, source: [source[0], source[2], source[3]], destination: [destination[0], destination[2], destination[3]] },
  ] as const;
}

export function buildTopFitTriangles(avatar: AvatarGeometryProfile, garment: GarmentGeometryProfile) {
  const a = avatar.landmarks;
  const g = garment.anchors;
  const ease = garment.ease;
  const collarBounds = bounds(g.necklineInnerContour);
  const sourceCollar: readonly [NormalizedPoint, NormalizedPoint, NormalizedPoint, NormalizedPoint] = [
    p(collarBounds.left, collarBounds.top), p(collarBounds.right, collarBounds.top),
    p(collarBounds.right, collarBounds.bottom), p(collarBounds.left, collarBounds.bottom),
  ];
  const neck = a.neckBoundary;
  const neckCenter = a.neckCenter.point;
  const collarWidth = collarBounds.right - collarBounds.left;
  const neckWidth = length(neck.inner, neck.outer);
  const destinationCollarWidth = Math.min(
    collarWidth * garment.deformationLimits.maxLocalScale,
    Math.max(collarWidth * garment.deformationLimits.minLocalScale, neckWidth)
  );
  const collarHalfHeight = Math.max(0.008, (collarBounds.bottom - collarBounds.top) / 2);
  const destinationCollar: typeof sourceCollar = [
    p(neckCenter.x - destinationCollarWidth / 2, neckCenter.y - collarHalfHeight),
    p(neckCenter.x + destinationCollarWidth / 2, neckCenter.y - collarHalfHeight),
    p(neckCenter.x + destinationCollarWidth / 2, neckCenter.y + collarHalfHeight),
    p(neckCenter.x - destinationCollarWidth / 2, neckCenter.y + collarHalfHeight),
  ];
  const torsoSourceUpper: readonly [NormalizedPoint, NormalizedPoint] = [g.torsoSides.viewerLeftUpper, g.torsoSides.viewerRightUpper];
  const torsoSourceLower: readonly [NormalizedPoint, NormalizedPoint] = [g.hem.viewerLeft, g.hem.viewerRight];
  const armpitCenter = (a.armpits.viewerLeft.point.x + a.armpits.viewerRight.point.x) / 2;
  const sourceUpperWidth = torsoSourceUpper[1].x - torsoSourceUpper[0].x;
  const desiredUpperWidth = (a.armpits.viewerRight.point.x - a.armpits.viewerLeft.point.x) * (1 + ease.chest);
  const upperWidth = Math.min(sourceUpperWidth * garment.deformationLimits.maxLocalScale, Math.max(sourceUpperWidth * garment.deformationLimits.minLocalScale, desiredUpperWidth));
  const armpitHalfWidth = upperWidth / 2;
  const hipCenter = (a.hips.inner.x + a.hips.outer.x) / 2;
  const sourceLowerWidth = torsoSourceLower[1].x - torsoSourceLower[0].x;
  const desiredLowerWidth = (a.hips.outer.x - a.hips.inner.x) * (1 + ease.hip);
  const lowerWidth = Math.min(sourceLowerWidth * garment.deformationLimits.maxLocalScale, Math.max(sourceLowerWidth * garment.deformationLimits.minLocalScale, desiredLowerWidth));
  const hipHalfWidth = lowerWidth / 2;
  const torsoDestUpper: readonly [NormalizedPoint, NormalizedPoint] = [
    p(armpitCenter - armpitHalfWidth, a.armpits.viewerLeft.point.y),
    p(armpitCenter + armpitHalfWidth, a.armpits.viewerRight.point.y),
  ];
  const torsoDestLower: readonly [NormalizedPoint, NormalizedPoint] = [
    p(hipCenter - hipHalfWidth, a.hips.inner.y + ease.length),
    p(hipCenter + hipHalfWidth, a.hips.outer.y + ease.length),
  ];
  const triangles: FitTriangle[] = [
    ...quad("collar", sourceCollar, destinationCollar),
    ...quad("torso", [torsoSourceUpper[0], torsoSourceUpper[1], torsoSourceLower[1], torsoSourceLower[0]], [torsoDestUpper[0], torsoDestUpper[1], torsoDestLower[1], torsoDestLower[0]]),
  ];
  for (const side of ["viewerLeft", "viewerRight"] as const) {
    const sign = outward(side);
    const sourceShoulder = g.shoulders[side];
    const sourceArmhole = g.armholes[side];
    const sourceElbow = g.elbows[side];
    const sourceCuff = g.cuffOpenings[side];
    const sourceCuffTop = g.cuffTopSeams[side];
    const targetCuff = preserveSegment(sourceCuff, a.handStartBoundaries[side], garment.deformationLimits.minLocalScale, garment.deformationLimits.maxLocalScale);
    const targetCuffTop = {
      inner: mapPointBySegmentSimilarity(sourceCuffTop.inner, sourceCuff, targetCuff),
      outer: mapPointBySegmentSimilarity(sourceCuffTop.outer, sourceCuff, targetCuff),
    };
    const bodyShoulderWidth = a.shoulders.viewerRight.point.x - a.shoulders.viewerLeft.point.x;
    const shoulder = p(a.shoulders[side].point.x + sign * bodyShoulderWidth * ease.shoulder / 2, a.shoulders[side].point.y);
    const armhole = p(a.armpits[side].point.x + sign * bodyShoulderWidth * ease.sleeve / 2, a.armpits[side].point.y);
    const elbow = p(a.elbows[side].point.x + sign * bodyShoulderWidth * ease.sleeve / 2, a.elbows[side].point.y);
    const sourceWidth = Math.max(0.012, Math.abs(sourceShoulder.x - sourceArmhole.x));
    const targetWidth = Math.max(0.012, sourceWidth * (1 + ease.sleeve));
    const sourceOuterShoulder = p(sourceShoulder.x + sign * sourceWidth, sourceShoulder.y);
    const sourceOuterElbow = p(sourceElbow.x + sign * sourceWidth, sourceElbow.y);
    const targetOuterShoulder = p(shoulder.x + sign * targetWidth, shoulder.y);
    const targetOuterElbow = p(elbow.x + sign * targetWidth, elbow.y);
    triangles.push(
      ...quad(side === "viewerLeft" ? "viewerLeftSleeve" : "viewerRightSleeve",
        [sourceShoulder, sourceOuterShoulder, sourceOuterElbow, sourceElbow],
        [shoulder, targetOuterShoulder, targetOuterElbow, elbow]),
      ...quad(side === "viewerLeft" ? "viewerLeftSleeve" : "viewerRightSleeve",
        [sourceElbow, sourceOuterElbow, sourceCuffTop.outer, sourceCuffTop.inner],
        [elbow, targetOuterElbow, targetCuffTop.outer, targetCuffTop.inner]),
      ...quad(side === "viewerLeft" ? "viewerLeftCuff" : "viewerRightCuff",
        [sourceCuffTop.inner, sourceCuffTop.outer, sourceCuff.outer, sourceCuff.inner],
        [targetCuffTop.inner, targetCuffTop.outer, targetCuff.outer, targetCuff.inner]),
    );
  }
  return triangles;
}

export function measureFitTriangles(triangles: readonly FitTriangle[]): TopFitMetrics {
  const values = triangles.map(triangleMetrics);
  const maxDisplacement = Math.max(0, ...triangles.flatMap((triangle) => triangle.source.map((source, index) => canvasDistance(source, triangle.destination[index]))));
  return {
    maxDisplacement,
    minAreaRatio: Math.min(...values.map((entry) => entry.areaRatio)),
    maxAreaRatio: Math.max(...values.map((entry) => entry.areaRatio)),
    minLocalScale: Math.min(...values.map((entry) => entry.minScale)),
    maxLocalScale: Math.max(...values.map((entry) => entry.maxScale)),
    minLocalScaleX: Math.min(...values.map((entry) => entry.scaleX)),
    maxLocalScaleX: Math.max(...values.map((entry) => entry.scaleX)),
    minLocalScaleY: Math.min(...values.map((entry) => entry.scaleY)),
    maxLocalScaleY: Math.max(...values.map((entry) => entry.scaleY)),
    maxShear: Math.max(...values.map((entry) => entry.shear)),
    foldovers: values.filter((entry) => entry.foldover).length,
  };
}

export function measureFitRegions(triangles: readonly FitTriangle[]): RegionFitMetrics {
  return Object.fromEntries(
    [...new Set(triangles.map((triangle) => triangle.region))]
      .map((region) => [region, measureFitTriangles(triangles.filter((triangle) => triangle.region === region))])
  ) as RegionFitMetrics;
}

export function evaluateFitAcceptance(metrics: TopFitMetrics, garment: GarmentGeometryProfile) {
  const limits = garment.deformationLimits;
  const epsilon = 1e-6;
  const shearLimit = garment.textureSensitivity === "stripe_sensitive"
    ? Math.min(limits.maxShear, 0.15)
    : Math.min(limits.maxShear, 0.25);
  return [
    metrics.foldovers > 0 && "FOLDOVER",
    metrics.minAreaRatio + epsilon < Math.max(limits.minTriangleAreaRatio, 0.65) && "MIN_AREA_RATIO",
    metrics.maxAreaRatio - epsilon > Math.min(limits.maxTriangleAreaRatio, 1.4) && "MAX_AREA_RATIO",
    metrics.minLocalScale + epsilon < Math.max(limits.minLocalScale, 0.8) && "MIN_LOCAL_SCALE",
    metrics.maxLocalScale - epsilon > Math.min(limits.maxLocalScale, 1.3) && "MAX_LOCAL_SCALE",
    metrics.maxShear - epsilon > shearLimit && "MAX_SHEAR",
    garment.alpha.externalContour.length < 8 && "ALPHA_CONTOUR",
    garment.anchors.necklineInnerContour.length < 4 && "COLLAR_SEGMENT",
    ...(["viewerLeft", "viewerRight"] as const).map((side) => length(
      garment.anchors.cuffOpenings[side].inner,
      garment.anchors.cuffOpenings[side].outer
    ) < 0.005 && `CUFF_SEGMENT_${side}`),
    garment.textureSensitivity === "stripe_sensitive" && "VISUAL_REVIEW_REQUIRED",
  ].filter((value): value is string => Boolean(value));
}

export function classifyFitGates(gates: readonly string[]) {
  const reviewRequirements = gates.filter((gate) => gate === "VISUAL_REVIEW_REQUIRED");
  const hardFailures = gates.filter((gate) => gate !== "VISUAL_REVIEW_REQUIRED");
  return {
    status: hardFailures.length ? "rejected" as const : reviewRequirements.length ? "review_required" as const : "accepted" as const,
    hardFailures,
    reviewRequirements,
  };
}

export function fitGarment(input: Readonly<{
  avatarGeometry: AvatarGeometryProfile;
  avatarGeometryProfileId: string;
  garmentGeometry: GarmentGeometryProfile;
  placement?: FittingPlacement;
  engineVersion: string;
}>): FitGarmentResult {
  const cacheKey = createHash("sha256").update(JSON.stringify({
    avatar: input.avatarGeometry.image.sha256,
    avatarProfileId: input.avatarGeometryProfileId,
    garment: input.garmentGeometry.sourceImageSha256,
    profileVersion: input.garmentGeometry.profileVersion,
    placement: input.placement ?? { translateX: 0, translateY: 0, scale: 1 },
    engineVersion: input.engineVersion,
  })).digest("hex");
  if (input.garmentGeometry.category !== "top") return { status: "fallback", cacheKey, triangles: [], reason: "CATEGORY_NOT_IMPLEMENTED" };
  if (input.garmentGeometry.status !== "approved") return { status: "fallback", cacheKey, triangles: [], reason: "GARMENT_GEOMETRY_NOT_APPROVED" };
  if (!validateAvatarGeometryProfile(input.avatarGeometry, input.avatarGeometry.image).valid) return { status: "fallback", cacheKey, triangles: [], reason: "AVATAR_GEOMETRY_INVALID" };
  if (!validateGarmentGeometryProfile(input.garmentGeometry).valid) return { status: "fallback", cacheKey, triangles: [], reason: "GARMENT_GEOMETRY_INVALID" };
  const isSourceGeometry = input.avatarGeometryProfileId === input.garmentGeometry.sourceAvatarGeometryProfileId &&
    input.avatarGeometry.declaredBodyPreset === input.garmentGeometry.sourceBodyPreset &&
    input.avatarGeometry.coordinateSystemVersion === input.garmentGeometry.sourceCoordinateSpaceVersion &&
    (!input.garmentGeometry.sourceAvatarChecksum || input.avatarGeometry.image.sha256 === input.garmentGeometry.sourceAvatarChecksum);
  if (isSourceGeometry) {
    const metrics: TopFitMetrics = {
      maxDisplacement: 0, minAreaRatio: 1, maxAreaRatio: 1,
      minLocalScale: 1, maxLocalScale: 1,
      minLocalScaleX: 1, maxLocalScaleX: 1, minLocalScaleY: 1, maxLocalScaleY: 1,
      maxShear: 0, foldovers: 0,
    };
    return { status: "identity", cacheKey, triangles: [], metrics, sourcePlacement: input.garmentGeometry.sourcePlacement };
  }
  const triangles = buildTopFitTriangles(input.avatarGeometry, input.garmentGeometry);
  const metrics = measureFitTriangles(triangles);
  const failedGates = evaluateFitAcceptance(metrics, input.garmentGeometry);
  const classification = classifyFitGates(failedGates);
  if (classification.status === "rejected") {
    return { status: "rejected", cacheKey, triangles, reason: "ACCEPTANCE_GATE_FAILED", failedGates, reviewRequirements: classification.reviewRequirements, metrics };
  }
  if (classification.status === "review_required") {
    return { status: "review_required", cacheKey, triangles, reason: "VISUAL_REVIEW_REQUIRED", reviewRequirements: classification.reviewRequirements, metrics };
  }
  return { status: "accepted", cacheKey, triangles, metrics, sourcePlacement: input.garmentGeometry.sourcePlacement };
}

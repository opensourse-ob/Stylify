import type { BodyPreset } from "../../config/bodyPresets";
import {
  bodyLandmarkProfiles,
  type CanvasPoint,
  type CanvasSegment,
} from "../../config/bodyLandmarkProfiles";
import {
  createDenseDisplacementTriangles,
  createGridTriangles,
  warpPoint as point,
  type TopWarpConfig,
  type TopWarpRepair,
} from "./topWarpEngine";

const grayTorsoSource = [
  [point(400, 250), point(512, 250), point(624, 250)],
  [point(375, 304), point(512, 304), point(650, 304)],
  [point(349, 421), point(512, 421), point(672, 421)],
  [point(386, 665), point(512, 665), point(636, 665)],
  [point(359, 779), point(512, 779), point(660, 779)],
];
const grayTorsoApple = [
  [point(392, 259), point(515, 239), point(638, 259)],
  [point(358, 305), point(515, 305), point(668, 305)],
  [point(328, 430), point(516, 430), point(697, 430)],
  [point(352, 678), point(516, 678), point(675, 678)],
  [point(326, 807), point(519, 807), point(701, 807)],
];
const grayViewerLeftSleeveSource = [
  [point(350, 270), point(375, 260), point(400, 250)],
  [point(293, 304), point(334, 304), point(375, 304)],
  [point(293, 421), point(321, 421), point(349, 421)],
  [point(293, 600), point(340, 600), point(386, 600)],
  [point(293, 779), point(335, 779), point(380, 779)],
];
const grayViewerLeftSleeveApple = [
  [point(335, 285), point(358, 270), point(392, 259)],
  [point(275, 305), point(315, 305), point(358, 305)],
  [point(270, 430), point(297, 430), point(328, 430)],
  [point(272, 613), point(313, 613), point(352, 613)],
  [point(282, 795), point(319, 795), point(350, 795)],
];
const grayViewerRightSleeveSource = [
  [point(624, 250), point(650, 260), point(675, 270)],
  [point(650, 304), point(690, 304), point(739, 304)],
  [point(672, 421), point(704, 421), point(739, 421)],
  [point(636, 600), point(688, 600), point(739, 600)],
  [point(644, 779), point(690, 779), point(739, 779)],
];
const grayViewerRightSleeveApple = [
  [point(638, 259), point(668, 270), point(707, 285)],
  [point(668, 305), point(717, 305), point(768, 305)],
  [point(697, 430), point(735, 430), point(768, 430)],
  [point(675, 613), point(739, 613), point(784, 613)],
  [point(675, 795), point(726, 795), point(762, 795)],
];

const repairGrayViewerLeftCuff: TopWarpRepair = (context, _output, placedSource) => {
  context.save();
  context.beginPath();
  context.moveTo(312, 758);
  context.lineTo(352, 758);
  context.lineTo(347, 790);
  context.lineTo(316, 790);
  context.closePath();
  context.clip();
  context.drawImage(placedSource, 328, 728, 52, 32, 312, 758, 40, 32);
  context.restore();
};

const repairGrayCollar: TopWarpRepair = (context, output) => {
  const snapshot = document.createElement("canvas");
  snapshot.width = output.width;
  snapshot.height = output.height;
  const snapshotContext = snapshot.getContext("2d");
  if (!snapshotContext) return;
  snapshotContext.drawImage(output, 0, 0);
  context.save();
  context.beginPath();
  context.moveTo(435, 260);
  context.bezierCurveTo(450, 290, 475, 310, 512, 310);
  context.bezierCurveTo(550, 310, 575, 290, 592, 260);
  context.lineTo(584, 260);
  context.bezierCurveTo(570, 285, 548, 304, 512, 304);
  context.bezierCurveTo(477, 304, 455, 285, 443, 260);
  context.closePath();
  context.clip();
  context.drawImage(snapshot, 432, 264, 160, 52, 436, 260, 152, 52);
  context.restore();
};

const cleanGrayViewerRightCuffSpike: TopWarpRepair = (context) => {
  context.save();
  context.globalCompositeOperation = "destination-out";
  context.beginPath();
  context.moveTo(683, 770);
  context.bezierCurveTo(689, 773, 695, 774, 698, 776);
  context.bezierCurveTo(696, 782, 693, 789, 689, 792);
  context.bezierCurveTo(685, 787, 683, 778, 683, 770);
  context.closePath();
  context.fill();
  context.restore();
};

const graySweaterApple: TopWarpConfig = {
  itemId: "gray_sweater",
  destinationPreset: "apple",
  cacheVersion: 6,
  triangles: [
    ...createGridTriangles(grayViewerLeftSleeveSource, grayViewerLeftSleeveApple, 2),
    ...createGridTriangles(grayTorsoSource, grayTorsoApple),
    ...createGridTriangles(grayViewerRightSleeveSource, grayViewerRightSleeveApple),
  ],
  repairs: [
    repairGrayViewerLeftCuff,
    repairGrayCollar,
    cleanGrayViewerRightCuffSpike,
  ],
};

function smoothStep(edge0: number, edge1: number, value: number) {
  const progress = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return progress * progress * (3 - 2 * progress);
}

function interpolateLandmarkDelta(
  y: number,
  landmarks: readonly { y: number; value: number }[]
) {
  if (y <= landmarks[0].y) return landmarks[0].value;
  for (let index = 0; index < landmarks.length - 1; index += 1) {
    const current = landmarks[index];
    const next = landmarks[index + 1];
    if (y <= next.y) {
      const progress = smoothStep(current.y, next.y, y);
      return current.value + (next.value - current.value) * progress;
    }
  }
  return landmarks[landmarks.length - 1].value;
}

const greenTorsoVerticalDeltas = [
  { y: 271, value: -11 },
  { y: 320, value: 0 },
  { y: 420, value: 9 },
  { y: 600, value: 13 },
  { y: 725, value: 28 },
] as const;

const greenSleeveVerticalDeltas = [
  { y: 271, value: 0 },
  { y: 420, value: 9 },
  { y: 600, value: 12 },
  { y: 767, value: 16 },
] as const;

const greenTorsoHorizontalDeltas = [
  { y: 271, value: 18 },
  { y: 420, value: 24 },
  { y: 600, value: 36 },
  { y: 725, value: 39 },
] as const;

const greenSleeveHorizontalDeltas = [
  { y: 271, value: 18 },
  { y: 420, value: 24 },
  { y: 600, value: 29 },
  { y: 767, value: 33 },
] as const;

type CuffGeometry = Readonly<{
  topSeam: CanvasSegment;
  destinationTopSeam: CanvasSegment;
  opening: CanvasSegment;
  wrist: CanvasSegment;
  rasterCompensation?: Readonly<{
    inner?: CanvasPoint;
    outer?: CanvasPoint;
  }>;
}>;

const greenCuffs: Readonly<{
  viewerLeft: CuffGeometry;
  viewerRight: CuffGeometry;
}> = {
  viewerLeft: {
    topSeam: {
      outer: point(315, 742),
      inner: point(380, 728),
    },
    destinationTopSeam: {
      outer: point(295.606, 768),
      inner: point(360.606, 754),
    },
    opening: {
      outer: point(332, 761),
      inner: point(379, 750),
    },
    wrist: bodyLandmarkProfiles.apple.wrist.viewerLeft,
    rasterCompensation: {
      outer: point(0, -2),
    },
  },
  viewerRight: {
    topSeam: {
      inner: point(650, 728),
      outer: point(724, 742),
    },
    destinationTopSeam: {
      inner: point(671.661, 750),
      outer: point(745.661, 764),
    },
    opening: {
      inner: point(650, 752),
      outer: point(695, 767),
    },
    wrist: bodyLandmarkProfiles.apple.wrist.viewerRight,
    rasterCompensation: {
      inner: point(0, 4),
      outer: point(0, 2),
    },
  },
};

function mapCuffPoint(
  source: CanvasPoint,
  geometry: CuffGeometry
) {
  const destinationOuter = point(
    geometry.wrist.outer.x + (geometry.rasterCompensation?.outer?.x ?? 0),
    geometry.wrist.outer.y + (geometry.rasterCompensation?.outer?.y ?? 0)
  );
  const destinationInner = point(
    geometry.wrist.inner.x + (geometry.rasterCompensation?.inner?.x ?? 0),
    geometry.wrist.inner.y + (geometry.rasterCompensation?.inner?.y ?? 0)
  );
  const bilinear = (
    top: CanvasSegment,
    bottom: CanvasSegment,
    horizontal: number,
    vertical: number
  ) => {
    const topPoint = point(
      top.outer.x + (top.inner.x - top.outer.x) * horizontal,
      top.outer.y + (top.inner.y - top.outer.y) * horizontal
    );
    const bottomPoint = point(
      bottom.outer.x + (bottom.inner.x - bottom.outer.x) * horizontal,
      bottom.outer.y + (bottom.inner.y - bottom.outer.y) * horizontal
    );
    return point(
      topPoint.x + (bottomPoint.x - topPoint.x) * vertical,
      topPoint.y + (bottomPoint.y - topPoint.y) * vertical
    );
  };
  let horizontal = 0.5;
  let vertical = 0.5;
  for (let iteration = 0; iteration < 6; iteration += 1) {
    const current = bilinear(geometry.topSeam, geometry.opening, horizontal, vertical);
    const horizontalStep = bilinear(geometry.topSeam, geometry.opening, horizontal + 0.001, vertical);
    const verticalStep = bilinear(geometry.topSeam, geometry.opening, horizontal, vertical + 0.001);
    const hx = (horizontalStep.x - current.x) / 0.001;
    const hy = (horizontalStep.y - current.y) / 0.001;
    const vx = (verticalStep.x - current.x) / 0.001;
    const vy = (verticalStep.y - current.y) / 0.001;
    const determinant = hx * vy - hy * vx;
    if (Math.abs(determinant) < 0.0001) break;
    const errorX = source.x - current.x;
    const errorY = source.y - current.y;
    horizontal += (errorX * vy - errorY * vx) / determinant;
    vertical += (hx * errorY - hy * errorX) / determinant;
  }
  return bilinear(
    geometry.destinationTopSeam,
    { outer: destinationOuter, inner: destinationInner },
    horizontal,
    vertical
  );
}

function greenAppleDestination(source: { x: number; y: number }) {
  const distanceFromCenter = Math.abs(source.x - 512);
  const shoulderInfluence = 1 - smoothStep(330, 380, source.y);
  const cuffInfluence = smoothStep(650, 735, source.y);
  const sleeveStart = 145 - 35 * shoulderInfluence;
  const sleeveEnd = 195 - 40 * shoulderInfluence - 35 * cuffInfluence;
  const sleeveInfluence = smoothStep(sleeveStart, sleeveEnd, distanceFromCenter);
  const torsoVertical = interpolateLandmarkDelta(source.y, greenTorsoVerticalDeltas);
  const sleeveVertical = interpolateLandmarkDelta(source.y, greenSleeveVerticalDeltas);
  const torsoHorizontal = interpolateLandmarkDelta(source.y, greenTorsoHorizontalDeltas);
  const sleeveHorizontal = interpolateLandmarkDelta(source.y, greenSleeveHorizontalDeltas);
  const verticalDisplacement = torsoVertical + (sleeveVertical - torsoVertical) * sleeveInfluence;
  const horizontalMagnitude = torsoHorizontal + (sleeveHorizontal - torsoHorizontal) * sleeveInfluence;
  const horizontalInfluence = smoothStep(20, 145, distanceFromCenter);
  const direction = Math.sign(source.x - 512);
  const base = point(
    source.x + 3 + direction * horizontalMagnitude * horizontalInfluence,
    source.y + verticalDisplacement
  );
  const cuffVerticalWeight = smoothStep(650, 730, source.y)
    * (1 - smoothStep(780, 792, source.y));
  const leftCuffRight = 350 + 35 * smoothStep(710, 730, source.y);
  const leftCuffHorizontal = source.x < 295
    ? smoothStep(287, 295, source.x)
    : source.x > leftCuffRight
      ? 1 - smoothStep(leftCuffRight, leftCuffRight + 8, source.x)
      : 1;
  const leftCuffWeight = cuffVerticalWeight * leftCuffHorizontal;
  const rightCuffLeft = 680 - 35 * smoothStep(710, 730, source.y);
  const rightCuffHorizontal = source.x < rightCuffLeft
    ? smoothStep(rightCuffLeft - 8, rightCuffLeft, source.x)
    : source.x > 730
      ? 1 - smoothStep(730, 738, source.x)
      : 1;
  const rightCuffWeight = cuffVerticalWeight * rightCuffHorizontal;
  const leftCuffMapped = mapCuffPoint(source, greenCuffs.viewerLeft);
  const rightCuffMapped = mapCuffPoint(source, greenCuffs.viewerRight);
  const cuffProtected = blendPoint(
    blendPoint(base, leftCuffMapped, leftCuffWeight),
    rightCuffMapped,
    rightCuffWeight
  );
  const collarWeight = protectedRegionWeight(source, {
    left: 415,
    right: 610,
    top: 255,
    bottom: 340,
    horizontalBlend: 24,
    topBlend: 18,
    bottomBlend: 24,
  });
  return blendPoint(
    cuffProtected,
    point(source.x + 3, source.y - 11),
    collarWeight
  );
}

function blendPoint(from: { x: number; y: number }, to: { x: number; y: number }, weight: number) {
  return point(
    from.x + (to.x - from.x) * weight,
    from.y + (to.y - from.y) * weight
  );
}

function protectedRegionWeight(
  source: { x: number; y: number },
  region: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    horizontalBlend: number;
    topBlend: number;
    bottomBlend: number;
  }
) {
  const horizontal = source.x < region.left
    ? smoothStep(region.left - region.horizontalBlend, region.left, source.x)
    : source.x > region.right
      ? 1 - smoothStep(region.right, region.right + region.horizontalBlend, source.x)
      : 1;
  const vertical = source.y < region.top
    ? smoothStep(region.top - region.topBlend, region.top, source.y)
    : source.y > region.bottom
      ? 1 - smoothStep(region.bottom, region.bottom + region.bottomBlend, source.y)
      : 1;
  return horizontal * vertical;
}

const greenLongSleeveApple: TopWarpConfig = {
  itemId: "forest_green_striped_oversized_long_sleeve",
  destinationPreset: "apple",
  cacheVersion: 18,
  triangles: createDenseDisplacementTriangles({
    left: 240,
    top: 230,
    right: 790,
    bottom: 820,
    columns: 48,
    rows: 54,
    destinationFor: greenAppleDestination,
  }),
};

const TOP_WARP_CONFIGS = new Map<string, TopWarpConfig>([
  [`${graySweaterApple.itemId}:${graySweaterApple.destinationPreset}`, graySweaterApple],
  [`${greenLongSleeveApple.itemId}:${greenLongSleeveApple.destinationPreset}`, greenLongSleeveApple],
]);

export function resolveTopWarpConfig(itemId: string, bodyPreset: BodyPreset) {
  return TOP_WARP_CONFIGS.get(`${itemId}:${bodyPreset}`);
}

import type { OverlayPlacement } from "../../config/overlayPlacements";

export const APPLE_GRAY_SWEATER_CANVAS = { width: 1024, height: 1536 } as const;
export const APPLE_GRAY_SWEATER_WARP_VERSION = 6;

type Point = { x: number; y: number };
type Triangle = readonly [Point, Point, Point];
type MeshTriangle = {
  source: Triangle;
  destination: Triangle;
  clipExpansion?: number;
};

const point = (x: number, y: number): Point => ({ x, y });

function gridTriangles(
  sourceRows: Point[][],
  destinationRows: Point[][],
  finalRowClipExpansion?: number
): MeshTriangle[] {
  const triangles: MeshTriangle[] = [];
  for (let row = 0; row < sourceRows.length - 1; row += 1) {
    for (let column = 0; column < sourceRows[row].length - 1; column += 1) {
      const s00 = sourceRows[row][column];
      const s10 = sourceRows[row][column + 1];
      const s01 = sourceRows[row + 1][column];
      const s11 = sourceRows[row + 1][column + 1];
      const d00 = destinationRows[row][column];
      const d10 = destinationRows[row][column + 1];
      const d01 = destinationRows[row + 1][column];
      const d11 = destinationRows[row + 1][column + 1];
      const clipExpansion = row === sourceRows.length - 2
        ? finalRowClipExpansion
        : undefined;
      triangles.push(
        { source: [s00, s10, s11], destination: [d00, d10, d11], clipExpansion },
        { source: [s00, s11, s01], destination: [d00, d11, d01], clipExpansion }
      );
    }
  }
  return triangles;
}

const torsoSource = [
  [point(400, 250), point(512, 250), point(624, 250)],
  [point(375, 304), point(512, 304), point(650, 304)],
  [point(349, 421), point(512, 421), point(672, 421)],
  [point(386, 665), point(512, 665), point(636, 665)],
  [point(359, 779), point(512, 779), point(660, 779)],
];
const torsoApple = [
  [point(392, 259), point(515, 239), point(638, 259)],
  [point(358, 305), point(515, 305), point(668, 305)],
  [point(328, 430), point(516, 430), point(697, 430)],
  [point(352, 678), point(516, 678), point(675, 678)],
  [point(326, 807), point(519, 807), point(701, 807)],
];

// Viewer-left sleeve (the subject's right). The seam points match the torso mesh.
const rightSleeveSource = [
  [point(350, 270), point(375, 260), point(400, 250)],
  [point(293, 304), point(334, 304), point(375, 304)],
  [point(293, 421), point(321, 421), point(349, 421)],
  [point(293, 600), point(340, 600), point(386, 600)],
  [point(293, 779), point(335, 779), point(380, 779)],
];
const rightSleeveApple = [
  [point(335, 285), point(358, 270), point(392, 259)],
  [point(275, 305), point(315, 305), point(358, 305)],
  [point(270, 430), point(297, 430), point(328, 430)],
  [point(272, 613), point(313, 613), point(352, 613)],
  [point(282, 795), point(319, 795), point(350, 795)],
];

// Viewer-right sleeve (the subject's left). The seam points match the torso mesh.
const leftSleeveSource = [
  [point(624, 250), point(650, 260), point(675, 270)],
  [point(650, 304), point(690, 304), point(739, 304)],
  [point(672, 421), point(704, 421), point(739, 421)],
  [point(636, 600), point(688, 600), point(739, 600)],
  [point(644, 779), point(690, 779), point(739, 779)],
];
const leftSleeveApple = [
  [point(638, 259), point(668, 270), point(707, 285)],
  [point(668, 305), point(717, 305), point(768, 305)],
  [point(697, 430), point(735, 430), point(768, 430)],
  [point(675, 613), point(739, 613), point(784, 613)],
  [point(675, 795), point(726, 795), point(762, 795)],
];

const APPLE_GRAY_SWEATER_MESH: readonly MeshTriangle[] = [
  ...gridTriangles(rightSleeveSource, rightSleeveApple, 2),
  ...gridTriangles(torsoSource, torsoApple),
  ...gridTriangles(leftSleeveSource, leftSleeveApple),
];

type WarpCacheState = {
  version: number;
  entries: Map<string, Promise<HTMLCanvasElement>>;
};

const cacheHost = globalThis as typeof globalThis & {
  __stylifyAppleGraySweaterWarpCache?: WarpCacheState;
};
if (cacheHost.__stylifyAppleGraySweaterWarpCache?.version !== APPLE_GRAY_SWEATER_WARP_VERSION) {
  cacheHost.__stylifyAppleGraySweaterWarpCache = {
    version: APPLE_GRAY_SWEATER_WARP_VERSION,
    entries: new Map(),
  };
}
const warpCache = cacheHost.__stylifyAppleGraySweaterWarpCache.entries;

function placementKey(placement: OverlayPlacement) {
  return [
    placement.translateXPct,
    placement.translateYPct,
    placement.scaleX,
    placement.scaleY,
  ].join(":");
}

function loadImage(sourceUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load sweater overlay: ${sourceUrl}`));
    image.src = sourceUrl;
  });
}

function drawPlacedSource(image: HTMLImageElement, placement: OverlayPlacement) {
  const { width, height } = APPLE_GRAY_SWEATER_CANVAS;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  const translateX = width * placement.translateXPct / 100;
  const translateY = height * placement.translateYPct / 100;
  context.translate(translateX, translateY);
  context.translate(width / 2, 0);
  context.scale(placement.scaleX, placement.scaleY);
  context.translate(-width / 2, 0);
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

function expandedTriangle(triangle: Triangle, amount = 0.8): Triangle {
  const center = triangle.reduce(
    (sum, current) => point(sum.x + current.x / 3, sum.y + current.y / 3),
    point(0, 0)
  );
  return triangle.map((current) => {
    const dx = current.x - center.x;
    const dy = current.y - center.y;
    const length = Math.hypot(dx, dy) || 1;
    return point(current.x + amount * dx / length, current.y + amount * dy / length);
  }) as unknown as Triangle;
}

function affineTransform(source: Triangle, destination: Triangle) {
  const [s0, s1, s2] = source;
  const [d0, d1, d2] = destination;
  const determinant = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
  if (Math.abs(determinant) < 0.0001) throw new Error("Degenerate sweater mesh triangle");
  return {
    a: (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / determinant,
    c: (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / determinant,
    e: (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / determinant,
    b: (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / determinant,
    d: (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / determinant,
    f: (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / determinant,
  };
}

function drawTriangle(context: CanvasRenderingContext2D, sourceCanvas: HTMLCanvasElement, triangle: MeshTriangle) {
  const clip = expandedTriangle(triangle.destination, triangle.clipExpansion ?? 0.8);
  const transform = affineTransform(triangle.source, triangle.destination);
  context.save();
  context.beginPath();
  context.moveTo(clip[0].x, clip[0].y);
  context.lineTo(clip[1].x, clip[1].y);
  context.lineTo(clip[2].x, clip[2].y);
  context.closePath();
  context.clip();
  context.setTransform(transform.a, transform.b, transform.c, transform.d, transform.e, transform.f);
  context.drawImage(sourceCanvas, 0, 0);
  context.restore();
}

function repairViewerLeftCuff(
  context: CanvasRenderingContext2D,
  placedSource: HTMLCanvasElement
) {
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
}

function repairAppleCollar(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement
) {
  const snapshot = document.createElement("canvas");
  snapshot.width = canvas.width;
  snapshot.height = canvas.height;
  const snapshotContext = snapshot.getContext("2d");
  if (!snapshotContext) return;
  snapshotContext.drawImage(canvas, 0, 0);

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
}

function cleanViewerRightCuffSpike(context: CanvasRenderingContext2D) {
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
}

async function createWarpedSweater(sourceUrl: string, sourcePlacement: OverlayPlacement) {
  const image = await loadImage(sourceUrl);
  const placedSource = drawPlacedSource(image, sourcePlacement);
  const canvas = document.createElement("canvas");
  canvas.width = APPLE_GRAY_SWEATER_CANVAS.width;
  canvas.height = APPLE_GRAY_SWEATER_CANVAS.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  APPLE_GRAY_SWEATER_MESH.forEach((triangle) => drawTriangle(context, placedSource, triangle));
  repairViewerLeftCuff(context, placedSource);
  repairAppleCollar(context, canvas);
  cleanViewerRightCuffSpike(context);
  return canvas;
}

export function getAppleGraySweaterWarp(sourceUrl: string, sourcePlacement: OverlayPlacement) {
  const key = `v${APPLE_GRAY_SWEATER_WARP_VERSION}|${sourceUrl}|rectangle>apple|${placementKey(sourcePlacement)}`;
  const cached = warpCache.get(key);
  if (cached) return cached;
  const pending = createWarpedSweater(sourceUrl, sourcePlacement).catch((error) => {
    warpCache.delete(key);
    throw error;
  });
  warpCache.set(key, pending);
  return pending;
}

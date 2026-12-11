import type { OverlayPlacement } from "../../config/overlayPlacements.js";

export const TOP_WARP_CANVAS = { width: 1024, height: 1536 } as const;

export type WarpPoint = { x: number; y: number };
export type WarpTriangle = readonly [WarpPoint, WarpPoint, WarpPoint];
export type TopWarpTriangle = {
  source: WarpTriangle;
  destination: WarpTriangle;
  clipExpansion?: number;
};

export type TopWarpRepair = (
  context: CanvasRenderingContext2D,
  output: HTMLCanvasElement,
  placedSource: HTMLCanvasElement
) => void;

export type TopWarpConfig = {
  itemId: string;
  destinationPreset: "apple";
  cacheVersion: number;
  triangles: readonly TopWarpTriangle[];
  repairs?: readonly TopWarpRepair[];
};

export const warpPoint = (x: number, y: number): WarpPoint => ({ x, y });

export function createGridTriangles(
  sourceRows: WarpPoint[][],
  destinationRows: WarpPoint[][],
  finalRowClipExpansion?: number
) {
  const triangles: TopWarpTriangle[] = [];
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

type DenseDisplacementOptions = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  columns: number;
  rows: number;
  destinationFor: (source: WarpPoint) => WarpPoint;
};

export function createDenseDisplacementTriangles({
  left,
  top,
  right,
  bottom,
  columns,
  rows,
  destinationFor,
}: DenseDisplacementOptions) {
  const sourceRows = Array.from({ length: rows + 1 }, (_, row) => (
    Array.from({ length: columns + 1 }, (_, column) => pointOnGrid(
      left + (right - left) * column / columns,
      top + (bottom - top) * row / rows
    ))
  ));
  const destinationRows = sourceRows.map((row) => row.map(destinationFor));
  return createGridTriangles(sourceRows, destinationRows, 1.2);
}

function pointOnGrid(x: number, y: number) {
  return warpPoint(x, y);
}

type WarpCacheState = {
  versions: Map<string, number>;
  entries: Map<string, Promise<HTMLCanvasElement>>;
};

const cacheHost = globalThis as typeof globalThis & {
  __stylifyTopWarpCache?: WarpCacheState;
};
cacheHost.__stylifyTopWarpCache ??= {
  versions: new Map(),
  entries: new Map(),
};
const warpCache = cacheHost.__stylifyTopWarpCache;

function placementKey(placement: OverlayPlacement) {
  return [
    placement.translateXPct,
    placement.translateYPct,
    placement.scaleX,
    placement.scaleY,
  ].join(":");
}

export function topWarpCacheKey(
  config: TopWarpConfig,
  sourceUrl: string,
  sourcePlacement: OverlayPlacement,
  avatarGenerationId?: number | null,
  avatarUrl = ""
) {
  const configKey = `${config.itemId}>${config.destinationPreset}`;
  const avatarKey = avatarGenerationId == null
    ? `url:${avatarUrl}`
    : `generation:${avatarGenerationId}`;
  return `${configKey}|v${config.cacheVersion}|${avatarKey}|${sourceUrl}|${placementKey(sourcePlacement)}`;
}

function loadImage(sourceUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load top overlay: ${sourceUrl}`));
    image.src = sourceUrl;
  });
}

function drawPlacedSource(image: HTMLImageElement, placement: OverlayPlacement) {
  const { width, height } = TOP_WARP_CANVAS;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.translate(width * placement.translateXPct / 100, height * placement.translateYPct / 100);
  context.translate(width / 2, 0);
  context.scale(placement.scaleX, placement.scaleY);
  context.translate(-width / 2, 0);
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

function expandedTriangle(triangle: WarpTriangle, amount = 0.8): WarpTriangle {
  const center = triangle.reduce(
    (sum, current) => warpPoint(sum.x + current.x / 3, sum.y + current.y / 3),
    warpPoint(0, 0)
  );
  return triangle.map((current) => {
    const dx = current.x - center.x;
    const dy = current.y - center.y;
    const length = Math.hypot(dx, dy) || 1;
    return warpPoint(current.x + amount * dx / length, current.y + amount * dy / length);
  }) as unknown as WarpTriangle;
}

function affineTransform(source: WarpTriangle, destination: WarpTriangle) {
  const [s0, s1, s2] = source;
  const [d0, d1, d2] = destination;
  const determinant = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
  if (Math.abs(determinant) < 0.0001) throw new Error("Degenerate top-warp triangle");
  return {
    a: (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / determinant,
    c: (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / determinant,
    e: (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / determinant,
    b: (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / determinant,
    d: (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / determinant,
    f: (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / determinant,
  };
}

export function drawTriangle(
  context: CanvasRenderingContext2D,
  placedSource: CanvasImageSource,
  triangle: TopWarpTriangle
) {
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
  context.drawImage(placedSource, 0, 0);
  context.restore();
}

async function createWarpedTop(
  config: TopWarpConfig,
  sourceUrl: string,
  sourcePlacement: OverlayPlacement
) {
  const image = await loadImage(sourceUrl);
  const placedSource = drawPlacedSource(image, sourcePlacement);
  const canvas = document.createElement("canvas");
  canvas.width = TOP_WARP_CANVAS.width;
  canvas.height = TOP_WARP_CANVAS.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  config.triangles.forEach((triangle) => drawTriangle(context, placedSource, triangle));
  config.repairs?.forEach((repair) => repair(context, canvas, placedSource));
  return canvas;
}

export function getTopWarp(
  config: TopWarpConfig,
  sourceUrl: string,
  sourcePlacement: OverlayPlacement,
  avatarGenerationId?: number | null,
  avatarUrl = ""
) {
  const configKey = `${config.itemId}>${config.destinationPreset}`;
  if (warpCache.versions.get(configKey) !== config.cacheVersion) {
    for (const key of warpCache.entries.keys()) {
      if (key.startsWith(`${configKey}|`)) warpCache.entries.delete(key);
    }
    warpCache.versions.set(configKey, config.cacheVersion);
  }
  const key = topWarpCacheKey(config, sourceUrl, sourcePlacement, avatarGenerationId, avatarUrl);
  const cached = warpCache.entries.get(key);
  if (cached) return cached;
  const pending = createWarpedTop(config, sourceUrl, sourcePlacement).catch((error) => {
    warpCache.entries.delete(key);
    throw error;
  });
  warpCache.entries.set(key, pending);
  return pending;
}

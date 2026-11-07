import sharp from "sharp";
import { normalizedPoint } from "./avatarGeometryCoordinates";
import type { GarmentAlphaAnalysis } from "../types/garmentGeometry";

type Pixel = Readonly<{ x: number; y: number }>;
type Component = Readonly<{ pixels: Pixel[]; touchesBorder: boolean }>;
const NEIGHBORS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function index(x: number, y: number, width: number) {
  return y * width + x;
}

function components(mask: Uint8Array, width: number, height: number, value: 0 | 1) {
  const visited = new Uint8Array(mask.length);
  const result: Component[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = index(x, y, width);
      if (visited[start] || mask[start] !== value) continue;
      const pixels: Pixel[] = [];
      const queue: Pixel[] = [{ x, y }];
      visited[start] = 1;
      let cursor = 0;
      let touchesBorder = false;
      while (cursor < queue.length) {
        const current = queue[cursor++];
        pixels.push(current);
        touchesBorder ||= current.x === 0 || current.y === 0 || current.x === width - 1 || current.y === height - 1;
        for (const [dx, dy] of NEIGHBORS) {
          const nx = current.x + dx;
          const ny = current.y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = index(nx, ny, width);
          if (!visited[next] && mask[next] === value) {
            visited[next] = 1;
            queue.push({ x: nx, y: ny });
          }
        }
      }
      result.push({ pixels, touchesBorder });
    }
  }
  return result;
}

function bounds(pixels: readonly Pixel[]) {
  return pixels.reduce((result, pixel) => ({
    left: Math.min(result.left, pixel.x),
    top: Math.min(result.top, pixel.y),
    right: Math.max(result.right, pixel.x),
    bottom: Math.max(result.bottom, pixel.y),
  }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
}

function boundary(pixels: readonly Pixel[], mask: Uint8Array, width: number, height: number, expected: 0 | 1) {
  type Edge = Readonly<{ start: Pixel; end: Pixel }>;
  const edges: Edge[] = [];
  const isExpected = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && mask[index(x, y, width)] === expected;
  for (const { x, y } of pixels) {
    if (!isExpected(x, y - 1)) edges.push({ start: { x, y }, end: { x: x + 1, y } });
    if (!isExpected(x + 1, y)) edges.push({ start: { x: x + 1, y }, end: { x: x + 1, y: y + 1 } });
    if (!isExpected(x, y + 1)) edges.push({ start: { x: x + 1, y: y + 1 }, end: { x, y: y + 1 } });
    if (!isExpected(x - 1, y)) edges.push({ start: { x, y: y + 1 }, end: { x, y } });
  }
  const byStart = new Map<string, number[]>();
  edges.forEach((edge, position) => {
    const key = `${edge.start.x}:${edge.start.y}`;
    byStart.set(key, [...(byStart.get(key) ?? []), position]);
  });
  const used = new Uint8Array(edges.length);
  const loops: Pixel[][] = [];
  for (let seed = 0; seed < edges.length; seed += 1) {
    if (used[seed]) continue;
    const loop: Pixel[] = [];
    let current = seed;
    while (!used[current]) {
      used[current] = 1;
      const edge = edges[current];
      loop.push(edge.start);
      const candidates = byStart.get(`${edge.end.x}:${edge.end.y}`) ?? [];
      const next = candidates.find((candidate) => !used[candidate]);
      if (next === undefined) break;
      current = next;
    }
    if (loop.length >= 4) loops.push(loop);
  }
  const signedArea = (loop: readonly Pixel[]) => loop.reduce((sum, point, position) => {
    const next = loop[(position + 1) % loop.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2;
  const edge = loops.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0] ?? [];
  const stride = Math.max(1, Math.floor(edge.length / 256));
  return edge.filter((_, position) => position % stride === 0).map(({ x, y }) => normalizedPoint(x / width, y / height));
}

function representative(pixels: readonly Pixel[], selector: (current: Pixel, best: Pixel) => boolean) {
  return pixels.reduce((best, current) => selector(current, best) ? current : best);
}

export async function analyzeGarmentAlpha(
  imageSource: string | Buffer,
  alphaThreshold = 8
): Promise<GarmentAlphaAnalysis> {
  const metadata = await sharp(imageSource).metadata();
  if (metadata.format !== "png") throw new Error("GARMENT_ASSET_NOT_PNG");
  if (!metadata.hasAlpha) throw new Error("GARMENT_ASSET_MISSING_ALPHA");
  const { data, info } = await sharp(imageSource).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * channels + 3] >= alphaThreshold ? 1 : 0;
  const foreground = components(mask, width, height, 1).sort((a, b) => b.pixels.length - a.pixels.length);
  if (!foreground.length || foreground[0].pixels.length < 64) throw new Error("GARMENT_ALPHA_EMPTY");
  const primary = foreground[0];
  const alphaBounds = bounds(foreground.flatMap((entry) => entry.pixels));
  if (alphaBounds.left === 0 && alphaBounds.top === 0 && alphaBounds.right === width - 1 && alphaBounds.bottom === height - 1) {
    throw new Error("GARMENT_BACKGROUND_NOT_TRANSPARENT");
  }
  const holes = components(mask, width, height, 0)
    .filter((entry) => !entry.touchesBorder && entry.pixels.length >= 16)
    .sort((a, b) => b.pixels.length - a.pixels.length);
  const top = representative(primary.pixels, (a, b) => a.y < b.y || (a.y === b.y && Math.abs(a.x - width / 2) < Math.abs(b.x - width / 2)));
  const bottom = representative(primary.pixels, (a, b) => a.y > b.y || (a.y === b.y && Math.abs(a.x - width / 2) < Math.abs(b.x - width / 2)));
  const viewerLeft = representative(primary.pixels, (a, b) => a.x < b.x);
  const viewerRight = representative(primary.pixels, (a, b) => a.x > b.x);
  const centerlineX = (alphaBounds.left + alphaBounds.right) / 2 / width;
  let mirrored = 0;
  let comparable = 0;
  for (const point of primary.pixels) {
    const mirrorX = Math.round((alphaBounds.left + alphaBounds.right) - point.x);
    if (mirrorX >= 0 && mirrorX < width) {
      comparable += 1;
      mirrored += mask[index(mirrorX, point.y, width)] === 1 ? 1 : 0;
    }
  }
  return {
    width,
    height,
    alphaThreshold,
    alphaBounds,
    externalContour: boundary(primary.pixels, mask, width, height, 1),
    internalOpenings: holes.map((hole) => boundary(hole.pixels, mask, width, height, 0)),
    connectedComponents: foreground.map((entry) => ({ pixelCount: entry.pixels.length, bounds: bounds(entry.pixels) })),
    extrema: {
      top: normalizedPoint(top.x / width, top.y / height),
      bottom: normalizedPoint(bottom.x / width, bottom.y / height),
      viewerLeft: normalizedPoint(viewerLeft.x / width, viewerLeft.y / height),
      viewerRight: normalizedPoint(viewerRight.x / width, viewerRight.y / height),
    },
    centerlineX,
    symmetryScore: comparable ? mirrored / comparable : 0,
  };
}

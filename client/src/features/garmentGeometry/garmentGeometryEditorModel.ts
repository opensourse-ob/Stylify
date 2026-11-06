export type NormalizedPoint = Readonly<{ x: number; y: number }>;
export type NormalizedSegment = Readonly<{
  inner: NormalizedPoint;
  outer: NormalizedPoint;
}>;

export type EditorPointAnchor = Readonly<{
  path: string;
  label: string;
  point: NormalizedPoint;
}>;

export type EditorSegmentAnchor = Readonly<{
  path: string;
  label: string;
  segment: NormalizedSegment;
}>;

export type GarmentGeometryCorrection =
  | Readonly<{ path: string; point: NormalizedPoint }>
  | Readonly<{ path: string; segment: NormalizedSegment }>;

export type RenderedBounds = Readonly<{
  left: number;
  top: number;
  width: number;
  height: number;
}>;

export function clampNormalized(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function pointerToNormalized(
  clientX: number,
  clientY: number,
  bounds: RenderedBounds,
): NormalizedPoint {
  if (bounds.width <= 0 || bounds.height <= 0) return { x: 0, y: 0 };
  return {
    x: clampNormalized((clientX - bounds.left) / bounds.width),
    y: clampNormalized((clientY - bounds.top) / bounds.height),
  };
}

export function createPointCorrection(path: string, point: NormalizedPoint): GarmentGeometryCorrection {
  return { path, point: { x: clampNormalized(point.x), y: clampNormalized(point.y) } };
}

export function createSegmentEndpointCorrection(
  path: string,
  segment: NormalizedSegment,
  endpoint: keyof NormalizedSegment,
  point: NormalizedPoint,
): GarmentGeometryCorrection {
  return {
    path,
    segment: {
      inner: endpoint === "inner" ? { ...point } : { ...segment.inner },
      outer: endpoint === "outer" ? { ...point } : { ...segment.outer },
    },
  };
}

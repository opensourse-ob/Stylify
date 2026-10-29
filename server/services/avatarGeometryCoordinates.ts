import type {
  CompositePoint,
  CssDisplayPoint,
  GarmentSourcePoint,
  NativeAvatarPoint,
  NormalizedPoint,
  WarpDestinationPoint,
} from "../types/avatarGeometry";

type Dimensions = Readonly<{ width: number; height: number }>;

function point<S extends string>(x: number, y: number) {
  return { x, y } as unknown as Readonly<{ x: number; y: number }> & Record<never, S>;
}

export const normalizedPoint = (x: number, y: number) => point(x, y) as NormalizedPoint;
export const nativeAvatarPoint = (x: number, y: number) => point(x, y) as NativeAvatarPoint;
export const garmentSourcePoint = (x: number, y: number) => point(x, y) as GarmentSourcePoint;
export const warpDestinationPoint = (x: number, y: number) => point(x, y) as WarpDestinationPoint;
export const compositePoint = (x: number, y: number) => point(x, y) as CompositePoint;
export const cssDisplayPoint = (x: number, y: number) => point(x, y) as CssDisplayPoint;

export function normalizedToNative(point: NormalizedPoint, image: Dimensions): NativeAvatarPoint {
  return nativeAvatarPoint(point.x * image.width, point.y * image.height);
}

export function nativeToNormalized(point: NativeAvatarPoint, image: Dimensions): NormalizedPoint {
  return normalizedPoint(point.x / image.width, point.y / image.height);
}

export function garmentSourceToWarpDestination(
  point: GarmentSourcePoint,
  source: Dimensions,
  destination: Dimensions
): WarpDestinationPoint {
  return warpDestinationPoint(point.x * destination.width / source.width, point.y * destination.height / source.height);
}

export function warpDestinationToComposite(
  point: WarpDestinationPoint,
  warp: Dimensions
): CompositePoint {
  return compositePoint(point.x * 1024 / warp.width, point.y * 1536 / warp.height);
}

export function compositeToCssDisplay(point: CompositePoint, display: Dimensions): CssDisplayPoint {
  return cssDisplayPoint(point.x * display.width / 1024, point.y * display.height / 1536);
}

export function normalizedToComposite(point: NormalizedPoint): CompositePoint {
  return compositePoint(point.x * 1024, point.y * 1536);
}

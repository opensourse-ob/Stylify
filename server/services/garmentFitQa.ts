import { fitGarment, measureFitRegions, type FittingPlacement, type RegionFitMetrics } from "./topGarmentFitting";
import type { AvatarGeometryProfile } from "../types/avatarGeometry";
import type { GarmentGeometryProfile } from "../types/garmentGeometry";

export function createGarmentFitQaReport(input: Readonly<{
  avatarGeometry: AvatarGeometryProfile;
  avatarGeometryProfileId: string;
  garmentGeometry: GarmentGeometryProfile;
  placement?: FittingPlacement;
  engineVersion: string;
}>) {
  const result = fitGarment(input);
  return {
    productionIntegrated: false as const,
    avatar: {
      generationId: input.avatarGeometry.avatarGenerationId,
      preset: input.avatarGeometry.declaredBodyPreset,
      checksum: input.avatarGeometry.image.sha256,
    },
    garment: {
      itemId: input.garmentGeometry.itemId,
      sourceImagePath: input.garmentGeometry.sourceImagePath,
      checksum: input.garmentGeometry.sourceImageSha256,
      profileVersion: input.garmentGeometry.profileVersion,
      fitIntent: input.garmentGeometry.fitIntent,
    },
    result,
    regionMetrics: (result.status !== "fallback" && result.status !== "identity" && result.triangles.length ? measureFitRegions(result.triangles) : {}) as RegionFitMetrics,
  };
}

import { easeForFitIntent } from "./garmentGeometryDefaults";
import { fitGarment, type FitGarmentResult } from "./topGarmentFitting";
import { validateAvatarGeometryProfile } from "./avatarGeometryValidator";
import type { AvatarGeometryProfileRepository } from "./avatarGeometryRepository";
import type { GarmentGeometryProfileRepository } from "./garmentGeometryRepository";
import type { AvatarBodyPreset } from "../types/avatarGeometry";
import type { GarmentFitIntent } from "../types/garmentGeometry";

const FIT_INTENTS: readonly GarmentFitIntent[] = ["fitted", "regular", "relaxed", "oversized"];

export type AdaptiveTopFitInput = Readonly<{
  itemId: string;
  category: string;
  fitIntent: unknown;
  wearSource: Readonly<{ imagePath: string; sha256: string; width: number; height: number }>;
  avatarGenerationId: number;
  avatarImage: Readonly<{ sha256: string; width: number; height: number }>;
  destinationBodyPreset: AvatarBodyPreset;
}>;

export type AdaptiveTopFitFallbackReason =
  | "UNSUPPORTED_CATEGORY"
  | "UNSUPPORTED_FIT_INTENT"
  | "GARMENT_PROFILE_NOT_FOUND"
  | "AVATAR_GEOMETRY_NOT_FOUND"
  | "AVATAR_GEOMETRY_INVALID"
  | "DESTINATION_PRESET_MISMATCH"
  | "SOLVER_REVIEW_REQUIRED"
  | "SOLVER_REJECTED"
  | "SOLVER_FALLBACK";

export type AdaptiveTopFitResult =
  | Readonly<{ status: "usable"; solverResult: Extract<FitGarmentResult, { status: "identity" | "accepted" }> }>
  | Readonly<{ status: "fallback"; reason: AdaptiveTopFitFallbackReason; triangles: readonly [] }>;

type Dependencies = Readonly<{
  garmentRepository: Pick<GarmentGeometryProfileRepository, "findApprovedWearSourceExact">;
  avatarRepository: Pick<AvatarGeometryProfileRepository, "findValidExact">;
  fit?: typeof fitGarment;
}>;

const fallback = (reason: AdaptiveTopFitFallbackReason): AdaptiveTopFitResult => ({
  status: "fallback",
  reason,
  triangles: [],
});

export async function resolveAdaptiveTopFit(
  input: AdaptiveTopFitInput,
  dependencies: Dependencies
): Promise<AdaptiveTopFitResult> {
  if (input.category !== "top" && input.category !== "tops") return fallback("UNSUPPORTED_CATEGORY");
  if (typeof input.fitIntent !== "string" || !FIT_INTENTS.includes(input.fitIntent as GarmentFitIntent)) {
    return fallback("UNSUPPORTED_FIT_INTENT");
  }
  const garment = await dependencies.garmentRepository.findApprovedWearSourceExact({
    itemId: input.itemId,
    sourceImagePath: input.wearSource.imagePath,
    sourceImageSha256: input.wearSource.sha256,
    sourceWidth: input.wearSource.width,
    sourceHeight: input.wearSource.height,
  });
  if (!garment) return fallback("GARMENT_PROFILE_NOT_FOUND");

  const avatar = await dependencies.avatarRepository.findValidExact(
    input.avatarGenerationId,
    input.avatarImage.sha256
  );
  if (!avatar) return fallback("AVATAR_GEOMETRY_NOT_FOUND");
  const expectedAvatar = {
    width: input.avatarImage.width,
    height: input.avatarImage.height,
    sha256: input.avatarImage.sha256,
  };
  if (!validateAvatarGeometryProfile(avatar.profile, expectedAvatar).valid) {
    return fallback("AVATAR_GEOMETRY_INVALID");
  }
  if (avatar.profile.declaredBodyPreset !== input.destinationBodyPreset) {
    return fallback("DESTINATION_PRESET_MISMATCH");
  }

  const fitIntent = input.fitIntent as GarmentFitIntent;
  const runtimeProfile = {
    ...garment.profile,
    fitIntent,
    ease: easeForFitIntent(fitIntent),
  };
  const solverResult = (dependencies.fit ?? fitGarment)({
    avatarGeometry: avatar.profile,
    avatarGeometryProfileId: avatar.id,
    garmentGeometry: runtimeProfile,
    engineVersion: "adaptive-top-fit-resolver-v1",
  });
  if (solverResult.status === "identity" || solverResult.status === "accepted") {
    return { status: "usable", solverResult };
  }
  if (solverResult.status === "review_required") return fallback("SOLVER_REVIEW_REQUIRED");
  if (solverResult.status === "rejected") return fallback("SOLVER_REJECTED");
  return fallback("SOLVER_FALLBACK");
}

import { CANONICAL_AVATAR_GEOMETRY_FIXTURES } from "./canonicalAvatarGeometryFixtures";
import { validateAvatarGeometryProfile } from "./avatarGeometryValidator";
import type { AvatarGeometryProfileRepository } from "./avatarGeometryRepository";
import type { AvatarBodyPreset, AvatarGeometryProfile } from "../types/avatarGeometry";

export type AvatarGeometryResolveInput = Readonly<{
  avatarGenerationId: number;
  imageSha256: string;
  imageWidth: number;
  imageHeight: number;
  declaredBodyPreset?: AvatarBodyPreset | null;
  allowCanonicalFixture: boolean;
}>;

export type AvatarGeometryResolution =
  | Readonly<{ source: "stored" | "canonical-fixture"; profile: AvatarGeometryProfile }>
  | Readonly<{ source: "none"; profile: null; reason: string }>;

export async function resolveAvatarGeometryProfile(
  input: AvatarGeometryResolveInput,
  repository: Pick<AvatarGeometryProfileRepository, "findValidExact">
): Promise<AvatarGeometryResolution> {
  const expectedImage = {
    width: input.imageWidth,
    height: input.imageHeight,
    sha256: input.imageSha256,
  };
  const stored = await repository.findValidExact(input.avatarGenerationId, input.imageSha256);
  if (stored) {
    const validation = validateAvatarGeometryProfile(stored.profile, expectedImage);
    if (validation.valid) return { source: "stored", profile: stored.profile };
  }
  if (!input.allowCanonicalFixture) {
    return { source: "none", profile: null, reason: "CANONICAL_FALLBACK_DISABLED" };
  }
  const fixture = CANONICAL_AVATAR_GEOMETRY_FIXTURES.find((candidate) => (
    candidate.avatarGenerationId === input.avatarGenerationId &&
    candidate.image.sha256 === input.imageSha256 &&
    candidate.image.width === input.imageWidth &&
    candidate.image.height === input.imageHeight &&
    (!input.declaredBodyPreset || candidate.declaredBodyPreset === input.declaredBodyPreset)
  ));
  if (!fixture) return { source: "none", profile: null, reason: "NO_COMPATIBLE_GEOMETRY" };
  const validation = validateAvatarGeometryProfile(fixture, expectedImage);
  return validation.valid
    ? { source: "canonical-fixture", profile: fixture }
    : { source: "none", profile: null, reason: "CANONICAL_FIXTURE_INVALID" };
}

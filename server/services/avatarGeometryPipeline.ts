import { validateAvatarGeometryProfile } from "./avatarGeometryValidator";
import type {
  AvatarGeometryDeriver,
  AvatarGeometryExtractionInput,
  AvatarGeometryExtractionResult,
  AvatarGeometryExtractor,
  AvatarPoseExtractor,
  AvatarSilhouetteExtractor,
} from "../types/avatarGeometry";

export class ComposedAvatarGeometryExtractor implements AvatarGeometryExtractor {
  constructor(
    readonly name: string,
    readonly version: string,
    private readonly poseExtractor: AvatarPoseExtractor,
    private readonly silhouetteExtractor: AvatarSilhouetteExtractor,
    private readonly deriver: AvatarGeometryDeriver
  ) {}

  async extract(input: AvatarGeometryExtractionInput): Promise<AvatarGeometryExtractionResult> {
    const [pose, silhouette] = await Promise.all([
      this.poseExtractor.extractPose(input),
      this.silhouetteExtractor.extractSilhouette(input),
    ]);
    const profile = this.deriver.derive(input, pose, silhouette);
    const validation = validateAvatarGeometryProfile(profile, {
      width: input.imageWidth,
      height: input.imageHeight,
      sha256: input.imageSha256,
    });
    return { profile: validation.valid ? profile : null, validation };
  }
}

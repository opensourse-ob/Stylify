import type { Pool, PoolClient } from "pg";
import type {
  AvatarGeometryProfile,
  AvatarGeometryValidationResult,
} from "../types/avatarGeometry";

export type StoredAvatarGeometryProfile = Readonly<{
  id: string;
  profile: AvatarGeometryProfile;
}>;

export interface AvatarGeometryProfileRepository {
  findValidExact(avatarGenerationId: number, imageSha256: string): Promise<StoredAvatarGeometryProfile | null>;
  save(profile: AvatarGeometryProfile): Promise<StoredAvatarGeometryProfile>;
}

type GeometryRow = {
  id: string;
  avatar_generation_id: number;
  image_sha256: string;
  image_width: number;
  image_height: number;
  declared_body_preset: AvatarGeometryProfile["declaredBodyPreset"];
  coordinate_system_version: string;
  extractor_name: string;
  extractor_version: string;
  profile_status: AvatarGeometryProfile["status"];
  overall_confidence: number;
  pose_orientation: AvatarGeometryProfile["poseOrientation"];
  landmarks: AvatarGeometryProfile["landmarks"];
  silhouette: AvatarGeometryProfile["silhouette"];
  validation_result: AvatarGeometryValidationResult;
  created_at: Date | string;
  updated_at: Date | string;
};

export function serializeAvatarGeometryProfile(profile: AvatarGeometryProfile) {
  return {
    avatar_generation_id: profile.avatarGenerationId,
    image_sha256: profile.image.sha256,
    image_width: profile.image.width,
    image_height: profile.image.height,
    declared_body_preset: profile.declaredBodyPreset ?? null,
    coordinate_system_version: profile.coordinateSystemVersion,
    extractor_name: profile.extractor.name,
    extractor_version: profile.extractor.version,
    profile_status: profile.status,
    overall_confidence: profile.overallConfidence,
    pose_orientation: profile.poseOrientation,
    landmarks: profile.landmarks,
    silhouette: profile.silhouette,
    validation_result: profile.validation,
  };
}

export function deserializeAvatarGeometryProfile(row: GeometryRow): AvatarGeometryProfile {
  return {
    avatarGenerationId: row.avatar_generation_id,
    image: { width: row.image_width, height: row.image_height, sha256: row.image_sha256 },
    declaredBodyPreset: row.declared_body_preset,
    coordinateSystemVersion: row.coordinate_system_version,
    extractor: { name: row.extractor_name, version: row.extractor_version },
    status: row.profile_status,
    overallConfidence: row.overall_confidence,
    poseOrientation: row.pose_orientation,
    landmarks: row.landmarks,
    silhouette: row.silhouette,
    validation: row.validation_result,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export function createAvatarGeometryProfileRepository(pool: Pool): AvatarGeometryProfileRepository {
  return {
    async findValidExact(avatarGenerationId, imageSha256) {
      const result = await pool.query<GeometryRow>(
        `SELECT * FROM avatar_geometry_profiles
         WHERE avatar_generation_id = $1 AND image_sha256 = $2
           AND profile_status = 'valid'
         ORDER BY created_at DESC LIMIT 1`,
        [avatarGenerationId, imageSha256]
      );
      return result.rows[0]
        ? { id: result.rows[0].id, profile: deserializeAvatarGeometryProfile(result.rows[0]) }
        : null;
    },
    async save(profile) {
      const value = serializeAvatarGeometryProfile(profile);
      const client: PoolClient = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query<GeometryRow>(
          `INSERT INTO avatar_geometry_profiles
           (avatar_generation_id, image_sha256, image_width, image_height,
            declared_body_preset, coordinate_system_version, extractor_name,
            extractor_version, profile_status, overall_confidence,
            pose_orientation, landmarks, silhouette, validation_result)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
           RETURNING *`,
          [
            value.avatar_generation_id, value.image_sha256, value.image_width,
            value.image_height, value.declared_body_preset,
            value.coordinate_system_version, value.extractor_name,
            value.extractor_version, value.profile_status,
            value.overall_confidence, value.pose_orientation,
            value.landmarks, value.silhouette, value.validation_result,
          ]
        );
        await client.query("COMMIT");
        return { id: result.rows[0].id, profile: deserializeAvatarGeometryProfile(result.rows[0]) };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

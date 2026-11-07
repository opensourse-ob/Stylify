import type { Pool, PoolClient } from "pg";
import type { GarmentGeometryProfile } from "../types/garmentGeometry";

export type StoredGarmentGeometryProfile = Readonly<{ id: string; profile: GarmentGeometryProfile }>;

export interface GarmentGeometryProfileRepository {
  findApprovedWearSourceExact(identity: Readonly<{
    itemId: string;
    sourceImagePath: string;
    sourceImageSha256: string;
    sourceWidth: number;
    sourceHeight: number;
  }>): Promise<StoredGarmentGeometryProfile | null>;
  findApprovedExact(identity: Readonly<{
    itemId: string;
    sourceImageSha256: string;
    sourceWidth: number;
    sourceHeight: number;
    sourceAvatarGeometryProfileId: string;
    sourceCoordinateSpaceVersion: string;
    sourcePlacementSignature: string;
    sourceAvatarChecksum?: string | null;
  }>): Promise<StoredGarmentGeometryProfile | null>;
  createDraft(
    profile: GarmentGeometryProfile,
    transactionClient?: Pick<PoolClient, "query">,
  ): Promise<StoredGarmentGeometryProfile>;
  approve(profileId: string, expectedVersion: number, approvedBy: string): Promise<StoredGarmentGeometryProfile>;
}

type GarmentGeometryRow = {
  id: string;
  item_id: string;
  source_image_path: string;
  source_image_sha256: string;
  source_width: number;
  source_height: number;
  source_avatar_geometry_profile_id: string;
  source_body_preset: GarmentGeometryProfile["sourceBodyPreset"];
  source_coordinate_space_version: string;
  source_placement: GarmentGeometryProfile["sourcePlacement"];
  source_placement_signature: string;
  source_avatar_checksum: string | null;
  category: GarmentGeometryProfile["category"];
  fit_intent: GarmentGeometryProfile["fitIntent"];
  texture_sensitivity: GarmentGeometryProfile["textureSensitivity"];
  coordinate_system_version: GarmentGeometryProfile["coordinateSystemVersion"];
  alpha_geometry: GarmentGeometryProfile["alpha"];
  semantic_anchors: GarmentGeometryProfile["anchors"];
  anchor_provenance: GarmentGeometryProfile["anchorProvenance"];
  semantic_regions: GarmentGeometryProfile["regions"];
  ease_allowances: GarmentGeometryProfile["ease"];
  rigidity_weights: GarmentGeometryProfile["rigidity"];
  deformation_limits: GarmentGeometryProfile["deformationLimits"];
  validation_result: GarmentGeometryProfile["validation"];
  profile_status: GarmentGeometryProfile["status"];
  profile_version: number;
  provenance_kind: "human" | "system";
  created_by: string | null;
  created_at: Date | string;
  approved_by: string | null;
  approved_at: Date | string | null;
  supersedes_profile_id: string | null;
};

export function deserializeGarmentGeometryProfile(row: GarmentGeometryRow): GarmentGeometryProfile {
  return {
    itemId: row.item_id,
    sourceImagePath: row.source_image_path,
    sourceImageSha256: row.source_image_sha256,
    sourceDimensions: { width: row.source_width, height: row.source_height },
    sourceAvatarGeometryProfileId: row.source_avatar_geometry_profile_id,
    sourceBodyPreset: row.source_body_preset,
    sourceCoordinateSpaceVersion: row.source_coordinate_space_version,
    sourcePlacement: row.source_placement,
    sourcePlacementSignature: row.source_placement_signature,
    sourceAvatarChecksum: row.source_avatar_checksum,
    category: row.category,
    fitIntent: row.fit_intent,
    textureSensitivity: row.texture_sensitivity,
    coordinateSystemVersion: row.coordinate_system_version,
    alpha: row.alpha_geometry,
    anchors: row.semantic_anchors,
    anchorProvenance: row.anchor_provenance,
    regions: row.semantic_regions,
    ease: row.ease_allowances,
    rigidity: row.rigidity_weights,
    deformationLimits: row.deformation_limits,
    validation: row.validation_result,
    status: row.profile_status,
    profileVersion: row.profile_version,
    provenanceKind: row.provenance_kind,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
    approvedBy: row.approved_by,
    approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : null,
    supersedesProfileId: row.supersedes_profile_id,
  };
}

function values(profile: GarmentGeometryProfile) {
  return [
    profile.itemId, profile.sourceImagePath, profile.sourceImageSha256,
    profile.sourceDimensions.width, profile.sourceDimensions.height,
    profile.sourceAvatarGeometryProfileId, profile.sourceBodyPreset, profile.sourceCoordinateSpaceVersion,
    profile.sourcePlacement, profile.sourcePlacementSignature, profile.sourceAvatarChecksum ?? null,
    profile.category, profile.fitIntent, profile.textureSensitivity, profile.coordinateSystemVersion,
    profile.alpha, profile.anchors, profile.anchorProvenance, profile.regions, profile.ease,
    profile.rigidity, profile.deformationLimits, profile.validation,
    profile.status, profile.profileVersion, profile.provenanceKind ?? "human",
    profile.provenanceKind === "system" ? null : profile.createdBy,
    profile.provenanceKind === "system" ? null : profile.approvedBy ?? null,
    profile.approvedAt ?? null,
    profile.supersedesProfileId ?? null,
  ];
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireHumanUuid(value: string | null | undefined, field: string) {
  if (!value || !UUID_PATTERN.test(value)) throw new Error(`${field}_REQUIRES_AUTHENTICATED_USER_UUID`);
}

export function createGarmentGeometryProfileRepository(pool: Pool): GarmentGeometryProfileRepository {
  return {
    async findApprovedWearSourceExact(identity) {
      const result = await pool.query<GarmentGeometryRow>(
        `SELECT * FROM garment_geometry_profiles
         WHERE item_id = $1 AND source_image_path = $2
           AND source_image_sha256 = $3
           AND source_width = $4 AND source_height = $5
           AND profile_status = 'approved'
         ORDER BY profile_version DESC LIMIT 1`,
        [identity.itemId, identity.sourceImagePath, identity.sourceImageSha256,
          identity.sourceWidth, identity.sourceHeight]
      );
      return result.rows[0]
        ? { id: result.rows[0].id, profile: deserializeGarmentGeometryProfile(result.rows[0]) }
        : null;
    },
    async findApprovedExact(identity) {
      const result = await pool.query<GarmentGeometryRow>(
        `SELECT * FROM garment_geometry_profiles
         WHERE item_id = $1 AND source_image_sha256 = $2
           AND source_width = $3 AND source_height = $4
           AND source_avatar_geometry_profile_id = $5
           AND source_coordinate_space_version = $6
           AND source_placement_signature = $7
           AND source_avatar_checksum IS NOT DISTINCT FROM $8
           AND profile_status = 'approved'
         ORDER BY profile_version DESC LIMIT 1`,
        [identity.itemId, identity.sourceImageSha256, identity.sourceWidth, identity.sourceHeight,
          identity.sourceAvatarGeometryProfileId, identity.sourceCoordinateSpaceVersion,
          identity.sourcePlacementSignature, identity.sourceAvatarChecksum ?? null]
      );
      return result.rows[0] ? { id: result.rows[0].id, profile: deserializeGarmentGeometryProfile(result.rows[0]) } : null;
    },
    async createDraft(profile, transactionClient) {
      if (profile.status === "approved") throw new Error("APPROVED_PROFILE_REQUIRES_APPROVAL_TRANSITION");
      if (profile.provenanceKind === "system") throw new Error("SYSTEM_PROFILE_REQUIRES_SEED_MIGRATION");
      requireHumanUuid(profile.createdBy, "CREATED_BY");
      const result = await (transactionClient ?? pool).query<GarmentGeometryRow>(
        `INSERT INTO garment_geometry_profiles
         (item_id, source_image_path, source_image_sha256, source_width, source_height,
          source_avatar_geometry_profile_id, source_body_preset, source_coordinate_space_version,
          source_placement, source_placement_signature, source_avatar_checksum,
          category, fit_intent, texture_sensitivity, coordinate_system_version, alpha_geometry, semantic_anchors, anchor_provenance,
          semantic_regions, ease_allowances, rigidity_weights, deformation_limits,
          validation_result, profile_status, profile_version, provenance_kind,
          created_by, approved_by, approved_at, supersedes_profile_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30)
         RETURNING *`,
        values(profile)
      );
      return { id: result.rows[0].id, profile: deserializeGarmentGeometryProfile(result.rows[0]) };
    },
    async approve(profileId, expectedVersion, approvedBy) {
      requireHumanUuid(approvedBy, "APPROVED_BY");
      const client: PoolClient = await pool.connect();
      try {
        await client.query("BEGIN");
        const candidate = await client.query<GarmentGeometryRow>(
          `SELECT * FROM garment_geometry_profiles
           WHERE id = $1 AND profile_version = $2 AND profile_status = 'needs_review'
           FOR UPDATE`,
          [profileId, expectedVersion]
        );
        if (!candidate.rows[0]) throw new Error("GARMENT_GEOMETRY_APPROVAL_CONFLICT");
        const supersedes = candidate.rows[0].supersedes_profile_id;
        if (supersedes) {
          const prior = await client.query(
            `UPDATE garment_geometry_profiles
             SET profile_status = 'superseded'
             WHERE id = $1 AND item_id = $2 AND profile_status = 'approved'
             RETURNING id`,
            [supersedes, candidate.rows[0].item_id]
          );
          if (!prior.rows[0]) throw new Error("GARMENT_GEOMETRY_SUPERSEDE_CONFLICT");
        }
        const result = await client.query<GarmentGeometryRow>(
          `UPDATE garment_geometry_profiles
           SET profile_status = 'approved', approved_by = $3, approved_at = now()
           WHERE id = $1 AND profile_version = $2 AND profile_status = 'needs_review'
             AND NOT EXISTS (
               SELECT 1 FROM garment_geometry_profiles approved
               WHERE approved.item_id = garment_geometry_profiles.item_id
                 AND approved.profile_status = 'approved'
                 AND approved.id <> garment_geometry_profiles.id
             )
           RETURNING *`,
          [profileId, expectedVersion, approvedBy]
        );
        if (!result.rows[0]) throw new Error("GARMENT_GEOMETRY_APPROVAL_CONFLICT");
        await client.query("COMMIT");
        return { id: result.rows[0].id, profile: deserializeGarmentGeometryProfile(result.rows[0]) };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

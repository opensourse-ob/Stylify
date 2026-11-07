import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type {
  GarmentGeometryProfile,
  GarmentFitIntent,
} from "../types/garmentGeometry.js";
import { easeForFitIntent } from "./garmentGeometryDefaults.js";
import type { GarmentGeometryProfileRepository } from "./garmentGeometryRepository.js";
import { validateGarmentGeometryProfile } from "./garmentGeometryValidator.js";
import type {
  StagedWearPng,
  StoredWearPng,
  WearPngMetadata,
} from "./wearPngStorage.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CATEGORIES = ["tops", "bottoms", "outerwear", "shoes"] as const;
const FIT_INTENTS = ["fitted", "regular", "relaxed", "oversized"] as const;
const STYLE_TAGS = ["casual", "sport", "classic"] as const;
const PROTECTED_FIELDS = [
  "itemId", "id", "image", "imageUrl", "checksum", "dimensions", "byteSize",
  "status", "version", "profileVersion", "provenance", "provenanceKind",
  "createdBy", "approvedBy", "approvedAt", "sourceImagePath", "sourceImageSha256",
] as const;

type CatalogCategory = typeof CATEGORIES[number];
type StyleTag = typeof STYLE_TAGS[number];

export type ClientEditedGarmentGeometry = Readonly<Pick<
  GarmentGeometryProfile,
  "alpha" | "anchors" | "regions" | "rigidity" | "deformationLimits" | "textureSensitivity"
>>;

export type CreateCatalogGarmentInput = Readonly<{
  ownerUserId: string;
  wearPng: Buffer;
  itemName: string;
  category: CatalogCategory;
  styleTags: readonly StyleTag[];
  zIndex: number;
  universalFit: boolean;
  fitIntent: GarmentFitIntent;
  geometry: ClientEditedGarmentGeometry;
}>;

type TransactionClient = Pick<PoolClient, "query" | "release">;
type Storage = Readonly<{
  stage(bytes: Buffer): Promise<StagedWearPng>;
  finalize(staged: StagedWearPng): Promise<StoredWearPng>;
  removeTemporary(key: string): Promise<boolean>;
  rollbackFinalized(stored: StoredWearPng): Promise<boolean>;
}>;

export type CreateCatalogGarmentResult = Readonly<{
  item: Readonly<{ id: string; imageUrl: string }>;
  source: WearPngMetadata;
  draft: Readonly<{ id: string; version: 1; status: "needs_review" }>;
  reconciliation: "not_required" | "reconciliation_required";
}>;

type Dependencies = Readonly<{
  pool: Pick<Pool, "connect">;
  repository: GarmentGeometryProfileRepository;
  storage: Storage;
  createItemId?: () => string;
  now?: () => string;
}>;

function inputError(code: string): never {
  throw new Error(code);
}

function validateInput(input: CreateCatalogGarmentInput) {
  if (!UUID_PATTERN.test(input.ownerUserId)) inputError("INVALID_OWNER_UUID");
  const name = input.itemName.trim();
  if (!name || name.length > 120) inputError("INVALID_ITEM_NAME");
  if (!CATEGORIES.includes(input.category)) inputError("INVALID_ITEM_CATEGORY");
  if (!FIT_INTENTS.includes(input.fitIntent)) inputError("INVALID_FIT_INTENT");
  if (!Array.isArray(input.styleTags) || input.styleTags.length > STYLE_TAGS.length ||
      input.styleTags.some((tag) => !STYLE_TAGS.includes(tag)) || new Set(input.styleTags).size !== input.styleTags.length) {
    inputError("INVALID_STYLE_TAGS");
  }
  if (!Number.isInteger(input.zIndex) || input.zIndex < -100 || input.zIndex > 100) inputError("INVALID_Z_INDEX");
  if (typeof input.universalFit !== "boolean") inputError("INVALID_UNIVERSAL_FIT");
  for (const field of PROTECTED_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(input, field)) inputError("PROTECTED_FIELD_OVERRIDE");
  }
  return { ...input, itemName: name };
}

function profileCategory(category: CatalogCategory): GarmentGeometryProfile["category"] {
  if (category === "tops") return "top";
  if (category === "bottoms") return "bottom";
  return category;
}

const sourcePlacement = (zIndex: number): GarmentGeometryProfile["sourcePlacement"] => ({
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
  translateXPct: 0,
  translateYPct: 0,
  scaleX: 1,
  scaleY: 1,
  transformOrigin: "center top",
  zIndex,
});

function buildDraft(
  input: ReturnType<typeof validateInput>,
  itemId: string,
  metadata: WearPngMetadata,
  now: string,
): GarmentGeometryProfile {
  const imageUrl = `/api/wear-assets/${metadata.checksum}`;
  const placement = sourcePlacement(input.zIndex);
  const draft: GarmentGeometryProfile = {
    itemId,
    sourceImagePath: imageUrl,
    sourceImageSha256: metadata.checksum,
    sourceDimensions: { width: metadata.width, height: metadata.height },
    sourceAvatarGeometryProfileId: "canonical-avatar-34-rectangle-v1",
    sourceBodyPreset: "rectangle",
    sourceCoordinateSpaceVersion: "avatar-normalized-v1",
    sourcePlacement: placement,
    sourcePlacementSignature: JSON.stringify(placement),
    sourceAvatarChecksum: "461f7a0d982401f1e7290d0b13680aaaa01b4f84e908bc8267a1d121c3b8ac65",
    category: profileCategory(input.category),
    fitIntent: input.fitIntent,
    textureSensitivity: input.geometry.textureSensitivity,
    coordinateSystemVersion: "garment-normalized-v1",
    alpha: { ...input.geometry.alpha, width: metadata.width, height: metadata.height },
    anchors: structuredClone(input.geometry.anchors),
    anchorProvenance: { status: "owner_reviewed", reviewedBy: input.ownerUserId, reviewedAt: now },
    regions: structuredClone(input.geometry.regions),
    ease: easeForFitIntent(input.fitIntent),
    rigidity: structuredClone(input.geometry.rigidity),
    deformationLimits: structuredClone(input.geometry.deformationLimits),
    validation: { valid: false, errors: [], warnings: [] },
    status: "needs_review",
    profileVersion: 1,
    provenanceKind: "human",
    createdBy: input.ownerUserId,
    approvedBy: null,
    approvedAt: null,
    supersedesProfileId: null,
  };
  return { ...draft, validation: validateGarmentGeometryProfile(draft) };
}

export async function createCatalogGarmentWithDraft(
  rawInput: CreateCatalogGarmentInput,
  dependencies: Dependencies,
): Promise<CreateCatalogGarmentResult> {
  const input = validateInput(rawInput);
  const itemId = (dependencies.createItemId ?? (() => `item_${randomUUID().replace(/-/g, "")}`))();
  if (!/^item_[0-9a-f]{32}$/.test(itemId)) inputError("INVALID_SERVER_ITEM_ID");

  let staged: StagedWearPng | null = null;
  let stored: StoredWearPng | null = null;
  let client: TransactionClient | null = null;
  let commitAttempted = false;
  try {
    staged = await dependencies.storage.stage(input.wearPng);
    const imageUrl = `/api/wear-assets/${staged.metadata.checksum}`;
    const draft = buildDraft(input, itemId, staged.metadata, (dependencies.now ?? (() => new Date().toISOString()))());
    if (!draft.validation.valid) inputError("INVALID_GARMENT_GEOMETRY");

    client = await dependencies.pool.connect();
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO items
       (id, name, category, image, style_tags, z_index, universal_fit, fit_intent)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [itemId, input.itemName, input.category, imageUrl, [...input.styleTags],
        input.zIndex, input.universalFit, input.fitIntent],
    );
    const createdDraft = await dependencies.repository.createDraft(draft, client);
    stored = await dependencies.storage.finalize(staged);
    commitAttempted = true;
    try {
      await client.query("COMMIT");
    } catch {
      return {
        item: { id: itemId, imageUrl },
        source: staged.metadata,
        draft: { id: createdDraft.id, version: 1, status: "needs_review" },
        reconciliation: "reconciliation_required",
      };
    }
    return {
      item: { id: itemId, imageUrl },
      source: staged.metadata,
      draft: { id: createdDraft.id, version: 1, status: "needs_review" },
      reconciliation: "not_required",
    };
  } catch (error) {
    if (client && !commitAttempted) await client.query("ROLLBACK").catch(() => {});
    if (stored) await dependencies.storage.rollbackFinalized(stored).catch(() => {});
    if (staged) await dependencies.storage.removeTemporary(staged.temporaryKey).catch(() => {});
    throw error;
  } finally {
    client?.release();
  }
}

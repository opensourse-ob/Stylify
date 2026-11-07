import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Pool, PoolClient } from "pg";
import sharp from "sharp";

import { buildPilotTopGeometryFixtures } from "../services/canonicalGarmentGeometryFixtures.js";
import { createCatalogGarmentWithDraft } from "../services/createCatalogGarmentWorkflow.js";
import { createGarmentGeometryProfileRepository } from "../services/garmentGeometryRepository.js";
import { createWearPngStorage } from "../services/wearPngStorage.js";
import type { GarmentGeometryProfile } from "../types/garmentGeometry.js";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ITEM_ID = `item_${"a".repeat(32)}`;

async function validPng() {
  const width = 1024;
  const height = 1536;
  const pixels = Buffer.alloc(width * height * 4, 100);
  for (let pixel = 0; pixel < width * height; pixel += 1) pixels[pixel * 4 + 3] = pixel % 2 ? 255 : 0;
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

let geometry: Pick<GarmentGeometryProfile, "alpha" | "anchors" | "regions" | "rigidity" | "deformationLimits" | "textureSensitivity">;

test.before(async () => {
  const [fixture] = await buildPilotTopGeometryFixtures(path.resolve(process.cwd(), ".."));
  geometry = {
    alpha: fixture.alpha,
    anchors: fixture.anchors,
    regions: fixture.regions,
    rigidity: fixture.rigidity,
    deformationLimits: fixture.deformationLimits,
    textureSensitivity: fixture.textureSensitivity,
  };
});

function rowFromDraft(values: readonly unknown[]) {
  return {
    id: "draft-1", item_id: values[0], source_image_path: values[1], source_image_sha256: values[2],
    source_width: values[3], source_height: values[4], source_avatar_geometry_profile_id: values[5],
    source_body_preset: values[6], source_coordinate_space_version: values[7], source_placement: values[8],
    source_placement_signature: values[9], source_avatar_checksum: values[10], category: values[11],
    fit_intent: values[12], texture_sensitivity: values[13], coordinate_system_version: values[14],
    alpha_geometry: values[15], semantic_anchors: values[16], anchor_provenance: values[17],
    semantic_regions: values[18], ease_allowances: values[19], rigidity_weights: values[20],
    deformation_limits: values[21], validation_result: values[22], profile_status: values[23],
    profile_version: values[24], provenance_kind: values[25], created_by: values[26], approved_by: values[27],
    approved_at: values[28], supersedes_profile_id: values[29], created_at: "2026-11-06T00:00:00.000Z",
  };
}

type Failure = "item" | "draft" | "commit" | null;
function harness(root: string, failure: Failure = null) {
  const calls: { text: string; values?: readonly unknown[]; client: object }[] = [];
  const client = {
    async query(text: string, values?: readonly unknown[]) {
      calls.push({ text, values, client });
      if (failure === "item" && text.includes("INSERT INTO items")) throw new Error("item failed");
      if (failure === "draft" && text.includes("INSERT INTO garment_geometry_profiles")) throw new Error("draft failed");
      if (failure === "commit" && text === "COMMIT") throw new Error("commit ambiguous");
      if (text.includes("INSERT INTO garment_geometry_profiles")) return { rows: [rowFromDraft(values ?? [])] };
      return { rows: [] };
    },
    release() {},
  } as unknown as PoolClient;
  const pool = {
    async connect() { return client; },
    async query() { throw new Error("pool query must not be used"); },
  } as unknown as Pool;
  return {
    calls,
    client,
    storage: createWearPngStorage(root),
    dependencies: {
      pool,
      repository: createGarmentGeometryProfileRepository(pool),
      storage: createWearPngStorage(root),
      createItemId: () => ITEM_ID,
      now: () => "2026-11-06T00:00:00.000Z",
    },
  };
}

function input(bytes: Buffer) {
  return {
    ownerUserId: OWNER,
    wearPng: bytes,
    itemName: "  New Top  ",
    category: "tops" as const,
    styleTags: ["casual", "classic"] as const,
    zIndex: 2,
    universalFit: true,
    fitIntent: "regular" as const,
    geometry,
  };
}

test("creates item and needs-review draft in one transaction with parameterized SQL", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-workflow-"));
  const h = harness(root);
  const result = await createCatalogGarmentWithDraft(input(await validPng()), h.dependencies);
  assert.equal(result.item.id, ITEM_ID);
  assert.match(result.item.imageUrl, /^\/api\/wear-assets\/[0-9a-f]{64}$/);
  assert.deepEqual(result.draft, { id: "draft-1", version: 1, status: "needs_review" });
  assert.equal(result.reconciliation, "not_required");
  assert.deepEqual(h.calls.map((call) => call.text === "BEGIN" || call.text === "COMMIT" ? call.text : "INSERT"),
    ["BEGIN", "INSERT", "INSERT", "COMMIT"]);
  assert.ok(h.calls.filter((call) => call.text.includes("INSERT")).every((call) => call.client === h.client));
  const itemInsert = h.calls.find((call) => call.text.includes("INSERT INTO items"));
  assert.match(itemInsert?.text ?? "", /VALUES \(\$1,\$2,\$3,\$4,\$5,\$6,\$7,\$8\)/);
  assert.equal(itemInsert?.values?.[1], "New Top");
});

test("invalid and protected input fails before BEGIN and leaves no file", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-workflow-"));
  const h = harness(root);
  await assert.rejects(createCatalogGarmentWithDraft({ ...input(await validPng()), itemName: " " }, h.dependencies), /INVALID_ITEM_NAME/);
  await assert.rejects(createCatalogGarmentWithDraft({ ...input(await validPng()), status: "approved" } as never, h.dependencies), /PROTECTED_FIELD_OVERRIDE/);
  assert.equal(h.calls.length, 0);
  assert.equal(await h.storage.readFinalized("a".repeat(64)), null);
});

for (const failure of ["item", "draft"] as const) {
  test(`${failure} insert failure rolls back and cleans the staged file`, async () => {
    const root = await mkdtemp(path.join(tmpdir(), "stylify-workflow-"));
    const h = harness(root, failure);
    await assert.rejects(createCatalogGarmentWithDraft(input(await validPng()), h.dependencies), new RegExp(`${failure} failed`));
    assert.ok(h.calls.some((call) => call.text === "ROLLBACK"));
  });
}

test("file finalization failure rolls back the database transaction", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-workflow-"));
  const h = harness(root);
  const original = h.dependencies.storage.finalize;
  h.dependencies.storage.finalize = async (staged) => {
    await h.dependencies.storage.removeTemporary(staged.temporaryKey);
    throw new Error("finalize failed");
  };
  await assert.rejects(createCatalogGarmentWithDraft(input(await validPng()), h.dependencies), /finalize failed/);
  assert.ok(h.calls.some((call) => call.text === "ROLLBACK"));
  h.dependencies.storage.finalize = original;
});

test("deduplicated assets survive rollback and commit ambiguity requires reconciliation", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-workflow-"));
  const bytes = await validPng();
  const pre = createWearPngStorage(root);
  const shared = await pre.finalize(await pre.stage(bytes));
  const h = harness(root, "commit");
  const result = await createCatalogGarmentWithDraft(input(bytes), h.dependencies);
  assert.equal(result.reconciliation, "reconciliation_required");
  assert.ok(await readFile(path.join(root, shared.storageKey)));
  assert.ok(!h.calls.some((call) => call.text === "ROLLBACK"));
});

test("rollback cleanup deletes only a newly created finalized asset", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-workflow-"));
  const storage = createWearPngStorage(root);
  const created = await storage.finalize(await storage.stage(await validPng()));
  assert.equal(created.disposition, "created");
  assert.equal(await storage.rollbackFinalized(created), true);
  assert.equal(await storage.readFinalized(created.metadata.checksum), null);
});

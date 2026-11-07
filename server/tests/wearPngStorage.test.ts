import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

import {
  MAX_WEAR_PNG_BYTES,
  createWearPngStorage,
  validateWearPngBytes,
} from "../services/wearPngStorage.js";

const WIDTH = 1024;
const HEIGHT = 1536;

async function rgbaPng(alphaForPixel: (index: number) => number, width = WIDTH, height = HEIGHT) {
  const pixels = Buffer.alloc(width * height * 4, 120);
  for (let pixel = 0; pixel < width * height; pixel += 1) pixels[pixel * 4 + 3] = alphaForPixel(pixel);
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

const validPng = () => rgbaPng((pixel) => pixel % 2 === 0 ? 0 : 255);

test("valid transparent 1024x1536 PNG returns source identity and alpha metadata", async () => {
  const bytes = await validPng();
  const result = await validateWearPngBytes(bytes);
  assert.equal(result.width, WIDTH);
  assert.equal(result.height, HEIGHT);
  assert.equal(result.byteSize, bytes.length);
  assert.match(result.checksum, /^[0-9a-f]{64}$/);
  assert.equal(result.transparentPixelRatio, 0.5);
  assert.equal(result.visiblePixelRatio, 0.5);
});

test("wrong formats and dimensions are rejected", async () => {
  const jpeg = await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 4, background: "transparent" } }).jpeg().toBuffer();
  await assert.rejects(validateWearPngBytes(jpeg), /WEAR_PNG_FORMAT_INVALID/);
  await assert.rejects(validateWearPngBytes(await rgbaPng(() => 0, 100, 100)), /WEAR_PNG_DIMENSIONS_INVALID/);
});

test("insufficient transparency and fully transparent images are rejected", async () => {
  await assert.rejects(validateWearPngBytes(await rgbaPng(() => 255)), /WEAR_PNG_TRANSPARENCY_INSUFFICIENT/);
  await assert.rejects(validateWearPngBytes(await rgbaPng(() => 0)), /WEAR_PNG_VISIBLE_CONTENT_INSUFFICIENT/);
});

test("oversized input is rejected before decoding", async () => {
  await assert.rejects(validateWearPngBytes(Buffer.alloc(MAX_WEAR_PNG_BYTES + 1)), /WEAR_PNG_SIZE_INVALID/);
});

test("stage and finalize use a confined atomic content-addressed path", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-"));
  const storage = createWearPngStorage(root);
  const bytes = await validPng();
  const staged = await storage.stage(bytes);
  assert.match(staged.temporaryKey, /^tmp\/[0-9a-f-]{36}\.png\.part$/);
  const stored = await storage.finalize(staged);
  assert.equal(stored.disposition, "created");
  assert.equal(stored.storageKey, `sha256/${stored.metadata.checksum}/wear.png`);
  assert.deepEqual(await readFile(path.join(root, stored.storageKey)), bytes);
  await assert.rejects(readFile(path.join(root, staged.temporaryKey)), /ENOENT/);
});

test("identical content deduplicates while a conflicting final file is never overwritten", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-"));
  const storage = createWearPngStorage(root);
  const bytes = await validPng();
  const first = await storage.finalize(await storage.stage(bytes));
  assert.equal(first.disposition, "created");
  const repeatedStage = await storage.stage(bytes);
  const second = await storage.finalize(repeatedStage);
  assert.equal(second.disposition, "existing");
  assert.deepEqual(await readFile(path.join(root, first.storageKey)), bytes);
  await assert.rejects(readFile(path.join(root, repeatedStage.temporaryKey)), /ENOENT/);

  await writeFile(path.join(root, first.storageKey), "different");
  const collision = await storage.stage(bytes);
  await assert.rejects(storage.finalize(collision), /WEAR_PNG_FINALIZE_COLLISION/);
  assert.equal((await readFile(path.join(root, first.storageKey), "utf8")), "different");
  await storage.removeTemporary(collision.temporaryKey);
});

test("an unsafe existing final path is never classified as deduplicated", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-"));
  const storage = createWearPngStorage(root);
  const bytes = await validPng();
  const staged = await storage.stage(bytes);
  const checksumDirectory = path.join(root, "sha256", staged.metadata.checksum);
  const external = path.join(await mkdtemp(path.join(tmpdir(), "stylify-external-")), "wear.png");
  await writeFile(external, bytes);
  await mkdir(checksumDirectory);
  await symlink(external, path.join(checksumDirectory, "wear.png"));
  await assert.rejects(storage.finalize(staged), /WEAR_PNG_FINALIZE_COLLISION/);
  await storage.removeTemporary(staged.temporaryKey);
});

test("cleanup is confined and rejects traversal, absolute paths, and symlinked directories", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-"));
  const storage = createWearPngStorage(root);
  const staged = await storage.stage(await validPng());
  await assert.rejects(storage.removeTemporary("../escape"), /INVALID_STORAGE_KEY/);
  await assert.rejects(storage.removeTemporary(path.resolve(root, "tmp/file")), /INVALID_STORAGE_KEY/);
  assert.equal(await storage.removeTemporary(staged.temporaryKey), true);
  assert.equal(await storage.removeTemporary(staged.temporaryKey), false);

  const unsafeRoot = await mkdtemp(path.join(tmpdir(), "stylify-wear-link-"));
  const target = await mkdtemp(path.join(tmpdir(), "stylify-wear-target-"));
  await symlink(target, path.join(unsafeRoot, "tmp"));
  await assert.rejects(createWearPngStorage(unsafeRoot).stage(await validPng()), /UNSAFE_STORAGE_DIRECTORY/);
});

test("finalized cleanup removes only the addressed managed object", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-"));
  const storage = createWearPngStorage(root);
  const stored = await storage.finalize(await storage.stage(await validPng()));
  assert.equal(await storage.rollbackFinalized(stored), true);
  assert.equal(await storage.rollbackFinalized(stored), false);
});

test("rollback of an existing result preserves the shared finalized asset", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-"));
  const storage = createWearPngStorage(root);
  const bytes = await validPng();
  const created = await storage.finalize(await storage.stage(bytes));
  const existing = await storage.finalize(await storage.stage(bytes));
  assert.equal(existing.disposition, "existing");
  assert.equal(await storage.rollbackFinalized(existing), false);
  assert.deepEqual(await readFile(path.join(root, created.storageKey)), bytes);
});

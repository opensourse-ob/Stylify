import assert from "node:assert/strict";
import test from "node:test";

import {
  applyWorkspaceCorrection,
  createCategoryTemplate,
  releaseObjectUrl,
  replaceObjectUrl,
  validatePngFile,
  validatePrototypeDimensions,
} from "../../client/src/features/garmentGeometry/garmentGeometryWorkspaceModel.js";
import {
  analyzeAlphaPixels,
  hasPngSignature,
  validateAlphaCoverage,
  validateWearPng,
  type WearPngInput,
} from "../../client/src/features/garmentGeometry/wearPngValidation.js";

const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const file = (bytes = signature, overrides: Partial<{ name: string; type: string }> = {}) => Object.assign(
  new Blob([bytes], { type: overrides.type ?? "image/png" }),
  { name: overrides.name ?? "garment.png" },
) as WearPngInput;
const rgba = (...alphas: number[]) => {
  const pixels = new Uint8ClampedArray(alphas.length * 4);
  alphas.forEach((alpha, index) => { pixels[index * 4 + 3] = alpha; });
  return pixels;
};
const solidAlphaPixels = (pixelCount: number, alpha: number) => {
  const pixels = new Uint8ClampedArray(pixelCount * 4);
  for (let index = 3; index < pixels.length; index += 4) pixels[index] = alpha;
  return pixels;
};
const dependencies = (alphas: number[], decodeError = false) => ({
  decode: async () => {
    if (decodeError) throw new Error("corrupt");
    return { width: alphas.length, height: 1, pixels: rgba(...alphas) };
  },
  digest: (bytes: ArrayBuffer) => crypto.subtle.digest("SHA-256", bytes),
});

test("category selection returns independent category-specific templates", () => {
  const top = createCategoryTemplate("tops");
  const outerwear = createCategoryTemplate("outerwear");
  const bottom = createCategoryTemplate("bottoms");
  const shoes = createCategoryTemplate("shoes");
  assert.ok(top.pointAnchors.some((anchor) => anchor.path === "neckline.center"));
  assert.ok(outerwear.segmentAnchors.some((anchor) => anchor.path === "cuffs.viewerLeft"));
  assert.ok(bottom.pointAnchors.some((anchor) => anchor.path === "crotch"));
  assert.ok(shoes.segmentAnchors.some((anchor) => anchor.path === "soles.viewerRight"));
  assert.notEqual(top, outerwear);
});

test("non-PNG files are rejected", () => {
  assert.equal(validatePngFile({ name: "garment.jpg", type: "image/jpeg" }), "Select a PNG file.");
  assert.equal(validatePngFile({ name: "garment.png", type: "image/png" }), null);
  assert.equal(validatePngFile({ name: "garment.txt", type: "image/png" }), "Select a PNG file.");
});

test("prototype dimensions require exactly 1024 by 1536", () => {
  assert.equal(validatePrototypeDimensions(1024, 1536), null);
  assert.equal(validatePrototypeDimensions(1024, 1024), "Image must be exactly 1024×1536 pixels.");
});

test("coordinate updates are immutable", () => {
  const template = createCategoryTemplate("tops");
  const before = structuredClone(template);
  const next = applyWorkspaceCorrection(template, {
    path: "shoulders.viewerLeft", point: { x: 0.25, y: 0.2 },
  });
  assert.deepEqual(template, before);
  assert.notEqual(next, template);
  assert.deepEqual(next.pointAnchors.find((anchor) => anchor.path === "shoulders.viewerLeft")?.point,
    { x: 0.25, y: 0.2 });
});

test("replacing and releasing object URLs revokes prior URLs", () => {
  const revoked: string[] = [];
  let created = 0;
  const api = {
    createObjectURL: () => `blob:${++created}`,
    revokeObjectURL: (url: string) => revoked.push(url),
  };
  const first = replaceObjectUrl(null, new Blob(), api);
  const second = replaceObjectUrl(first, new Blob(), api);
  releaseObjectUrl(second, api);
  assert.deepEqual([first, second], ["blob:1", "blob:2"]);
  assert.deepEqual(revoked, ["blob:1", "blob:2"]);
});

test("reset returns a fresh unmodified category template", () => {
  const template = createCategoryTemplate("bottoms");
  const changed = applyWorkspaceCorrection(template, { path: "crotch", point: { x: 0.7, y: 0.7 } });
  const reset = createCategoryTemplate("bottoms");
  assert.notDeepEqual(changed, reset);
  assert.deepEqual(reset, template);
  assert.notEqual(reset, template);
});

test("valid PNG signature is checked from bytes", () => {
  assert.equal(hasPngSignature(signature.buffer), true);
  assert.equal(hasPngSignature(Uint8Array.from([0, 80, 78, 71, 13, 10, 26, 10]).buffer), false);
});

test("false extension, MIME, and signature are rejected", async () => {
  assert.equal((await validateWearPng(file(signature, { name: "garment.jpg" }), dependencies([0, 255]))).status, "invalid");
  assert.equal((await validateWearPng(file(signature, { type: "image/jpeg" }), dependencies([0, 255]))).status, "invalid");
  assert.equal((await validateWearPng(file(Uint8Array.from([1, 2, 3])), dependencies([0, 255]))).error,
    "File does not contain a valid PNG signature.");
});

test("fully opaque and fully transparent decoded images are rejected", async () => {
  const opaque = await validateWearPng(file(), {
    ...dependencies([255]), decode: async () => ({ width: 1024, height: 1536, pixels: solidAlphaPixels(1024 * 1536, 255) }),
  });
  const transparent = await validateWearPng(file(), {
    ...dependencies([0]), decode: async () => ({ width: 1024, height: 1536, pixels: solidAlphaPixels(1024 * 1536, 0) }),
  });
  assert.equal(opaque.error, "Transparent background coverage must be at least 5%.");
  assert.equal(transparent.error, "Visible garment coverage must be at least 1%.");
});

test("mixed alpha is accepted with deterministic checksum metadata", async () => {
  const pixels = solidAlphaPixels(1024 * 1536, 0);
  for (let index = 3; index < pixels.length / 2; index += 4) pixels[index] = 255;
  const deps = { ...dependencies([0, 255]), decode: async () => ({ width: 1024, height: 1536, pixels }) };
  const first = await validateWearPng(file(), deps);
  const second = await validateWearPng(file(), deps);
  assert.equal(first.status, "valid");
  assert.deepEqual(first, second);
  if (first.status === "valid") {
    assert.match(first.metadata.sha256, /^[0-9a-f]{64}$/);
    assert.equal(first.metadata.visiblePixelCount, 1024 * 1536 / 2);
    assert.equal(first.metadata.transparentPixelCount, 1024 * 1536 / 2);
    assert.equal(first.metadata.visiblePixelRatio, 0.5);
    assert.equal(first.metadata.transparentPixelRatio, 0.5);
  }
});

test("one transparent pixel and just below five percent transparency fail", () => {
  const oneTransparent = solidAlphaPixels(100, 255);
  oneTransparent[3] = 0;
  assert.equal(validateAlphaCoverage(analyzeAlphaPixels(oneTransparent)),
    "Transparent background coverage must be at least 5%.");

  const belowBoundary = solidAlphaPixels(100, 255);
  for (let index = 0; index < 4; index += 1) belowBoundary[index * 4 + 3] = 0;
  assert.equal(validateAlphaCoverage(analyzeAlphaPixels(belowBoundary)),
    "Transparent background coverage must be at least 5%.");
});

test("exactly five percent transparency passes the alpha thresholds", () => {
  const boundary = solidAlphaPixels(100, 255);
  for (let index = 0; index < 5; index += 1) boundary[index * 4 + 3] = 0;
  const result = analyzeAlphaPixels(boundary);
  assert.equal(result.transparentPixelRatio, 0.05);
  assert.equal(validateAlphaCoverage(result), null);
});

test("corrupted image decode fails safely", async () => {
  const result = await validateWearPng(file(), dependencies([0, 255], true));
  assert.equal(result.status, "invalid");
  assert.equal(result.error, "PNG could not be decoded.");
});

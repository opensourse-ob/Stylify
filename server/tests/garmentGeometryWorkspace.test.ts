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

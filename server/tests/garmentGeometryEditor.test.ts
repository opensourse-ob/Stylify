import assert from "node:assert/strict";
import test from "node:test";

import {
  clampNormalized,
  createPointCorrection,
  createSegmentEndpointCorrection,
  pointerToNormalized,
} from "../../client/src/features/garmentGeometry/garmentGeometryEditorModel.js";

test("pointer coordinates convert through the rendered image bounds", () => {
  assert.deepEqual(pointerToNormalized(250, 300, {
    left: 50, top: 100, width: 400, height: 400,
  }), { x: 0.5, y: 0.5 });
});

test("normalized coordinates clamp to the unit interval", () => {
  assert.equal(clampNormalized(-0.2), 0);
  assert.equal(clampNormalized(0.4), 0.4);
  assert.equal(clampNormalized(1.2), 1);
  assert.deepEqual(pointerToNormalized(0, 800, {
    left: 100, top: 100, width: 400, height: 400,
  }), { x: 0, y: 1 });
});

test("point correction emits a copied clamped point", () => {
  const point = { x: 1.2, y: 0.25 };
  assert.deepEqual(createPointCorrection("shoulders.viewerLeft", point), {
    path: "shoulders.viewerLeft", point: { x: 1, y: 0.25 },
  });
  assert.deepEqual(point, { x: 1.2, y: 0.25 });
});

test("segment endpoint correction replaces only the selected endpoint", () => {
  const segment = { inner: { x: 0.2, y: 0.3 }, outer: { x: 0.4, y: 0.5 } };
  assert.deepEqual(createSegmentEndpointCorrection(
    "cuffOpenings.viewerLeft", segment, "outer", { x: 0.7, y: 0.8 },
  ), {
    path: "cuffOpenings.viewerLeft",
    segment: { inner: { x: 0.2, y: 0.3 }, outer: { x: 0.7, y: 0.8 } },
  });
});

test("correction helpers do not mutate review inputs", () => {
  const segment = { inner: { x: 0.2, y: 0.3 }, outer: { x: 0.4, y: 0.5 } };
  const before = structuredClone(segment);
  createSegmentEndpointCorrection("cuffOpenings.viewerLeft", segment, "inner", { x: 0.1, y: 0.9 });
  assert.deepEqual(segment, before);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  compositePoint,
  compositeToCssDisplay,
  garmentSourcePoint,
  garmentSourceToWarpDestination,
  nativeAvatarPoint,
  nativeToNormalized,
  normalizedPoint,
  normalizedToComposite,
  normalizedToNative,
  warpDestinationToComposite,
} from "../services/avatarGeometryCoordinates";
import { CANONICAL_AVATAR_GEOMETRY_FIXTURES } from "../services/canonicalAvatarGeometryFixtures";
import { validateAvatarGeometryProfile } from "../services/avatarGeometryValidator";
import { resolveAvatarGeometryProfile } from "../services/avatarGeometryResolver";
import {
  deserializeAvatarGeometryProfile,
  serializeAvatarGeometryProfile,
} from "../services/avatarGeometryRepository";
import type { AvatarGeometryProfile } from "../types/avatarGeometry";

const rectangle = CANONICAL_AVATAR_GEOMETRY_FIXTURES[0];
const apple = CANONICAL_AVATAR_GEOMETRY_FIXTURES[1];
const clone = <T>(value: T): T => structuredClone(value);

test("coordinate conversions keep each coordinate space explicit", () => {
  assert.deepEqual(normalizedToNative(normalizedPoint(0.5, 0.25), { width: 1024, height: 1536 }), nativeAvatarPoint(512, 384));
  assert.deepEqual(nativeToNormalized(nativeAvatarPoint(512, 384), { width: 1024, height: 1536 }), normalizedPoint(0.5, 0.25));
  const warp = garmentSourceToWarpDestination(garmentSourcePoint(256, 384), { width: 512, height: 768 }, { width: 1024, height: 1536 });
  assert.deepEqual(warpDestinationToComposite(warp, { width: 1024, height: 1536 }), compositePoint(512, 768));
  assert.deepEqual(normalizedToComposite(normalizedPoint(0.5, 0.5)), compositePoint(512, 768));
  assert.deepEqual(compositeToCssDisplay(compositePoint(512, 768), { width: 360, height: 640 }), { x: 180, y: 320 });
});

test("approved avatar-34 and avatar-36 fixtures validate through the general model", () => {
  for (const fixture of [rectangle, apple]) {
    const result = validateAvatarGeometryProfile(fixture, fixture.image);
    assert.equal(result.valid, true, JSON.stringify(result.errors));
  }
});

test("validation rejects checksum mismatch", () => {
  const result = validateAvatarGeometryProfile(rectangle, { ...rectangle.image, sha256: "0".repeat(64) });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(({ code }) => code === "IMAGE_IDENTITY_MISMATCH"));
});

test("validation rejects incorrect viewer-left/viewer-right ordering", () => {
  const profile = clone(rectangle) as any;
  [profile.landmarks.shoulders.viewerLeft, profile.landmarks.shoulders.viewerRight] =
    [profile.landmarks.shoulders.viewerRight, profile.landmarks.shoulders.viewerLeft];
  const result = validateAvatarGeometryProfile(profile);
  assert.ok(result.errors.some(({ code }) => code === "INVALID_LEFT_RIGHT_ORDER"));
});

test("validation rejects implausible limb chains", () => {
  const profile = clone(rectangle) as any;
  profile.landmarks.elbows.viewerRight.point.y = profile.landmarks.shoulders.viewerRight.point.y - 0.01;
  const result = validateAvatarGeometryProfile(profile);
  assert.ok(result.errors.some(({ code }) => code === "IMPLAUSIBLE_LIMB_CHAIN"));
});

test("validation rejects zero-width wrist segments", () => {
  const profile = clone(rectangle) as any;
  profile.landmarks.handStartBoundaries.viewerLeft.outer =
    profile.landmarks.handStartBoundaries.viewerLeft.inner;
  const result = validateAvatarGeometryProfile(profile);
  assert.ok(result.errors.some(({ code }) => code === "ZERO_WIDTH_SEGMENT"));
});

test("validation rejects excessive pose and silhouette disagreement", () => {
  const profile = clone(rectangle) as any;
  profile.silhouette.points = profile.silhouette.points.map(({ x, y }: { x: number; y: number }) => ({
    x: Math.min(1, x * 0.1 + 0.89),
    y: y * 0.1,
  }));
  const result = validateAvatarGeometryProfile(profile);
  assert.ok(result.errors.some(({ code }) => code === "POSE_SILHOUETTE_MISMATCH"));
});

test("exact stored generation and checksum have resolver priority", async () => {
  const stored = { ...rectangle, extractor: { name: "test", version: "2" } } as AvatarGeometryProfile;
  const result = await resolveAvatarGeometryProfile({
    avatarGenerationId: 34, imageSha256: rectangle.image.sha256,
    imageWidth: 1024, imageHeight: 1536, declaredBodyPreset: "rectangle",
    allowCanonicalFixture: true,
  }, { findValidExact: async () => ({ id: "stored", profile: stored }) });
  assert.equal(result.source, "stored");
  assert.equal(result.profile?.extractor.name, "test");
});

test("canonical fallback requires explicit permission and exact compatibility", async () => {
  const repository = { findValidExact: async () => null };
  const allowed = await resolveAvatarGeometryProfile({
    avatarGenerationId: 36, imageSha256: apple.image.sha256,
    imageWidth: 1024, imageHeight: 1536, declaredBodyPreset: "apple",
    allowCanonicalFixture: true,
  }, repository);
  assert.equal(allowed.source, "canonical-fixture");
  const disabled = await resolveAvatarGeometryProfile({
    avatarGenerationId: 36, imageSha256: apple.image.sha256,
    imageWidth: 1024, imageHeight: 1536, declaredBodyPreset: "apple",
    allowCanonicalFixture: false,
  }, repository);
  assert.equal(disabled.source, "none");
});

test("resolver refuses to reuse the Apple fixture for an unrelated generation", async () => {
  const result = await resolveAvatarGeometryProfile({
    avatarGenerationId: 99, imageSha256: apple.image.sha256,
    imageWidth: 1024, imageHeight: 1536, declaredBodyPreset: "apple",
    allowCanonicalFixture: true,
  }, { findValidExact: async () => null });
  assert.deepEqual(result, { source: "none", profile: null, reason: "NO_COMPATIBLE_GEOMETRY" });
});

test("persistence serialization round-trips a profile", () => {
  const serialized = serializeAvatarGeometryProfile(rectangle);
  const restored = deserializeAvatarGeometryProfile({
    id: "fixture",
    ...serialized,
    created_at: "2026-10-29T00:00:00.000Z",
    updated_at: "2026-10-29T00:00:00.000Z",
  });
  assert.deepEqual(restored, {
    ...rectangle,
    declaredBodyPreset: rectangle.declaredBodyPreset ?? null,
    createdAt: "2026-10-29T00:00:00.000Z",
    updatedAt: "2026-10-29T00:00:00.000Z",
  });
});

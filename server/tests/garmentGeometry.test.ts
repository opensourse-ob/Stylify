import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";
import { analyzeGarmentAlpha } from "../services/garmentAlphaAnalyzer";
import { proposeGarmentGeometry } from "../services/garmentGeometryProposal";
import {
  applyGarmentGeometryCorrections,
  approveGarmentGeometryProfile,
  createSupersedingGarmentGeometryProfile,
  serializeGarmentAnchorCorrections,
} from "../services/garmentGeometryReview";
import { easeForFitIntent } from "../services/garmentGeometryDefaults";
import {
  CANONICAL_REGISTRATION_GATES,
  createAffineRegistrationField,
  registerCanonicalAvatarGeometry,
  type CanonicalRegistrationMeasurement,
} from "../services/avatarCanonicalRegistration";
import { CANONICAL_AVATAR_GEOMETRY_FIXTURES } from "../services/canonicalAvatarGeometryFixtures";
import { buildPilotTopGeometryFixtures } from "../services/canonicalGarmentGeometryFixtures";
import {
  classifyFitGates,
  evaluateFitAcceptance,
  fitGarment,
} from "../services/topGarmentFitting";
import { normalizedPoint } from "../services/avatarGeometryCoordinates";
import { createGarmentGeometryReviewDocument } from "../services/garmentGeometryReviewDocument";
import { createGarmentFitQaReport } from "../services/garmentFitQa";
import { resolveAdaptiveTopFit } from "../services/adaptiveTopFitResolver";

const repositoryRoot = path.resolve(process.cwd(), "..");
const sourcePlacement = {
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
  translateXPct: 0, translateYPct: 0, scaleX: 1, scaleY: 1,
  transformOrigin: "center top", zIndex: 2,
} as const;
const proposalSource = {
  sourceAvatarGeometryProfileId: "canonical-avatar-34-rectangle-v1",
  sourceBodyPreset: "rectangle" as const,
  sourceCoordinateSpaceVersion: "avatar-normalized-v1",
  sourcePlacement,
  sourcePlacementSignature: JSON.stringify(sourcePlacement),
  sourceAvatarChecksum: CANONICAL_AVATAR_GEOMETRY_FIXTURES[0].image.sha256,
};
const avatarProfileId = (avatar: (typeof CANONICAL_AVATAR_GEOMETRY_FIXTURES)[number]) =>
  avatar.declaredBodyPreset === "rectangle"
    ? "canonical-avatar-34-rectangle-v1"
    : "canonical-avatar-36-apple-v1";

const acceptedMetrics = {
  maxDisplacement: 1, minAreaRatio: 0.9, maxAreaRatio: 1.1,
  minLocalScale: 0.9, maxLocalScale: 1.1,
  minLocalScaleX: 0.9, maxLocalScaleX: 1.1,
  minLocalScaleY: 0.9, maxLocalScaleY: 1.1,
  maxShear: 0.05, foldovers: 0,
};

async function adaptiveResolverFixture() {
  const [garment] = await buildPilotTopGeometryFixtures(repositoryRoot);
  const rectangle = CANONICAL_AVATAR_GEOMETRY_FIXTURES[0];
  const apple = CANONICAL_AVATAR_GEOMETRY_FIXTURES[1];
  const input = {
    itemId: garment.itemId,
    category: "top",
    fitIntent: "regular",
    wearSource: {
      imagePath: garment.sourceImagePath,
      sha256: garment.sourceImageSha256,
      width: garment.sourceDimensions.width,
      height: garment.sourceDimensions.height,
    },
    avatarGenerationId: rectangle.avatarGenerationId,
    avatarImage: rectangle.image,
    destinationBodyPreset: "rectangle" as const,
  };
  const garmentRepository = {
    findApprovedWearSourceExact: async (identity: typeof input.wearSource & { itemId: string; sourceImagePath: string; sourceImageSha256: string; sourceWidth: number; sourceHeight: number }) => (
      identity.itemId === garment.itemId &&
      identity.sourceImagePath === garment.sourceImagePath &&
      identity.sourceImageSha256 === garment.sourceImageSha256 &&
      identity.sourceWidth === garment.sourceDimensions.width &&
      identity.sourceHeight === garment.sourceDimensions.height
        ? { id: "garment-profile", profile: garment }
        : null
    ),
  };
  const avatarRepository = {
    findValidExact: async (generationId: number, checksum: string) => {
      const profile = [rectangle, apple].find((candidate) => (
        candidate.avatarGenerationId === generationId && candidate.image.sha256 === checksum
      ));
      return profile ? { id: avatarProfileId(profile), profile } : null;
    },
  };
  return { garment, rectangle, apple, input, garmentRepository, avatarRepository };
}

async function writeSyntheticGarment(filePath: string, opaqueBackground = false) {
  const width = 64;
  const height = 96;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const garment = x >= 8 && x <= 55 && y >= 10 && y <= 84;
      const necklineHole = x >= 27 && x <= 36 && y >= 18 && y <= 29;
      data[offset] = 50;
      data[offset + 1] = 100;
      data[offset + 2] = 75;
      data[offset + 3] = opaqueBackground || (garment && !necklineHole) ? 255 : 0;
    }
  }
  await sharp(data, { raw: { width, height, channels: 4 } }).png().toFile(filePath);
}

test("alpha analyzer extracts bounds, contour, components and an internal opening", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "stylify-garment-alpha-"));
  try {
    const imagePath = path.join(directory, "top.png");
    await writeSyntheticGarment(imagePath);
    const analysis = await analyzeGarmentAlpha(imagePath);
    assert.deepEqual(analysis.alphaBounds, { left: 8, top: 10, right: 55, bottom: 84 });
    assert.ok(analysis.externalContour.length >= 8);
    assert.equal(analysis.internalOpenings.length, 1);
    assert.equal(analysis.connectedComponents.length, 1);
    assert.ok(analysis.symmetryScore > 0.95);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("asset contract rejects a PNG without transparent exterior", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "stylify-garment-invalid-"));
  try {
    const imagePath = path.join(directory, "opaque.png");
    await writeSyntheticGarment(imagePath, true);
    await assert.rejects(() => analyzeGarmentAlpha(imagePath), /GARMENT_BACKGROUND_NOT_TRANSPARENT/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("top proposal remains review-required and identifies the neckline candidate", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "stylify-garment-proposal-"));
  try {
    const imagePath = path.join(directory, "top.png");
    await writeSyntheticGarment(imagePath);
    const proposal = await proposeGarmentGeometry({
      itemId: "synthetic_top",
      sourceImagePath: "/images/tops/synthetic.png",
      sourceFilePath: imagePath,
      sourceImageSha256: "a".repeat(64),
      category: "top",
      fitIntent: "regular",
      createdBy: "owner",
      ...proposalSource,
    });
    assert.equal(proposal.status, "needs_review");
    assert.ok(proposal.anchors.necklineInnerContour.length >= 4);
    assert.ok(proposal.anchors.cuffOpenings.viewerLeft.inner.x < proposal.anchors.cuffOpenings.viewerRight.inner.x);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("manual anchor corrections serialize, approve and then become immutable", async () => {
  const [gray] = await buildPilotTopGeometryFixtures(repositoryRoot);
  const next = createSupersedingGarmentGeometryProfile(gray, "profile-v1", "owner-2");
  const correction = [{ path: "necklineCenter", point: normalizedPoint(0.5, 0.2) }] as const;
  assert.deepEqual(JSON.parse(serializeGarmentAnchorCorrections(correction)), correction);
  const corrected = applyGarmentGeometryCorrections(next, correction);
  const approved = approveGarmentGeometryProfile(corrected, "owner-approver", "2026-10-30T00:00:00.000Z");
  assert.equal(approved.profileVersion, 2);
  assert.equal(approved.status, "approved");
  assert.throws(() => applyGarmentGeometryCorrections(approved, correction), /APPROVED_PROFILE_IMMUTABLE/);
});

test("an open neckline connected to exterior transparency is not misclassified as an enclosed hole", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "stylify-open-neckline-"));
  try {
    const imagePath = path.join(directory, "open-neckline.png");
    const width = 64; const height = 96; const data = Buffer.alloc(width * height * 4);
    for (let y = 10; y <= 84; y += 1) for (let x = 8; x <= 55; x += 1) {
      const openNeckline = y <= 30 && x >= 27 && x <= 36;
      data[(y * width + x) * 4 + 3] = openNeckline ? 0 : 255;
    }
    await sharp(data, { raw: { width, height, channels: 4 } }).png().toFile(imagePath);
    const analysis = await analyzeGarmentAlpha(imagePath);
    assert.equal(analysis.internalOpenings.length, 0);
    const proposal = await proposeGarmentGeometry({
      itemId: "open_neckline_top", sourceImagePath: "/images/tops/open.png", sourceFilePath: imagePath,
      sourceImageSha256: "d".repeat(64), category: "top", fitIntent: "regular", createdBy: "owner", ...proposalSource,
    });
    assert.equal(proposal.status, "needs_review");
    assert.equal(proposal.anchorProvenance.status, "automatic_proposal");
    assert.ok(proposal.validation.warnings.some((issue) => issue.code === "NECKLINE_REQUIRES_REVIEW"));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("owner review document exposes geometry overlays and normalized correction contract", async () => {
  const [approved] = await buildPilotTopGeometryFixtures(repositoryRoot);
  const draft = createSupersedingGarmentGeometryProfile(approved, "profile-v1", "owner-2");
  const document = createGarmentGeometryReviewDocument(draft);
  assert.equal(document.correctionFormat.coordinateSpace, "garment-normalized-v1");
  assert.ok(document.overlays.externalContour.length >= 8);
  assert.ok(document.allowedActions.includes("correct_segment"));
  assert.throws(() => createGarmentGeometryReviewDocument(approved), /GARMENT_PROFILE_NOT_EDITABLE/);
});

const acceptedMeasurements: CanonicalRegistrationMeasurement = {
  silhouetteIoU: 0.985,
  centerlineShift: 0.006,
  shoulderWidthDifference: 0.02,
  waistWidthDifference: 0.025,
  hipWidthDifference: 0.025,
  wristDisplacement: 0.012,
  ankleDisplacement: 0.01,
  maxRegistrationDisplacement: 0.025,
  minLocalScale: 0.94,
  maxLocalScale: 1.06,
  maxLocalShear: 0.05,
  minJacobian: 0.9,
  maxJacobian: 1.12,
};

test("canonical registration transfers a small validated deviation", () => {
  const canonical = CANONICAL_AVATAR_GEOMETRY_FIXTURES[0];
  const result = registerCanonicalAvatarGeometry({
    canonical,
    avatarGenerationId: 101,
    imageSha256: "b".repeat(64),
    field: createAffineRegistrationField({ scaleX: 1.01, scaleY: 1.005, translateX: -0.004, translateY: 0.002 }),
    measurements: acceptedMeasurements,
  });
  assert.equal(result.status, "geometry_ready");
  assert.equal(result.profile?.avatarGenerationId, 101);
  assert.equal(result.profile?.image.sha256, "b".repeat(64));
});

test("canonical registration rejects excessive deviation and foldover", () => {
  const canonical = CANONICAL_AVATAR_GEOMETRY_FIXTURES[0];
  const result = registerCanonicalAvatarGeometry({
    canonical,
    avatarGenerationId: 102,
    imageSha256: "c".repeat(64),
    field: createAffineRegistrationField({ scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 }),
    measurements: {
      ...acceptedMeasurements,
      silhouetteIoU: 0.7,
      minJacobian: -0.1,
      maxRegistrationDisplacement: CANONICAL_REGISTRATION_GATES.maxRegistrationDisplacement * 3,
    },
  });
  assert.equal(result.status, "geometry_failed");
  assert.equal(result.profile, null);
  assert.ok(result.errors.includes("SILHOUETTE_IOU"));
  assert.ok(result.errors.includes("JACOBIAN"));
});

test("fit intent increases ease monotonically without destination-preset coordinates", () => {
  const fitted = easeForFitIntent("fitted");
  const regular = easeForFitIntent("regular");
  const relaxed = easeForFitIntent("relaxed");
  const oversized = easeForFitIntent("oversized");
  assert.ok(fitted.chest < regular.chest && regular.chest < relaxed.chest && relaxed.chest < oversized.chest);
  assert.ok(fitted.sleeve < regular.sleeve && regular.sleeve < relaxed.sleeve && relaxed.sleeve < oversized.sleeve);
});

test("source-profile identity mapping bypasses warp with exact metrics and placement", async () => {
  const garments = await buildPilotTopGeometryFixtures(repositoryRoot);
  for (const garment of garments) {
    const avatar = CANONICAL_AVATAR_GEOMETRY_FIXTURES[0];
    const result = fitGarment({ avatarGeometry: avatar, avatarGeometryProfileId: avatarProfileId(avatar), garmentGeometry: garment, engineVersion: "isolated-pilot-2" });
    assert.equal(result.status, "identity");
    if (result.status !== "identity") continue;
    assert.equal(result.triangles.length, 0);
    assert.deepEqual(result.sourcePlacement, garment.sourcePlacement);
    assert.deepEqual(result.metrics, { maxDisplacement: 0, minAreaRatio: 1, maxAreaRatio: 1, minLocalScale: 1, maxLocalScale: 1, minLocalScaleX: 1, maxLocalScaleX: 1, minLocalScaleY: 1, maxLocalScaleY: 1, maxShear: 0, foldovers: 0 });
  }
});

test("non-identity result is rejected when shear, scale, or area gates fail", async () => {
  const [gray] = await buildPilotTopGeometryFixtures(repositoryRoot);
  const base = { maxDisplacement: 10, minAreaRatio: 1, maxAreaRatio: 1, minLocalScale: 1, maxLocalScale: 1, minLocalScaleX: 1, maxLocalScaleX: 1, minLocalScaleY: 1, maxLocalScaleY: 1, maxShear: 0, foldovers: 0 };
  assert.ok(evaluateFitAcceptance({ ...base, maxShear: 0.251 }, gray).includes("MAX_SHEAR"));
  assert.ok(evaluateFitAcceptance({ ...base, maxLocalScale: 1.301 }, gray).includes("MAX_LOCAL_SCALE"));
  assert.ok(evaluateFitAcceptance({ ...base, minLocalScale: 0.799 }, gray).includes("MIN_LOCAL_SCALE"));
  assert.ok(evaluateFitAcceptance({ ...base, minAreaRatio: 0.649 }, gray).includes("MIN_AREA_RATIO"));
  assert.ok(evaluateFitAcceptance({ ...base, maxAreaRatio: 1.401 }, gray).includes("MAX_AREA_RATIO"));
});

test("fit result contract distinguishes accepted, review-required, and rejected gates", () => {
  assert.equal(classifyFitGates([]).status, "accepted");
  assert.equal(classifyFitGates(["VISUAL_REVIEW_REQUIRED"]).status, "review_required");
  assert.equal(classifyFitGates(["MAX_SHEAR"]).status, "rejected");
  assert.equal(classifyFitGates(["MAX_SHEAR", "VISUAL_REVIEW_REQUIRED"]).status, "rejected");
});

test("Apple candidates receive explicit rejected status from hard gates", async () => {
  const garments = await buildPilotTopGeometryFixtures(repositoryRoot);
  const avatar = CANONICAL_AVATAR_GEOMETRY_FIXTURES[1];
  for (const garment of garments) {
    const result = fitGarment({ avatarGeometry: avatar, avatarGeometryProfileId: avatarProfileId(avatar), garmentGeometry: garment, engineVersion: "isolated-pilot-2" });
    assert.equal(result.status, "rejected");
    if (result.status === "rejected") assert.ok(result.failedGates.length > 0);
  }
});

test("cache key is deterministic and changes with geometry identity", async () => {
  const [gray] = await buildPilotTopGeometryFixtures(repositoryRoot);
  const avatar = CANONICAL_AVATAR_GEOMETRY_FIXTURES[1];
  const avatarGeometryProfileId = avatarProfileId(avatar);
  const first = fitGarment({ avatarGeometry: avatar, avatarGeometryProfileId, garmentGeometry: gray, engineVersion: "engine-1" });
  const second = fitGarment({ avatarGeometry: avatar, avatarGeometryProfileId, garmentGeometry: gray, engineVersion: "engine-1" });
  const changed = fitGarment({ avatarGeometry: avatar, avatarGeometryProfileId, garmentGeometry: gray, engineVersion: "engine-2" });
  assert.equal(first.cacheKey, second.cacheKey);
  assert.notEqual(first.cacheKey, changed.cacheKey);
});

test("isolated QA report exposes pilot metrics without production integration", async () => {
  const [, green] = await buildPilotTopGeometryFixtures(repositoryRoot);
  const report = createGarmentFitQaReport({
    avatarGeometry: CANONICAL_AVATAR_GEOMETRY_FIXTURES[1],
    avatarGeometryProfileId: avatarProfileId(CANONICAL_AVATAR_GEOMETRY_FIXTURES[1]),
    garmentGeometry: green,
    engineVersion: "isolated-pilot-1",
  });
  assert.equal(report.productionIntegrated, false);
  assert.equal(report.result.status, "rejected");
  assert.ok(report.regionMetrics.viewerLeftCuff);
  assert.ok(report.regionMetrics.viewerRightCuff);
});

test("unapproved or unsupported garment profiles fall back safely", async () => {
  const [gray] = await buildPilotTopGeometryFixtures(repositoryRoot);
  const avatar = CANONICAL_AVATAR_GEOMETRY_FIXTURES[1];
  const avatarGeometryProfileId = avatarProfileId(avatar);
  assert.equal(fitGarment({ avatarGeometry: avatar, avatarGeometryProfileId, garmentGeometry: { ...gray, status: "needs_review" }, engineVersion: "1" }).status, "fallback");
  assert.equal(fitGarment({ avatarGeometry: avatar, avatarGeometryProfileId, garmentGeometry: { ...gray, category: "bottom" }, engineVersion: "1" }).status, "fallback");
});

test("production fitting architecture contains no item/body destination branches", async () => {
  const fitting = await readFile(path.resolve(process.cwd(), "services/topGarmentFitting.ts"), "utf8");
  for (const forbidden of ["gray_sweater", "forest_green", '=== "apple"', '=== "rectangle"']) {
    assert.equal(fitting.includes(forbidden), false, forbidden);
  }
});

test("migration keeps geometry writes server-only and versioned", async () => {
  const migration = await readFile(path.resolve(repositoryRoot, "supabase/migrations/202610300001_create_garment_geometry_profiles.sql"), "utf8");
  assert.match(migration, /unique \(item_id, profile_version\)/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all privileges .* anon, authenticated/);
  assert.doesNotMatch(migration, /create policy/i);
});

test("adaptive resolver returns Rectangle source geometry as usable identity", async () => {
  const fixture = await adaptiveResolverFixture();
  const result = await resolveAdaptiveTopFit(fixture.input, fixture);
  assert.equal(result.status, "usable");
  if (result.status === "usable") assert.equal(result.solverResult.status, "identity");
});

test("adaptive resolver returns an accepted Apple solver result as usable", async () => {
  const fixture = await adaptiveResolverFixture();
  const input = {
    ...fixture.input,
    avatarGenerationId: fixture.apple.avatarGenerationId,
    avatarImage: fixture.apple.image,
    destinationBodyPreset: "apple" as const,
  };
  const result = await resolveAdaptiveTopFit(input, {
    ...fixture,
    fit: ({ garmentGeometry }) => ({
      status: "accepted", cacheKey: "accepted", triangles: [],
      metrics: acceptedMetrics, sourcePlacement: garmentGeometry.sourcePlacement,
    }),
  });
  assert.equal(result.status, "usable");
  if (result.status === "usable") assert.equal(result.solverResult.status, "accepted");
});

test("adaptive resolver converts rejected meshes to a triangle-free fallback", async () => {
  const fixture = await adaptiveResolverFixture();
  const result = await resolveAdaptiveTopFit(fixture.input, {
    ...fixture,
    fit: () => ({
      status: "rejected", cacheKey: "rejected",
      triangles: [{ region: "torso", source: [] as never, destination: [] as never }],
      reason: "ACCEPTANCE_GATE_FAILED", failedGates: ["MAX_SHEAR"],
      reviewRequirements: [], metrics: acceptedMetrics,
    }),
  });
  assert.deepEqual(result, { status: "fallback", reason: "SOLVER_REJECTED", triangles: [] });
});

test("adaptive resolver falls back when the approved garment profile is missing", async () => {
  const fixture = await adaptiveResolverFixture();
  const result = await resolveAdaptiveTopFit(fixture.input, {
    ...fixture,
    garmentRepository: { findApprovedWearSourceExact: async () => null },
  });
  assert.deepEqual(result, { status: "fallback", reason: "GARMENT_PROFILE_NOT_FOUND", triangles: [] });
});

test("adaptive resolver rejects an avatar checksum mismatch", async () => {
  const fixture = await adaptiveResolverFixture();
  const result = await resolveAdaptiveTopFit({
    ...fixture.input,
    avatarImage: { ...fixture.input.avatarImage, sha256: "f".repeat(64) },
  }, fixture);
  assert.deepEqual(result, { status: "fallback", reason: "AVATAR_GEOMETRY_NOT_FOUND", triangles: [] });
});

test("adaptive resolver rejects unsupported garment categories before profile access", async () => {
  const fixture = await adaptiveResolverFixture();
  let profileReads = 0;
  const result = await resolveAdaptiveTopFit({ ...fixture.input, category: "bottoms" }, {
    ...fixture,
    garmentRepository: {
      findApprovedWearSourceExact: async () => { profileReads += 1; return null; },
    },
  });
  assert.deepEqual(result, { status: "fallback", reason: "UNSUPPORTED_CATEGORY", triangles: [] });
  assert.equal(profileReads, 0);
});

test("adaptive resolver passes trusted fitted and oversized intents without mutating the profile", async () => {
  const fixture = await adaptiveResolverFixture();
  const observed: string[] = [];
  const originalIntent = fixture.garment.fitIntent;
  const fit = ({ garmentGeometry }: Parameters<typeof fitGarment>[0]) => {
    observed.push(garmentGeometry.fitIntent);
    return {
      status: "accepted" as const, cacheKey: garmentGeometry.fitIntent, triangles: [],
      metrics: acceptedMetrics, sourcePlacement: garmentGeometry.sourcePlacement,
    };
  };
  await resolveAdaptiveTopFit({ ...fixture.input, fitIntent: "fitted" }, { ...fixture, fit });
  await resolveAdaptiveTopFit({ ...fixture.input, fitIntent: "oversized" }, { ...fixture, fit });
  assert.deepEqual(observed, ["fitted", "oversized"]);
  assert.equal(fixture.garment.fitIntent, originalIntent);
});

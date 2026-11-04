import path from "node:path";
import { normalizedPoint } from "./avatarGeometryCoordinates";
import { proposeGarmentGeometry } from "./garmentGeometryProposal";
import { applyGarmentGeometryCorrections, approveGarmentGeometryProfile } from "./garmentGeometryReview";
import type { GarmentAnchorCorrection, GarmentGeometryProfile, GarmentSourcePlacement, NormalizedSegment } from "../types/garmentGeometry";

const WIDTH = 1024;
const HEIGHT = 1536;
const point = (x: number, y: number) => normalizedPoint(x / WIDTH, y / HEIGHT);
const segment = (innerX: number, innerY: number, outerX: number, outerY: number): NormalizedSegment => ({
  inner: point(innerX, innerY), outer: point(outerX, outerY),
});

type PilotDefinition = Readonly<{
  itemId: string;
  sourceFilePath: string;
  sourceImagePath: string;
  sourceImageSha256: string;
  sourcePlacement: GarmentSourcePlacement;
  textureSensitivity: GarmentGeometryProfile["textureSensitivity"];
  corrections: readonly GarmentAnchorCorrection[];
}>;

const RECTANGLE_AVATAR_PROFILE_ID = "canonical-avatar-34-rectangle-v1";
const RECTANGLE_AVATAR_CHECKSUM = "461f7a0d982401f1e7290d0b13680aaaa01b4f84e908bc8267a1d121c3b8ac65";
const identityPlacement = (zIndex: number, translateXPct = 0, translateYPct = 0): GarmentSourcePlacement => ({
  rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
  translateXPct, translateYPct, scaleX: 1, scaleY: 1, transformOrigin: "center top", zIndex,
});
const placementSignature = (placement: GarmentSourcePlacement) => JSON.stringify(placement);

export const PILOT_TOP_GEOMETRY_DEFINITIONS: readonly PilotDefinition[] = [
  {
    itemId: "gray_sweater",
    sourceFilePath: "client/public/images/tops/gray_sweater.png",
    sourceImagePath: "/images/tops/gray_sweater.png",
    sourceImageSha256: "e1ad0395a3486088815036142e10a93cd907443a2ea208210e2155115e78d64a",
    sourcePlacement: identityPlacement(3, 0.4, 1),
    textureSensitivity: "standard",
    corrections: [
      { path: "necklineInnerContour", contour: [point(435, 260), point(448, 285), point(480, 304), point(512, 310), point(548, 304), point(575, 285), point(592, 260)] },
      { path: "necklineCenter", point: point(512, 282) },
      { path: "shoulders.viewerLeft", point: point(400, 250) },
      { path: "shoulders.viewerRight", point: point(624, 250) },
      { path: "armholes.viewerLeft", point: point(349, 421) },
      { path: "armholes.viewerRight", point: point(672, 421) },
      { path: "elbows.viewerLeft", point: point(340, 600) },
      { path: "elbows.viewerRight", point: point(688, 600) },
      { path: "cuffTopSeams.viewerLeft", segment: segment(380, 750, 335, 750) },
      { path: "cuffTopSeams.viewerRight", segment: segment(644, 750, 690, 750) },
      { path: "cuffOpenings.viewerLeft", segment: segment(380, 779, 335, 779) },
      { path: "cuffOpenings.viewerRight", segment: segment(644, 779, 690, 779) },
      { path: "torsoSides.viewerLeftUpper", point: point(349, 421) },
      { path: "torsoSides.viewerRightUpper", point: point(672, 421) },
      { path: "torsoSides.viewerLeftLower", point: point(359, 779) },
      { path: "torsoSides.viewerRightLower", point: point(660, 779) },
      { path: "hem.viewerLeft", point: point(359, 779) },
      { path: "hem.center", point: point(512, 779) },
      { path: "hem.viewerRight", point: point(660, 779) },
    ],
  },
  {
    itemId: "forest_green_striped_oversized_long_sleeve",
    sourceFilePath: "client/public/images/tops/forest_green_striped_oversized_long_sleeve_overlay.png",
    sourceImagePath: "/images/tops/forest_green_striped_oversized_long_sleeve_overlay.png",
    sourceImageSha256: "2cf9220093e0f3ece0a409e4e63e5461350637dcfe8ef1d6459d20c98c9afbd1",
    sourcePlacement: identityPlacement(2),
    textureSensitivity: "stripe_sensitive",
    corrections: [
      { path: "necklineInnerContour", contour: [point(415, 275), point(440, 302), point(476, 322), point(512, 326), point(550, 322), point(586, 302), point(610, 275)] },
      { path: "necklineCenter", point: point(512, 300) },
      { path: "shoulders.viewerLeft", point: point(402, 271) },
      { path: "shoulders.viewerRight", point: point(622, 271) },
      { path: "armholes.viewerLeft", point: point(360, 420) },
      { path: "armholes.viewerRight", point: point(664, 420) },
      { path: "elbows.viewerLeft", point: point(332, 600) },
      { path: "elbows.viewerRight", point: point(692, 600) },
      { path: "cuffTopSeams.viewerLeft", segment: segment(380, 728, 315, 742) },
      { path: "cuffTopSeams.viewerRight", segment: segment(650, 728, 724, 742) },
      { path: "cuffOpenings.viewerLeft", segment: segment(379, 750, 332, 761) },
      { path: "cuffOpenings.viewerRight", segment: segment(650, 752, 695, 767) },
      { path: "torsoSides.viewerLeftUpper", point: point(360, 420) },
      { path: "torsoSides.viewerRightUpper", point: point(664, 420) },
      { path: "torsoSides.viewerLeftLower", point: point(350, 725) },
      { path: "torsoSides.viewerRightLower", point: point(674, 725) },
      { path: "hem.viewerLeft", point: point(350, 725) },
      { path: "hem.center", point: point(512, 725) },
      { path: "hem.viewerRight", point: point(674, 725) },
    ],
  },
] as const;

export async function buildPilotTopGeometryFixtures(repositoryRoot: string): Promise<readonly GarmentGeometryProfile[]> {
  return Promise.all(PILOT_TOP_GEOMETRY_DEFINITIONS.map(async (definition) => {
    const draft = await proposeGarmentGeometry({
      itemId: definition.itemId,
      sourceImagePath: definition.sourceImagePath,
      sourceFilePath: path.resolve(repositoryRoot, definition.sourceFilePath),
      sourceImageSha256: definition.sourceImageSha256,
      sourceAvatarGeometryProfileId: RECTANGLE_AVATAR_PROFILE_ID,
      sourceBodyPreset: "rectangle",
      sourceCoordinateSpaceVersion: "avatar-normalized-v1",
      sourcePlacement: definition.sourcePlacement,
      sourcePlacementSignature: placementSignature(definition.sourcePlacement),
      sourceAvatarChecksum: RECTANGLE_AVATAR_CHECKSUM,
      category: "top",
      fitIntent: "oversized",
      textureSensitivity: definition.textureSensitivity,
      createdBy: "canonical-pilot-fixture",
    });
    const corrected = applyGarmentGeometryCorrections(draft, definition.corrections);
    return {
      ...approveGarmentGeometryProfile(corrected, "canonical-pilot-approver", "2026-10-30T00:00:00.000Z"),
      provenanceKind: "system" as const,
    };
  }));
}

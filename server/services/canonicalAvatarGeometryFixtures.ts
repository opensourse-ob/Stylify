import { normalizedPoint } from "./avatarGeometryCoordinates";
import type {
  AvatarBodyPreset,
  AvatarGeometryProfile,
  ConfidencePoint,
  ConfidenceSegment,
  NormalizedPoint,
} from "../types/avatarGeometry";

const WIDTH = 1024;
const HEIGHT = 1536;
const confidence = 1;
const p = (x: number, y: number): NormalizedPoint => normalizedPoint(x / WIDTH, y / HEIGHT);
const cp = (x: number, y: number): ConfidencePoint => ({ point: p(x, y), confidence });
const segment = (innerX: number, innerY: number, outerX: number, outerY: number): ConfidenceSegment => ({
  inner: p(innerX, innerY), outer: p(outerX, outerY), confidence,
});

type FixtureInput = Readonly<{
  avatarGenerationId: number;
  checksum: string;
  preset: AvatarBodyPreset;
  neckCenter: readonly [number, number];
  neck: readonly [number, number, number, number];
  shoulders: readonly [number, number, number, number];
  armpits: readonly [number, number, number, number];
  elbows: readonly [number, number, number, number];
  wrists: readonly [number, number, number, number];
  wristSegments: Readonly<{
    viewerLeft: readonly [number, number, number, number];
    viewerRight: readonly [number, number, number, number];
  }>;
  waist: readonly [number, number, number, number];
  hips: readonly [number, number, number, number];
  crotch: readonly [number, number];
  knees: readonly [number, number, number, number];
  ankles: readonly [number, number, number, number];
  feet: readonly [number, number, number, number];
  floor: number;
}>;

function fixture(input: FixtureInput): AvatarGeometryProfile {
  const [shoulderLX, shoulderLY, shoulderRX, shoulderRY] = input.shoulders;
  const [armpitLX, armpitLY, armpitRX, armpitRY] = input.armpits;
  const [elbowLX, elbowLY, elbowRX, elbowRY] = input.elbows;
  const [wristLX, wristLY, wristRX, wristRY] = input.wrists;
  const [waistL, waistY, waistR] = input.waist;
  const [hipL, hipY, hipR] = input.hips;
  const [kneeLX, kneeLY, kneeRX, kneeRY] = input.knees;
  const [ankleLX, ankleLY, ankleRX, ankleRY] = input.ankles;
  const [footLX, footLY, footRX, footRY] = input.feet;
  const centerX = input.neckCenter[0];
  const contour = [
    p(shoulderLX, shoulderLY), p(armpitLX, armpitLY), p(waistL, waistY),
    p(hipL, hipY), p(kneeLX - 25, kneeLY), p(ankleLX - 15, ankleLY),
    p(footLX - 35, input.floor), p(footRX + 35, input.floor),
    p(ankleRX + 15, ankleRY), p(kneeRX + 25, kneeRY), p(hipR, hipY),
    p(waistR, waistY), p(armpitRX, armpitRY), p(shoulderRX, shoulderRY),
  ];
  return {
    avatarGenerationId: input.avatarGenerationId,
    image: { width: WIDTH, height: HEIGHT, sha256: input.checksum },
    declaredBodyPreset: input.preset,
    coordinateSystemVersion: "avatar-normalized-v1",
    extractor: { name: "approved-canonical-fixture", version: "1" },
    status: "valid",
    overallConfidence: 1,
    poseOrientation: "front",
    landmarks: {
      bodyCenterline: [
        cp(centerX, input.neckCenter[1]), cp(centerX, waistY),
        cp(input.crotch[0], input.crotch[1]), cp((footLX + footRX) / 2, input.floor),
      ],
      neckCenter: cp(...input.neckCenter),
      neckBoundary: segment(...input.neck),
      shoulders: { viewerLeft: cp(shoulderLX, shoulderLY), viewerRight: cp(shoulderRX, shoulderRY) },
      armpits: { viewerLeft: cp(armpitLX, armpitLY), viewerRight: cp(armpitRX, armpitRY) },
      elbows: { viewerLeft: cp(elbowLX, elbowLY), viewerRight: cp(elbowRX, elbowRY) },
      wristCenters: { viewerLeft: cp(wristLX, wristLY), viewerRight: cp(wristRX, wristRY) },
      handStartBoundaries: {
        viewerLeft: segment(...input.wristSegments.viewerLeft),
        viewerRight: segment(...input.wristSegments.viewerRight),
      },
      waist: segment(waistL, waistY, waistR, waistY),
      hips: segment(hipL, hipY, hipR, hipY),
      crotch: cp(...input.crotch),
      knees: { viewerLeft: cp(kneeLX, kneeLY), viewerRight: cp(kneeRX, kneeRY) },
      ankles: {
        viewerLeft: segment(ankleLX + 12, ankleLY, ankleLX - 12, ankleLY),
        viewerRight: segment(ankleRX - 12, ankleRY, ankleRX + 12, ankleRY),
      },
      footCenters: { viewerLeft: cp(footLX, footLY), viewerRight: cp(footRX, footRY) },
      footBounds: {
        viewerLeft: segment(footLX + 25, footLY, footLX - 25, footLY),
        viewerRight: segment(footRX - 25, footRY, footRX + 25, footRY),
      },
      floorBaseline: { y: input.floor / HEIGHT, confidence },
    },
    silhouette: { kind: "normalized-contour", points: contour, confidence: 1 },
    validation: { valid: true, errors: [], warnings: [] },
  };
}

export const CANONICAL_AVATAR_GEOMETRY_FIXTURES = [
  fixture({
    avatarGenerationId: 34,
    checksum: "461f7a0d982401f1e7290d0b13680aaaa01b4f84e908bc8267a1d121c3b8ac65",
    preset: "rectangle",
    neckCenter: [512, 282], neck: [448, 276, 576, 276],
    shoulders: [391, 302, 633, 302], armpits: [376, 420, 648, 420],
    elbows: [356, 574, 668, 574], wrists: [351, 774, 673, 774],
    wristSegments: { viewerLeft: [365, 774, 337, 774], viewerRight: [659, 774, 687, 774] },
    waist: [450, 640, 574, 640], hips: [419, 719, 605, 719], crotch: [512, 834],
    knees: [455, 1058, 569, 1058], ankles: [456, 1370, 568, 1370],
    feet: [450, 1435, 578, 1435], floor: 1450,
  }),
  fixture({
    avatarGenerationId: 36,
    checksum: "5dfbe820f258059b422b607287fb9d9ae041983edeacfe1e17e404b67a8e6c20",
    preset: "apple",
    neckCenter: [515, 271], neck: [449, 267, 581, 267],
    shoulders: [374, 302, 651, 302], armpits: [351, 429, 673, 429],
    elbows: [329, 587, 695, 587], wrists: [329.5, 790, 711, 798.5],
    wristSegments: { viewerLeft: [349, 790, 310, 790], viewerRight: [690, 796, 732, 801] },
    waist: [411, 653, 613, 653], hips: [378, 747, 646, 747], crotch: [515, 850],
    knees: [450, 1087, 582, 1087], ankles: [448, 1400, 581, 1400],
    feet: [449, 1475, 586, 1475], floor: 1507,
  }),
] as const;

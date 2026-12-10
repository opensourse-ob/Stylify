export type CanvasPoint = Readonly<{ x: number; y: number }>;
export type CanvasSegment = Readonly<{
  inner: CanvasPoint;
  outer: CanvasPoint;
}>;

export type BodyLandmarkProfile = Readonly<{
  canvas: Readonly<{ width: 1024; height: 1536 }>;
  neckCenter: CanvasPoint;
  neckBoundary: readonly CanvasPoint[];
  shoulder: Readonly<{ viewerLeft: CanvasPoint; viewerRight: CanvasPoint }>;
  armpit: Readonly<{ viewerLeft: CanvasPoint; viewerRight: CanvasPoint }>;
  elbow: Readonly<{ viewerLeft: CanvasPoint; viewerRight: CanvasPoint }>;
  wrist: Readonly<{ viewerLeft: CanvasSegment; viewerRight: CanvasSegment }>;
  waist: Readonly<{ viewerLeft: CanvasPoint; viewerRight: CanvasPoint }>;
  hips: Readonly<{ viewerLeft: CanvasPoint; viewerRight: CanvasPoint }>;
  crotch: CanvasPoint;
  knee: Readonly<{ viewerLeft: CanvasPoint; viewerRight: CanvasPoint }>;
  ankle: Readonly<{ viewerLeft: CanvasPoint; viewerRight: CanvasPoint }>;
  footCenter: Readonly<{ viewerLeft: CanvasPoint; viewerRight: CanvasPoint }>;
  floorBaseline: number;
}>;

const point = (x: number, y: number): CanvasPoint => ({ x, y });

// Pixel landmarks measured on the approved 1024×1536 canonical references.
// Viewer directions are used consistently: viewer-left is the left side of the image.
export const bodyLandmarkProfiles = {
  rectangle: {
    canvas: { width: 1024, height: 1536 },
    neckCenter: point(512, 282),
    neckBoundary: [
      point(448, 276), point(466, 294), point(512, 306),
      point(558, 294), point(576, 276),
    ],
    shoulder: { viewerLeft: point(391, 302), viewerRight: point(633, 302) },
    armpit: { viewerLeft: point(376, 420), viewerRight: point(648, 420) },
    elbow: { viewerLeft: point(356, 574), viewerRight: point(668, 574) },
    wrist: {
      viewerLeft: { inner: point(365, 774), outer: point(337, 774) },
      viewerRight: { inner: point(659, 774), outer: point(687, 774) },
    },
    waist: { viewerLeft: point(450, 640), viewerRight: point(574, 640) },
    hips: { viewerLeft: point(419, 719), viewerRight: point(605, 719) },
    crotch: point(512, 834),
    knee: { viewerLeft: point(455, 1058), viewerRight: point(569, 1058) },
    ankle: { viewerLeft: point(456, 1370), viewerRight: point(568, 1370) },
    footCenter: { viewerLeft: point(450, 1435), viewerRight: point(578, 1435) },
    floorBaseline: 1450,
  },
  apple: {
    canvas: { width: 1024, height: 1536 },
    neckCenter: point(515, 271),
    neckBoundary: [
      point(449, 267), point(468, 286), point(515, 299),
      point(562, 286), point(581, 267),
    ],
    shoulder: { viewerLeft: point(374, 302), viewerRight: point(651, 302) },
    armpit: { viewerLeft: point(351, 429), viewerRight: point(673, 429) },
    elbow: { viewerLeft: point(329, 587), viewerRight: point(695, 587) },
    wrist: {
      viewerLeft: {
        inner: point(349, 790),
        outer: point(310, 790),
      },
      viewerRight: {
        inner: point(690, 796),
        outer: point(732, 801),
      },
    },
    waist: { viewerLeft: point(411, 653), viewerRight: point(613, 653) },
    hips: { viewerLeft: point(378, 747), viewerRight: point(646, 747) },
    crotch: point(515, 850),
    knee: { viewerLeft: point(450, 1087), viewerRight: point(582, 1087) },
    ankle: { viewerLeft: point(448, 1400), viewerRight: point(581, 1400) },
    footCenter: { viewerLeft: point(449, 1475), viewerRight: point(586, 1475) },
    floorBaseline: 1507,
  },
  // avatar-40.png is the approved canonical Pear reference for the MVP.
  pear: {
    canvas: { width: 1024, height: 1536 },
    neckCenter: point(511, 282),
    shoulder: { viewerLeft: point(390, 298), viewerRight: point(638, 298) },
    waist: { viewerLeft: point(413, 520), viewerRight: point(603, 520) },
    hips: { viewerLeft: point(354, 718), viewerRight: point(650, 718) },
    ankle: { viewerLeft: point(435, 1328), viewerRight: point(568, 1328) },
    // Barefoot sole line sampled from the approved Pear reference.
    floorBaseline: 1440,
  },
} as const satisfies Record<"rectangle" | "apple", BodyLandmarkProfile> & {
  pear: Pick<BodyLandmarkProfile, "canvas" | "neckCenter" | "shoulder" | "waist" | "hips" | "ankle" | "floorBaseline">;
};

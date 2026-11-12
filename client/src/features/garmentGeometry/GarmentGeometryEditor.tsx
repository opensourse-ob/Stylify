import { useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  createPointCorrection,
  createSegmentEndpointCorrection,
  pointerToNormalized,
  type EditorPointAnchor,
  type EditorSegmentAnchor,
  type GarmentGeometryCorrection,
  type NormalizedPoint,
} from "./garmentGeometryEditorModel";

type DragTarget =
  | Readonly<{ kind: "point"; anchor: EditorPointAnchor }>
  | Readonly<{ kind: "segment"; anchor: EditorSegmentAnchor; endpoint: "inner" | "outer" }>;

export type GarmentGeometryEditorProps = Readonly<{
  imageUrl: string;
  imageAlt: string;
  contour: readonly NormalizedPoint[];
  pointAnchors: readonly EditorPointAnchor[];
  segmentAnchors: readonly EditorSegmentAnchor[];
  onChange: (correction: GarmentGeometryCorrection) => void;
  className?: string;
}>;

const contourPoints = (contour: readonly NormalizedPoint[], width: number, height: number) =>
  contour.map((point) => `${point.x * width},${point.y * height}`).join(" ");

const POINT_COLOR = "#ff4d8d";
const CUFF_TOP_COLOR = "#2fbf71";
const CUFF_OPENING_COLOR = "#f5a623";
const OTHER_SEGMENT_COLOR = "#8b5cf6";
const CONTOUR_COLOR = "#00a7c4";

function segmentColor(path: string) {
  if (path.startsWith("cuffTopSeams.")) return CUFF_TOP_COLOR;
  if (path.startsWith("cuffOpenings.")) return CUFF_OPENING_COLOR;
  return OTHER_SEGMENT_COLOR;
}

const ANCHOR_LABELS: Readonly<Record<string, string>> = {
  necklineCenter: "Neckline center",
  "shoulders.viewerLeft": "Left shoulder",
  "shoulders.viewerRight": "Right shoulder",
  "armholes.viewerLeft": "Left armhole",
  "armholes.viewerRight": "Right armhole",
  "elbows.viewerLeft": "Left elbow",
  "elbows.viewerRight": "Right elbow",
  "cuffTopSeams.viewerLeft": "Left cuff top seam",
  "cuffTopSeams.viewerRight": "Right cuff top seam",
  "cuffOpenings.viewerLeft": "Left cuff opening",
  "cuffOpenings.viewerRight": "Right cuff opening",
  "torsoSides.viewerLeftUpper": "Left upper torso side",
  "torsoSides.viewerLeftLower": "Left lower torso side",
  "torsoSides.viewerRightUpper": "Right upper torso side",
  "torsoSides.viewerRightLower": "Right lower torso side",
  "hem.viewerLeft": "Hem left",
  "hem.center": "Hem center",
  "hem.viewerRight": "Hem right",
};

const anchorLabel = (anchor: EditorPointAnchor | EditorSegmentAnchor) => ANCHOR_LABELS[anchor.path] ?? anchor.label;
const segmentEndpointLabel = (anchor: EditorSegmentAnchor, endpoint: "inner" | "outer") =>
  `${anchorLabel(anchor)} — ${endpoint} endpoint`;

const legendItem = (color: string, label: string) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
    <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", background: color, border: "1px solid #332b26" }} />
    {label}
  </span>
);

export default function GarmentGeometryEditor({
  imageUrl,
  imageAlt,
  contour,
  pointAnchors,
  segmentAnchors,
  onChange,
  className,
}: GarmentGeometryEditorProps) {
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState({ width: 1, height: 1 });
  const markerRadius = Math.min(imageSize.width, imageSize.height) * 0.012;

  const emitPointerCorrection = (
    event: ReactPointerEvent<SVGSVGElement>,
    target: DragTarget,
  ) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = pointerToNormalized(event.clientX, event.clientY, bounds);
    onChange(target.kind === "point"
      ? createPointCorrection(target.anchor.path, point)
      : createSegmentEndpointCorrection(
        target.anchor.path,
        target.anchor.segment,
        target.endpoint,
        point,
      ));
  };

  const beginDrag = (event: ReactPointerEvent<SVGElement>, target: DragTarget) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragTarget(target);
    setActiveLabel(target.kind === "point"
      ? anchorLabel(target.anchor)
      : segmentEndpointLabel(target.anchor, target.endpoint));
  };

  return (
    <div className={className} style={{ width: "100%" }}>
      <div aria-live="polite" style={{ minHeight: 24, padding: "5px 8px", background: "#211c19", color: "#fff", fontSize: 13, lineHeight: 1.2 }}>
        {activeLabel ?? "Hover, focus, click, or drag an anchor to identify it."}
      </div>
      <div aria-label="Garment geometry legend" style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px", padding: "6px 8px", background: "#fffaf4", fontSize: 11, lineHeight: 1.2 }}>
        {legendItem(POINT_COLOR, "Point anchor")}
        {legendItem(CUFF_TOP_COLOR, "Cuff top seam")}
        {legendItem(CUFF_OPENING_COLOR, "Cuff opening")}
        {legendItem(CONTOUR_COLOR, "Garment / neckline contour")}
      </div>
      <div style={{ position: "relative", width: "100%", lineHeight: 0 }}>
        <img
        src={imageUrl}
        alt={imageAlt}
        draggable={false}
        onLoad={(event) => setImageSize({
          width: event.currentTarget.naturalWidth || 1,
          height: event.currentTarget.naturalHeight || 1,
        })}
        style={{ display: "block", width: "100%", height: "auto", userSelect: "none" }}
        />
        <svg
        viewBox={`0 0 ${imageSize.width} ${imageSize.height}`}
        preserveAspectRatio="xMidYMid meet"
        aria-label={`${imageAlt} garment geometry`}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none" }}
        onPointerMove={(event) => {
          if (dragTarget) emitPointerCorrection(event, dragTarget);
        }}
        onPointerUp={() => setDragTarget(null)}
        onPointerCancel={() => setDragTarget(null)}
      >
        {contour.length > 1 ? (
          <polyline
            points={contourPoints(contour, imageSize.width, imageSize.height)}
            fill="none"
            stroke={CONTOUR_COLOR}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            pointerEvents="stroke"
            role="img"
            tabIndex={0}
            aria-label="Garment and neckline contour"
            onPointerEnter={() => setActiveLabel("Garment / neckline contour")}
            onPointerLeave={() => { if (!dragTarget) setActiveLabel(null); }}
            onFocus={() => setActiveLabel("Garment / neckline contour")}
            onBlur={() => { if (!dragTarget) setActiveLabel(null); }}
          />
        ) : null}
        {segmentAnchors.map((anchor) => (
          <g key={anchor.path}>
            <line
              x1={anchor.segment.inner.x * imageSize.width}
              y1={anchor.segment.inner.y * imageSize.height}
              x2={anchor.segment.outer.x * imageSize.width}
              y2={anchor.segment.outer.y * imageSize.height}
              stroke={segmentColor(anchor.path)}
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
            {(["inner", "outer"] as const).map((endpoint) => (
              <circle
                key={endpoint}
                cx={anchor.segment[endpoint].x * imageSize.width}
                cy={anchor.segment[endpoint].y * imageSize.height}
                r={markerRadius}
                fill={segmentColor(anchor.path)}
                stroke="#111"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                role="button"
                tabIndex={0}
                aria-label={segmentEndpointLabel(anchor, endpoint)}
                onPointerEnter={() => setActiveLabel(segmentEndpointLabel(anchor, endpoint))}
                onPointerLeave={() => { if (!dragTarget) setActiveLabel(null); }}
                onFocus={() => setActiveLabel(segmentEndpointLabel(anchor, endpoint))}
                onBlur={() => { if (!dragTarget) setActiveLabel(null); }}
                onPointerDown={(event) => beginDrag(event, { kind: "segment", anchor, endpoint })}
              />
            ))}
          </g>
        ))}
        {pointAnchors.map((anchor) => (
          <circle
            key={anchor.path}
            cx={anchor.point.x * imageSize.width}
            cy={anchor.point.y * imageSize.height}
            r={markerRadius}
            fill={POINT_COLOR}
            stroke="#111"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            role="button"
            tabIndex={0}
            aria-label={anchorLabel(anchor)}
            onPointerEnter={() => setActiveLabel(anchorLabel(anchor))}
            onPointerLeave={() => { if (!dragTarget) setActiveLabel(null); }}
            onFocus={() => setActiveLabel(anchorLabel(anchor))}
            onBlur={() => { if (!dragTarget) setActiveLabel(null); }}
            onPointerDown={(event) => beginDrag(event, { kind: "point", anchor })}
          />
        ))}
        </svg>
      </div>
    </div>
  );
}

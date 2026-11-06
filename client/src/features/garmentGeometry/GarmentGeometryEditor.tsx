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
  };

  return (
    <div className={className} style={{ position: "relative", width: "100%", lineHeight: 0 }}>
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
            stroke="#00d4ff"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        ) : null}
        {segmentAnchors.map((anchor) => (
          <g key={anchor.path}>
            <line
              x1={anchor.segment.inner.x * imageSize.width}
              y1={anchor.segment.inner.y * imageSize.height}
              x2={anchor.segment.outer.x * imageSize.width}
              y2={anchor.segment.outer.y * imageSize.height}
              stroke="#ffd23f"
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
                fill="#ffd23f"
                stroke="#111"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                role="button"
                tabIndex={0}
                aria-label={`${anchor.label} ${endpoint} endpoint`}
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
            fill="#ff4d8d"
            stroke="#111"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            role="button"
            tabIndex={0}
            aria-label={anchor.label}
            onPointerDown={(event) => beginDrag(event, { kind: "point", anchor })}
          />
        ))}
      </svg>
    </div>
  );
}

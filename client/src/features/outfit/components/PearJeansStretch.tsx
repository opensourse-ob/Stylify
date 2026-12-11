import { useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import type { GarmentLoadResult } from "../types";
import { createDenseDisplacementTriangles, drawTriangle, TOP_WARP_CANVAS } from "../topWarpEngine";

// Source rows sampled from the ripped wide-leg Wear overlay. Displacements
// project the cutout and hem toward the marks in the approved preview.
const VERTICAL_ROWS = [
  [0, 0],
  [685, 685],
  [850, 902],
  [1415, 1505],
  [1536, 1626],
] as const;

export function pearBottomDeformation(id: string) {
  if (id === "blue_denim_bermuda_shorts") return "bermuda";
  if (id === "ripped_wideleg_jeans" || id === "bottom_001") return "full-length";
}

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

const SIDE_PANEL_SHIFT_PX = 4.5;
const BERMUDA_EXTRA_SIDE_PANEL_SHIFT_PX = 5;
const SIDE_PANEL_UPWARD_ADJUSTMENT_PX = 5.5;

function drawUpperSidePanels(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  shift: number,
  top = 685,
  upperTaperEnd = 850,
) {
  // Mirror the patches around x=512 and stop above the Bermuda hem (y≈1075).
  for (const [left, right] of [[320, 450], [574, 704]]) {
    const bottom = 1020;
    const triangles = createDenseDisplacementTriangles({
      left, right, top, bottom, columns: 16, rows: 30,
      destinationFor: ({ x, y }) => ({
        x,
        y: y + shift * smoothstep((x - left) / 36) * smoothstep((right - x) / 36)
          * smoothstep((y - top) / (upperTaperEnd - top)) * smoothstep((bottom - y) / (bottom - 900)),
      }),
    });
    context.clearRect(left, top, right - left, bottom - top);
    context.save();
    try {
      context.beginPath();
      context.rect(left, top, right - left, bottom - top);
      context.clip();
      for (const triangle of triangles) drawTriangle(context, source, triangle);
    } finally {
      context.restore();
    }
  }
}

export default function PearJeansStretch({ imagePath, alt, mode, onSettled }: {
  imagePath: string;
  alt: string;
  mode: NonNullable<ReturnType<typeof pearBottomDeformation>>;
  onSettled?: (result: GarmentLoadResult) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const { width, height } = TOP_WARP_CANVAS;
  const outputHeight = mode === "bermuda" ? height : VERTICAL_ROWS[VERTICAL_ROWS.length - 1][1];

  function draw(event: SyntheticEvent<HTMLImageElement>) {
    setReady(false);
    const image = event.currentTarget;
    let result: GarmentLoadResult = "failed";
    try {
      if (image.naturalWidth !== width || image.naturalHeight !== height) {
        result = "usable-fallback";
        return;
      }
      const output = canvas.current;
      const context = output?.getContext("2d");
      if (!output || !context) return;
      const renderedHeight = image.getBoundingClientRect().height;
      if (renderedHeight <= 0) {
        result = "usable-fallback";
        return;
      }
      // Convert rendered CSS pixels back through the accepted affine Y scale.
      const maxShift = Math.min(52, SIDE_PANEL_SHIFT_PX * height / renderedHeight);
      const upwardAdjustment = SIDE_PANEL_UPWARD_ADJUSTMENT_PX * height / renderedHeight;
      // Combine the two offsets in the same mesh to avoid resampling the denim twice.
      const sidePanelShift = Math.max(-52, maxShift - upwardAdjustment);
      context.clearRect(0, 0, width, outputHeight);
      if (mode === "bermuda") {
        context.drawImage(image, 0, 0);
        // Start just below the visible top waistband edge and reach the upper hip.
        const bermudaShift = Math.min(52, maxShift + BERMUDA_EXTRA_SIDE_PANEL_SHIFT_PX * height / renderedHeight);
        drawUpperSidePanels(context, image, bermudaShift, 660, 780);
      } else {
        for (let index = 1; index < VERTICAL_ROWS.length; index++) {
          const [sourceTop, targetTop] = VERTICAL_ROWS[index - 1];
          const [sourceBottom, targetBottom] = VERTICAL_ROWS[index];
          context.drawImage(image, 0, sourceTop, width, sourceBottom - sourceTop,
            0, targetTop, width, targetBottom - targetTop);
        }
        const stretched = document.createElement("canvas");
        stretched.width = width;
        stretched.height = outputHeight;
        const stretchedContext = stretched.getContext("2d");
        if (!stretchedContext) return;
        stretchedContext.drawImage(output, 0, 0);
        drawUpperSidePanels(context, stretched, sidePanelShift);
      }
      setReady(true);
      result = "ready";
    } catch {
      // Retain the accepted affine image if canvas drawing fails.
    } finally {
      onSettled?.(result);
    }
  }

  return (
    <>
      <img src={imagePath} alt={alt} onLoad={draw} onError={() => onSettled?.("failed")} style={{
        width: "100%", height: "100%", objectFit: "contain", opacity: ready ? 0 : 1,
      }} />
      <canvas ref={canvas} width={width} height={outputHeight} aria-hidden="true" style={{
        position: "absolute", top: 0, left: 0, width: "100%",
        height: `${100 * outputHeight / height}%`, visibility: ready ? "visible" : "hidden",
      }} />
    </>
  );
}

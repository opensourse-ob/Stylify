import { useEffect, useRef, useState } from "react";
import { createDenseDisplacementTriangles, drawTriangle } from "../topWarpEngine";

const WIDTH = 1024;
const HEIGHT = 1536;
const PATCH = { left: 625, top: 720, right: 790, bottom: 1105 };
const MAX_RENDERED_SHIFT = 8;
// The visible hem ends near y=1062. Start fading in the transparent area.
const LOWER_TAPER_START = 1070;

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export default function PearTeeContour({
  imagePath, alt, maxRenderedWidth,
}: {
  imagePath: string;
  alt: string;
  maxRenderedWidth: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    setReady(false);
    const source = new Image();
    source.onload = () => {
      if (!active || source.naturalWidth !== WIDTH || source.naturalHeight !== HEIGHT
        || maxRenderedWidth <= 0) return;
      const context = canvasRef.current?.getContext("2d");
      if (!context) return;

      try {
        // Convert preview pixels into source pixels before the parent CSS scale.
        const maxShift = MAX_RENDERED_SHIFT * WIDTH / maxRenderedWidth;
        const interiorBlend = Math.max(38, 1.6 * maxShift);
        const triangles = createDenseDisplacementTriangles({
          ...PATCH,
          columns: 22,
          rows: 32,
          destinationFor: ({ x, y }) => ({
            x: x - maxShift * smoothstep((x - PATCH.left) / interiorBlend)
              * smoothstep((PATCH.right - x) / 22)
              * smoothstep((y - PATCH.top) / 65)
              * smoothstep((PATCH.bottom - y) / (PATCH.bottom - LOWER_TAPER_START)),
            y,
          }),
        });
        context.clearRect(0, 0, WIDTH, HEIGHT);
        context.drawImage(source, 0, 0);
        context.clearRect(PATCH.left, PATCH.top, PATCH.right - PATCH.left, PATCH.bottom - PATCH.top);
        context.save();
        try {
          context.beginPath();
          context.rect(PATCH.left, PATCH.top, PATCH.right - PATCH.left, PATCH.bottom - PATCH.top);
          context.clip();
          for (const triangle of triangles) drawTriangle(context, source, triangle);
        } finally {
          context.restore();
        }
        setReady(true);
      } catch {
        // The affine image remains visible if the contour patch cannot render.
      }
    };
    source.src = imagePath;
    return () => { active = false; };
  }, [imagePath, maxRenderedWidth]);

  return (
    <>
      <img src={imagePath} alt={alt} style={{
        width: "100%", height: "100%", objectFit: "contain", opacity: ready ? 0 : 1,
      }} />
      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} aria-hidden="true" style={{
        position: "absolute", inset: 0, width: "100%", height: "100%",
        objectFit: "contain", visibility: ready ? "visible" : "hidden",
      }} />
    </>
  );
}

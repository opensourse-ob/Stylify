import { useEffect, useRef, useState } from "react";
import type { GarmentLoadResult } from "../types";
import { createDenseDisplacementTriangles, drawTriangle } from "../topWarpEngine";

const WIDTH = 1024;
const HEIGHT = 1536;
const PATCH = { left: 625, top: 720, right: 790, bottom: 1105 };
const STRIPED_TOP_PATCH = { left: 260, top: 235, right: 770, bottom: 865 };
const PEAR_UPPER_LIFT_PX = 4;
const PEAR_UPPER_SLEEVE_PX = 20;
const PEAR_UPPER_INWARD_PX = 5;

const UPPER_MASKS = {
  gray: { left: 255, right: 770, top: 215, bottom: 870, seamTop: 635, seamCuff: 650,
    sleeveTop: 390, cuffTop: 710, cuffBottom: 760, hem: 732, lift: true },
  plaid: { left: 260, right: 770, top: 215, bottom: 890, seamTop: 645, seamCuff: 654,
    sleeveTop: 415, cuffTop: 725, cuffBottom: 780, hem: 746, lift: true },
  jacket: { left: 210, right: 815, top: 215, bottom: 900, seamTop: 671, seamCuff: 667,
    sleeveTop: 410, cuffTop: 726, cuffBottom: 790, hem: 745, lift: false },
} as const;
export type PearUpperContour = keyof typeof UPPER_MASKS;

function upperDestination(mask: typeof UPPER_MASKS[PearUpperContour], x: number, y: number,
  sourcePixelsPerRenderedX: number, sourcePixelsPerRenderedY: number) {
  const sleeveProgress = smoothstep((y - mask.sleeveTop) / (mask.cuffTop - mask.sleeveTop));
  const seamX = mask.seamTop + (mask.seamCuff - mask.seamTop) * sleeveProgress;
  const sleeve = smoothstep((Math.abs(x - 512) - (seamX - 512)) / 16)
    * sleeveProgress * smoothstep((mask.bottom - y) / (mask.bottom - mask.cuffBottom));
  const shoulder = mask.lift ? smoothstep((y - mask.top) / 30)
    * smoothstep((390 - y) / 60) * smoothstep((220 - Math.abs(x - 512)) / 45) : 0;
  const lowerBoundary = mask.hem + (mask.cuffBottom + 40 - mask.hem)
    * smoothstep((x - mask.seamCuff) / 20);
  const inward = mask.lift ? smoothstep((x - 550) / 72) * smoothstep((mask.right - x) / 26)
    * smoothstep((y - 385) / 95) * smoothstep((lowerBoundary - y) / 32) : 0;
  // The plaid cuff starts inside the shared sleeve feather. Follow its
  // inner edge only after it separates from the shirt's curved hem.
  const plaid = mask === UPPER_MASKS.plaid;
  const jacket = mask === UPPER_MASKS.jacket;
  const cuffBoundary = plaid ? 651 - 7 * smoothstep((y - 755) / 15) : mask.seamCuff;
  const cuffHeightWeight = smoothstep((y - (mask.cuffTop - 14)) / 24)
    * smoothstep((mask.cuffBottom + 24 - y) / 24);
  const rightCuffShift = jacket ? 12 : plaid ? 8.5 : 6;
  const cuffInward = rightCuffShift * smoothstep((x - cuffBoundary) / (plaid ? 8 : 18))
      * cuffHeightWeight;
  // The plaid's left cuff meets the curved hem around x=380.
  const leftCuffBoundary = 378 + 7 * smoothstep((y - 755) / 15);
  const leftCuffInward = plaid
    ? 6 * smoothstep((leftCuffBoundary - x) / 8) * cuffHeightWeight
    : jacket ? 6 * smoothstep((355 - x) / 18) * cuffHeightWeight : 0;
  const jacketCuffDrop = jacket
    ? 8 * cuffHeightWeight * smoothstep((Math.abs(x - 511) - 156) / 18)
    : 0;
  return {
    x: x + sourcePixelsPerRenderedX * (leftCuffInward - PEAR_UPPER_INWARD_PX * inward - cuffInward),
    y: y + sourcePixelsPerRenderedY
      * (PEAR_UPPER_SLEEVE_PX * sleeve - PEAR_UPPER_LIFT_PX * shoulder + jacketCuffDrop),
  };
}

function stripedTopDestination(x: number, y: number, sourcePixelsPerRenderedX: number, sourcePixelsPerRenderedY: number) {
  const distanceFromCenter = Math.abs(x - 512);
  // Map the marked shoulder-to-hem seams back to the Wear image, using
  // the more conservative boundary on each row for a mirrored sleeve mask.
  const innerSleeve = 130 - 12 * smoothstep((y - 400) / 130)
    + 20 * smoothstep((y - 580) / 145);
  const sleeveMask = smoothstep((distanceFromCenter - innerSleeve) / 20);
  const cuffMask = smoothstep((y - 725) / 14) * smoothstep((distanceFromCenter - 125) / 10);
  const sleeveWeight = Math.max(sleeveMask, cuffMask) * smoothstep((y - 395) / 330)
    * smoothstep((865 - y) / 95);
  const shoulderWeight = smoothstep((y - 235) / 32) * smoothstep((390 - y) / 62)
    * smoothstep((235 - distanceFromCenter) / 48);
  // Keep the extra extension clear of the torso until below its hem.
  const extraSleeveMask = Math.max(smoothstep((distanceFromCenter - 145) / 12), cuffMask);
  // Blend from the center front across the right torso into the sleeve,
  // with no new displacement at the neckline, lower hem, or cuff.
  const rightContourWeight = smoothstep((x - 530) / 100) * smoothstep((770 - x) / 24)
    * smoothstep((y - 395) / 100) * smoothstep((720 - y) / 62);
  // Follow the marked lower side into the cuff, ending earlier at the torso hem.
  const markedSideEnd = 724 + 88 * smoothstep((x - 630) / 27);
  const markedSideWeight = smoothstep((x - 580) / 36) * smoothstep((755 - x) / 18)
    * smoothstep((y - 555) / 52) * smoothstep((markedSideEnd - y) / 26);
  const inwardPixels = 4.5 * rightContourWeight * (1 - markedSideWeight) + 5 * markedSideWeight;
  return {
    x: x - sourcePixelsPerRenderedX * inwardPixels,
    y: y + sourcePixelsPerRenderedY
      * (12 * sleeveWeight + 8 * sleeveWeight * extraSleeveMask - 4 * shoulderWeight),
  };
}
const MAX_RENDERED_SHIFT = 8;
// The visible hem ends near y=1062. Start fading in the transparent area.
const LOWER_TAPER_START = 1070;

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export default function PearTeeContour({
  imagePath, alt, maxRenderedWidth, stripedTop = false, upperContour, onSettled,
}: {
  imagePath: string;
  alt: string;
  maxRenderedWidth: number;
  stripedTop?: boolean;
  upperContour?: PearUpperContour;
  onSettled?: (result: GarmentLoadResult) => void;
}) {
  const upperMask = upperContour ? UPPER_MASKS[upperContour] : undefined;
  const waitForContour = stripedTop || Boolean(upperMask);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [imageResult, setImageResult] = useState<"ready" | "failed">();
  const [warpFailure, setWarpFailure] = useState<"usable-fallback" | "failed">();

  useEffect(() => {
    if (warpFailure === "failed" || (warpFailure && imageResult === "failed")) onSettled?.("failed");
    else if (ready) onSettled?.("ready");
    else if (warpFailure === "usable-fallback" && imageResult === "ready") onSettled?.("usable-fallback");
  }, [ready, warpFailure, imageResult, onSettled]);

  useEffect(() => {
    let active = true;
    setReady(false);
    setFailed(false);
    setWarpFailure(undefined);
    const source = new Image();
    const showFallback = (result: "usable-fallback" | "failed") => {
      if (active) {
        setFailed(true);
        setWarpFailure(result);
      }
    };
    source.onerror = () => showFallback("failed");
    source.onload = () => {
      if (!active) return;

      try {
        const context = canvasRef.current?.getContext("2d");
        if (!context) return showFallback("failed");
        if (source.naturalWidth !== WIDTH || source.naturalHeight !== HEIGHT
          || maxRenderedWidth <= 0) return showFallback("usable-fallback");
        // Convert preview pixels into source pixels before the parent CSS scale.
        const maxShift = MAX_RENDERED_SHIFT * WIDTH / maxRenderedWidth;
        const interiorBlend = Math.max(38, 1.6 * maxShift);
        const patch = upperMask ?? (stripedTop ? STRIPED_TOP_PATCH : PATCH);
        const renderedBounds = canvasRef.current?.getBoundingClientRect();
        if (waitForContour && (!renderedBounds || renderedBounds.width <= 0 || renderedBounds.height <= 0)) {
          return showFallback("usable-fallback");
        }
        const sourcePixelsPerRenderedX = WIDTH / Math.max(1, renderedBounds?.width ?? 0);
        const sourcePixelsPerRenderedY = HEIGHT / Math.max(1, renderedBounds?.height ?? 0);
        const triangles = createDenseDisplacementTriangles({
          ...patch,
          columns: waitForContour ? 64 : 22,
          rows: waitForContour ? 64 : 32,
          destinationFor: ({ x, y }) => stripedTop
            ? stripedTopDestination(x, y, sourcePixelsPerRenderedX, sourcePixelsPerRenderedY)
            : upperMask ? upperDestination(upperMask, x, y, sourcePixelsPerRenderedX, sourcePixelsPerRenderedY)
            : ({
            x: x - maxShift * smoothstep((x - PATCH.left) / interiorBlend)
              * smoothstep((PATCH.right - x) / 22)
              * smoothstep((y - PATCH.top) / 65)
              * smoothstep((PATCH.bottom - y) / (PATCH.bottom - LOWER_TAPER_START)),
            y,
          }),
        });
        context.clearRect(0, 0, WIDTH, HEIGHT);
        context.drawImage(source, 0, 0);
        context.clearRect(patch.left, patch.top, patch.right - patch.left, patch.bottom - patch.top);
        context.save();
        try {
          context.beginPath();
          context.rect(patch.left, patch.top, patch.right - patch.left, patch.bottom - patch.top);
          context.clip();
          for (const triangle of triangles) drawTriangle(context, source, triangle);
        } finally {
          context.restore();
        }
        setReady(true);
      } catch {
        showFallback("failed");
      }
    };
    source.src = imagePath;
    return () => { active = false; };
  }, [imagePath, maxRenderedWidth, stripedTop, upperMask, waitForContour]);

  return (
    <>
      <img src={imagePath} alt={alt} onLoad={() => setImageResult("ready")}
        onError={() => setImageResult("failed")} style={{
        width: "100%", height: "100%", objectFit: "contain",
        opacity: ready || (waitForContour && !failed) ? 0 : 1,
      }} />
      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} aria-hidden="true" style={{
        position: "absolute", inset: 0, width: "100%", height: "100%",
        objectFit: "contain", visibility: ready ? "visible" : "hidden",
      }} />
    </>
  );
}

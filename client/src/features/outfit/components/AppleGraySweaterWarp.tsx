import { useEffect, useRef, useState } from "react";
import type { OverlayPlacement } from "../../../config/overlayPlacements";
import {
  APPLE_GRAY_SWEATER_CANVAS,
  getAppleGraySweaterWarp,
} from "../appleGraySweaterWarp";

type Props = {
  sourceUrl: string;
  sourcePlacement: OverlayPlacement;
  alt: string;
};

export default function AppleGraySweaterWarp({
  sourceUrl,
  sourcePlacement,
  alt,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const placementSignature = `${sourcePlacement.translateXPct}:${sourcePlacement.translateYPct}:${sourcePlacement.scaleX}:${sourcePlacement.scaleY}`;

  useEffect(() => {
    let active = true;
    setFailed(false);
    getAppleGraySweaterWarp(sourceUrl, sourcePlacement)
      .then((warped) => {
        if (!active || !canvasRef.current) return;
        const context = canvasRef.current.getContext("2d");
        if (!context) throw new Error("Canvas 2D is unavailable");
        context.clearRect(0, 0, APPLE_GRAY_SWEATER_CANVAS.width, APPLE_GRAY_SWEATER_CANVAS.height);
        context.drawImage(warped, 0, 0);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
      });
    return () => { active = false; };
  }, [placementSignature, sourceUrl]);

  if (failed) {
    return (
      <img
        src={sourceUrl}
        alt={alt}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          transform: `translate(${sourcePlacement.translateXPct}%, ${sourcePlacement.translateYPct}%) scale(${sourcePlacement.scaleX}, ${sourcePlacement.scaleY})`,
          transformOrigin: sourcePlacement.transformOrigin,
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={APPLE_GRAY_SWEATER_CANVAS.width}
      height={APPLE_GRAY_SWEATER_CANVAS.height}
      role="img"
      aria-label={alt}
      style={{ width: "100%", height: "100%" }}
    />
  );
}

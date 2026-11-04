import { useEffect, useRef, useState } from "react";
import type { OverlayPlacement } from "../../../config/overlayPlacements";
import {
  TOP_WARP_CANVAS,
  getTopWarp,
  type TopWarpConfig,
} from "../topWarpEngine";

type Props = {
  config: TopWarpConfig;
  sourceUrl: string;
  sourcePlacement: OverlayPlacement;
  avatarGenerationId?: number | null;
  avatarUrl: string;
  alt: string;
};

export default function TopWarpLayer({
  config,
  sourceUrl,
  sourcePlacement,
  avatarGenerationId,
  avatarUrl,
  alt,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const placementSignature = `${sourcePlacement.translateXPct}:${sourcePlacement.translateYPct}:${sourcePlacement.scaleX}:${sourcePlacement.scaleY}`;

  useEffect(() => {
    let active = true;
    setFailed(false);
    getTopWarp(config, sourceUrl, sourcePlacement, avatarGenerationId, avatarUrl)
      .then((warped) => {
        if (!active || !canvasRef.current) return;
        const context = canvasRef.current.getContext("2d");
        if (!context) throw new Error("Canvas 2D is unavailable");
        context.clearRect(0, 0, TOP_WARP_CANVAS.width, TOP_WARP_CANVAS.height);
        context.drawImage(warped, 0, 0);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => { active = false; };
  }, [avatarGenerationId, avatarUrl, config, placementSignature, sourceUrl]);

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
      width={TOP_WARP_CANVAS.width}
      height={TOP_WARP_CANVAS.height}
      role="img"
      aria-label={alt}
      style={{ width: "100%", height: "100%" }}
    />
  );
}

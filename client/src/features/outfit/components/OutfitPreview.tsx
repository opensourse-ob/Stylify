// Импортируем типы для строгой типизации пропсов
import type { GarmentLoadResult, Item, Slot, SelectedBySlot } from "../types";
import type { CSSProperties } from "react";
import { useLayoutEffect, useState } from "react";
import { LAYOUT_PRESETS } from "../../../config/layoutPresets";
import type { BodyPreset } from "../../../config/bodyPresets";
import { bodyLandmarkProfiles } from "../../../config/bodyLandmarkProfiles";
import {
  overlayPlacementStyle,
  resolveOverlayPlacement,
  resolvePearShoePlacement,
  resolveOverlayZIndex,
  type OverlayPlacement,
} from "../../../config/overlayPlacements";
import { resolveTopWarpConfig } from "../appleTopWarpConfigs";
import { calculateAdaptiveAffinePlacement } from "../adaptiveAffinePlacement";
import TopWarpLayer from "./TopWarpLayer";
import PearTeeContour from "./PearTeeContour";
import PearJeansStretch, { pearBottomDeformation } from "./PearJeansStretch";
import { resolveAppleFootOcclusion } from "../appleFootOcclusion";

const PEAR_LEFT_SHOE_OFFSET_PX = -12;

function PearShoeLayer({ imagePath, alt, splitPct, scaleX, onLeftSettled, onRightSettled }: {
  imagePath: string;
  alt: string;
  splitPct: number;
  scaleX: number;
  onLeftSettled: (result: GarmentLoadResult) => void;
  onRightSettled: (result: GarmentLoadResult) => void;
}) {
  const imageStyle: CSSProperties = {
    position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain",
  };
  return (
    <>
      <img src={imagePath} alt={alt} onLoad={() => onLeftSettled("ready")}
        onError={() => onLeftSettled("failed")} style={{
        ...imageStyle,
        clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
        transform: `translateX(${PEAR_LEFT_SHOE_OFFSET_PX / scaleX}px)`,
      }} />
      <img src={imagePath} alt="" aria-hidden="true" onLoad={() => onRightSettled("ready")}
        onError={() => onRightSettled("failed")} style={{
        ...imageStyle, clipPath: `inset(0 0 0 ${splitPct}%)`,
      }} />
    </>
  );
}

const avatarImageStyle: CSSProperties = {
  width: "100%",
  height: "100%",
  objectFit: "contain",
  borderRadius: "18px",
  border: "1px solid rgba(80, 60, 40, 0.14)",
  boxShadow: "0 16px 38px rgba(80, 60, 40, 0.18)",
};

const GENERIC_PEAR_FIT_SCALE = 0.92 * 0.92;
const GENERIC_PEAR_DOWNWARD_OFFSET_PX = 8;
const PEAR_BOTTOM_SCALE = 0.97;
const PEAR_BOTTOM_DOWNWARD_OFFSET_PX = 8;
const PEAR_BOTTOM_LEFTWARD_OFFSET_PX = -4;
const PEAR_IVORY_FITTED_TEE_PREVIOUS_SCALE = 0.90;
const PEAR_IVORY_FITTED_TEE_SCALE = 0.80;
const PEAR_IVORY_FITTED_TEE_WIDTH_ADJUSTMENT = 0.98;
// Keep the vertical compensation calibrated at 0.81 for this position adjustment.
const PEAR_IVORY_FITTED_TEE_COMPENSATION_SCALE = 0.81;
const PEAR_IVORY_FITTED_TEE_TRANSLATE_Y_PCT = 100 * 27.72 / 1536;
// Neckline/shoulder reference within the full-canvas Wear PNG, below its top-center origin.
const IVORY_FITTED_TEE_ANCHOR_Y_PCT = 100 * 350 / 1536;

function scaleGenericPearPlacement(placement: OverlayPlacement, slot: Slot): OverlayPlacement {
  const fitScale = slot === "bottom" ? GENERIC_PEAR_FIT_SCALE * PEAR_BOTTOM_SCALE : GENERIC_PEAR_FIT_SCALE;
  const { neckCenter, waist, canvas } = bodyLandmarkProfiles.pear;
  const anchorY = slot === "bottom"
    ? (waist.viewerLeft.y + waist.viewerRight.y) / 2
    : neckCenter.y;
  const { topPct, heightPct } = placement.rect;
  const originY = placement.transformOrigin === "center center" ? heightPct / 2 : 0;
  // Express the anchor in the translated box's coordinate space before rescaling.
  const anchorFromOriginPct = (100 * anchorY / canvas.height - topPct - originY)
    * 100 / heightPct - placement.translateYPct;
  return {
    ...placement,
    scaleX: placement.scaleX * fitScale,
    scaleY: placement.scaleY * fitScale,
    translateYPct: placement.translateYPct + anchorFromOriginPct * (1 - fitScale),
  };
}

interface Props {
  avatarUrl: string;
  avatarGenerationId?: number | null;
  selectedBySlot: SelectedBySlot;
  layerOrder: Slot[];
  width?: number;
  height?: number;
  bodyPreset: BodyPreset; 
}

// Отдельная область для "платья" (которое покрывает и верх, и низ)
const DRESS_RECT = {
  top: 12,
  left: 1, // можно подправить на 10, если нужно ровно по центру как у top
  width: 80,
  height: 70,
};

// Вспомогательная функция: это платье?
function isDress(item: Item) {
  return /dress/i.test(item.name); // ищем "dress" в имени вещи (регистр не важен)
}

// Главный компонент «примерочной»
export default function OutfitPreview(props: Props) {
  const { avatarUrl, selectedBySlot, width = 360, height = 640, bodyPreset } = props;
  const footOcclusion = resolveAppleFootOcclusion(bodyPreset, selectedBySlot.shoes);
  return (
    <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>
      {/* Сам «холст» (канвас) примерочной */}
      <div
        style={{
          position: "relative",
          width: `min(100%, ${width}px)`,
          aspectRatio: `${width} / ${height}`,
          overflow: "hidden",
          borderRadius: "18px",
          background: "transparent",
          flexShrink: 0,
        }}
      >
        {/* Базовый аватар — лежит в нулевом слое (под одеждой) */}
        <div
  style={{
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 0,
  }}
>
  {avatarUrl ? (
    <img
      src={avatarUrl}
      alt="avatar"
      style={avatarImageStyle}
    />
  ) : null}
  {avatarUrl && footOcclusion ? (
    <img
      src={footOcclusion}
      alt=""
      aria-hidden="true"
      style={{
        ...avatarImageStyle,
        position: "absolute",
        inset: 0,
        // Retain the avatar's 1px border box so object-fit uses the identical content box.
        borderColor: "transparent",
        boxShadow: "none",
        pointerEvents: "none",
      }}
    />
  ) : null}
</div>

        {bodyPreset === "pear"
          ? <PearClothingTransition {...props} />
          : renderClothingLayers(props).layers}
      </div>
    </div>
  );
}

function PearClothingTransition(props: Props) {
  const requestedKey = JSON.stringify([
    props.width, props.height, props.layerOrder.map((slot) => props.selectedBySlot[slot]),
  ]);
  const [visible, setVisible] = useState<{ key: string; props: Props } | null>(null);
  const pending = visible?.key !== requestedKey;
  return [
    visible && <PearClothingBatch key={visible.key} {...visible.props} visible />,
    pending && <PearClothingBatch key={requestedKey} {...props} visible={false}
      onReady={() => setVisible({ key: requestedKey, props })} />,
  ];
}

function PearClothingBatch({ visible, onReady, ...props }: Props & {
  visible: boolean;
  onReady?: () => void;
}) {
  const [layerResults, setLayerResults] = useState<Partial<Record<string, GarmentLoadResult>>>({});
  const { layers, canPromote } = renderClothingLayers(props, layerResults, (key, result) => {
    setLayerResults((previous) => previous[key] === result || previous[key] === "failed"
      ? previous : { ...previous, [key]: result });
  });
  useLayoutEffect(() => {
    if (!visible && canPromote) onReady?.();
  }, [visible, canPromote, onReady]);
  return <div aria-hidden={!visible || undefined} style={{
    position: "absolute", inset: 0, opacity: visible ? 1 : 0, pointerEvents: "none",
  }}>{layers}</div>;
}

function renderClothingLayers({
  avatarUrl, avatarGenerationId, selectedBySlot, layerOrder, width = 360, height = 640, bodyPreset,
}: Props, layerResults: Partial<Record<string, GarmentLoadResult>> = {},
  markSettled?: (key: string, result: GarmentLoadResult) => void) {
  let canPromote = true;
  function trackLayer(key: string) {
    if (!markSettled) return undefined;
    const result = layerResults[key];
    if (result !== "ready" && result !== "usable-fallback") canPromote = false;
    return (result: GarmentLoadResult) => markSettled(key, result);
  }
  const layers = layerOrder.map((slot, i) => {
    const item = selectedBySlot[slot]; // берём вещь для текущего слота
    if (!item) return null; // если ничего не надето — пропускаем

   const presetRects = LAYOUT_PRESETS[bodyPreset];

const rect =
  slot === "top" && isDress(item)
    ? DRESS_RECT
    : presetRects[slot as keyof typeof presetRects]; // иначе — преднастройки для слота

    if (!rect) return null; // на случай, если слота нет в преднастройках

    const fallbackPlacement: OverlayPlacement = {
      rect: {
        topPct: rect.top,
        leftPct: rect.left,
        widthPct: rect.width,
        heightPct: rect.height,
      },
      translateXPct: 0,
      translateYPct: 0,
      scaleX: 1,
      scaleY: 1,
      transformOrigin: "center center",
      zIndex: i + 1,
    };
    const usePearShoePlacement = bodyPreset === "pear" && item.category === "shoes";
    const resolvedPlacement = usePearShoePlacement
      ? resolvePearShoePlacement(item, fallbackPlacement)
      : resolveOverlayPlacement(item, bodyPreset, fallbackPlacement);
    let { placement, imagePath, source } = resolvedPlacement;
    const pearShoeReference = "reference" in resolvedPlacement ? resolvedPlacement.reference : undefined;
    const topWarpConfig = resolveTopWarpConfig(item.id, bodyPreset);
    const usePearAffine = bodyPreset === "pear" && item.category !== "shoes";
    const usePearTeeAdjustments = usePearAffine
      && slot === "top" && item.category === "top" && item.id === "ivory_fitted_tee";
    const rectangleSource = bodyPreset === "apple" || usePearAffine
      ? resolveOverlayPlacement(item, "rectangle", fallbackPlacement)
      : null;
    if (topWarpConfig && rectangleSource?.source === "manifest") {
      const warpBox = overlayPlacementStyle({
        rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
        translateXPct: 0,
        translateYPct: 0,
        scaleX: 1,
        scaleY: 1,
        transformOrigin: "center top",
        zIndex: resolveOverlayZIndex(item, selectedBySlot, rectangleSource.placement.zIndex),
      });
      return (
        <div key={`${slot}_${item.id}`} style={warpBox}>
          <TopWarpLayer
            config={topWarpConfig}
            sourceUrl={rectangleSource.imagePath}
            sourcePlacement={rectangleSource.placement}
            avatarGenerationId={avatarGenerationId}
            avatarUrl={avatarUrl}
            alt={item.name}
          />
        </div>
      );
    }
    if (bodyPreset === "apple" && item.category === "shoes"
      && source !== "manifest"
      && rectangleSource?.source === "manifest") {
      placement = rectangleSource.placement;
      imagePath = rectangleSource.imagePath;
    }
    let applyPearContour = false;
    let applyGenericPearOffset = false;
    if ((bodyPreset === "apple" || usePearAffine) && item.category !== "shoes"
      && rectangleSource?.source === "manifest") {
      const affine = calculateAdaptiveAffinePlacement({
        calibratedPlacement: rectangleSource.placement,
        category: item.category === "top"
          ? "tops"
          : item.category === "bottom"
            ? "bottoms"
            : item.category,
        fitIntent: item.fitIntent ?? "regular",
        sourceBodyPreset: "rectangle",
        destinationBodyPreset: usePearAffine ? "pear" : "apple",
        sourceLandmarks: bodyLandmarkProfiles.rectangle,
        destinationLandmarks: usePearAffine
          ? bodyLandmarkProfiles.pear
          : bodyLandmarkProfiles.apple,
      });
      if (affine.status === "accepted") {
        applyPearContour = usePearTeeAdjustments;
        applyGenericPearOffset = usePearAffine && !usePearTeeAdjustments;
        placement = usePearTeeAdjustments
          ? {
              ...affine.placement,
              scaleX: affine.placement.scaleX * PEAR_IVORY_FITTED_TEE_SCALE
                * PEAR_IVORY_FITTED_TEE_WIDTH_ADJUSTMENT,
              scaleY: affine.placement.scaleY * PEAR_IVORY_FITTED_TEE_SCALE,
              translateYPct: affine.placement.translateYPct
                + IVORY_FITTED_TEE_ANCHOR_Y_PCT * affine.placement.scaleY
                * (PEAR_IVORY_FITTED_TEE_PREVIOUS_SCALE - PEAR_IVORY_FITTED_TEE_COMPENSATION_SCALE)
                + PEAR_IVORY_FITTED_TEE_TRANSLATE_Y_PCT,
            }
          : usePearAffine
            ? scaleGenericPearPlacement(affine.placement, item.category)
            : affine.placement;
        imagePath = rectangleSource.imagePath;
      } else if (bodyPreset === "apple") {
        placement = rectangleSource.placement;
        imagePath = rectangleSource.imagePath;
      }
    }
    const box = overlayPlacementStyle({
      ...placement,
      zIndex: resolveOverlayZIndex(item, selectedBySlot, placement.zIndex),
    });
    const pearBottomOffset = item.category === "bottom"
      ? `translate(${PEAR_BOTTOM_LEFTWARD_OFFSET_PX}px, ${PEAR_BOTTOM_DOWNWARD_OFFSET_PX}px) `
      : "";
    const pearBottomMode = applyGenericPearOffset && item.category === "bottom"
      ? pearBottomDeformation(item.id)
      : undefined;
    const applyPearStripedTopContour = applyGenericPearOffset && item.category === "top"
      && item.id === "forest_green_striped_oversized_long_sleeve"
      && imagePath === "/images/tops/forest_green_striped_oversized_long_sleeve_overlay.png"
      && placement.rect.widthPct === 100 && placement.rect.heightPct === 100
      && width * 1536 === height * 1024;
    const pearUpperContour = applyGenericPearOffset
      && placement.rect.widthPct === 100 && placement.rect.heightPct === 100
      && width * 1536 === height * 1024
      ? item.category === "top" && item.id === "gray_sweater" && imagePath === "/images/tops/gray_sweater.png"
        ? "gray"
        : item.category === "outerwear" && item.id === "oversized_red_plaid_shirt"
          && imagePath === "/images/outerwear/oversized_red_plaid_shirt_overlay.png"
          ? "plaid"
          : item.category === "outerwear" && item.id === "oversized_chocolate_leather_jacket"
            && imagePath === "/images/outerwear/oversized_chocolate_leather_jacket_overlay.png"
            ? "jacket"
            : undefined
      : undefined;
    const splitPearShoe = pearShoeReference && placement.scaleX > 0;
    const onLayerSettled = trackLayer(slot);
    const onRightShoeSettled = splitPearShoe ? trackLayer(`${slot}:right`) : undefined;

    // Рисуем контейнер вещи и саму картинку внутри
    return (
      <div key={`${slot}_${item.id}`} style={applyGenericPearOffset
        ? { ...box, transform: `${pearBottomOffset}translateY(${GENERIC_PEAR_DOWNWARD_OFFSET_PX}px) ${box.transform}` }
        : box}>
        {pearShoeReference && splitPearShoe ? (
          <PearShoeLayer key={`pear-shoe-left-v5:${imagePath}`} imagePath={imagePath} alt={item.name}
            onLeftSettled={onLayerSettled!} onRightSettled={onRightShoeSettled!}
            splitPct={50 * (pearShoeReference.ankle.viewerLeft.x + pearShoeReference.ankle.viewerRight.x)
              / pearShoeReference.canvas.width}
            scaleX={placement.scaleX} />
        ) : applyPearContour || applyPearStripedTopContour || pearUpperContour ? (
          <PearTeeContour imagePath={imagePath} alt={item.name}
            key={applyPearStripedTopContour
              ? JSON.stringify(["striped-top-contour-v2", item.id, bodyPreset, imagePath, box.transform, width, height])
              : pearUpperContour
                ? JSON.stringify([pearUpperContour === "jacket" ? "pear-upper-contour-v5"
                  : pearUpperContour === "plaid" ? "pear-upper-contour-v8" : "pear-upper-contour-v5",
                  pearUpperContour, item.id, bodyPreset, imagePath, box.transform, width, height])
                : undefined}
            stripedTop={applyPearStripedTopContour}
            upperContour={pearUpperContour}
            onSettled={onLayerSettled}
            maxRenderedWidth={Math.min(width, height * 1024 / 1536) * placement.scaleX} />
        ) : pearBottomMode
          && placement.rect.widthPct === 100 && placement.rect.heightPct === 100
          && width * 1536 === height * 1024 ? (
          <PearJeansStretch key={imagePath} imagePath={imagePath} alt={item.name} mode={pearBottomMode}
            onSettled={onLayerSettled} />
        ) : <img
          key={usePearShoePlacement ? imagePath : undefined}
          src={imagePath}
          alt={item.name}
          onLoad={onLayerSettled ? () => onLayerSettled(source === "fallback" ? "usable-fallback" : "ready") : undefined}
          onError={onLayerSettled ? () => onLayerSettled("failed") : undefined}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain", // вписываем вещь в область без обрезки
            objectPosition: "center",
          }}
        />}
      </div>
    );
  });
  return { layers, canPromote };
}

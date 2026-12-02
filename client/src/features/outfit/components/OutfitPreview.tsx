// Импортируем типы для строгой типизации пропсов
import type { Item, Slot, SelectedBySlot } from "../types";
import type { CSSProperties } from "react";
import { LAYOUT_PRESETS } from "../../../config/layoutPresets";
import type { BodyPreset } from "../../../config/bodyPresets";
import { bodyLandmarkProfiles } from "../../../config/bodyLandmarkProfiles";
import {
  overlayPlacementStyle,
  resolveOverlayPlacement,
  resolveOverlayZIndex,
  type OverlayPlacement,
} from "../../../config/overlayPlacements";
import { resolveTopWarpConfig } from "../appleTopWarpConfigs";
import { calculateAdaptiveAffinePlacement } from "../adaptiveAffinePlacement";
import TopWarpLayer from "./TopWarpLayer";
import { resolveAppleFootOcclusion } from "../appleFootOcclusion";

const avatarImageStyle: CSSProperties = {
  width: "100%",
  height: "100%",
  objectFit: "contain",
  borderRadius: "18px",
  border: "1px solid rgba(80, 60, 40, 0.14)",
  boxShadow: "0 16px 38px rgba(80, 60, 40, 0.18)",
};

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
export default function OutfitPreview({
  avatarUrl,
  avatarGenerationId,
  selectedBySlot,
  layerOrder,
  width = 360, // дефолтная ширина холста, если не передали
  height = 640, // дефолтная высота холста
  bodyPreset,
}: Props) {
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

        {/* Рендер слоёв одежды в заданном порядке */}
        {layerOrder.map((slot, i) => {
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
          let { placement, imagePath, source } = resolveOverlayPlacement(item, bodyPreset, fallbackPlacement);
          const topWarpConfig = resolveTopWarpConfig(item.id, bodyPreset);
          const rectangleSource = bodyPreset === "apple"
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
          if (bodyPreset === "apple" && item.category !== "shoes"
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
              destinationBodyPreset: "apple",
              sourceLandmarks: bodyLandmarkProfiles.rectangle,
              destinationLandmarks: bodyLandmarkProfiles.apple,
            });
            placement = affine.status === "accepted"
              ? affine.placement
              : rectangleSource.placement;
            imagePath = rectangleSource.imagePath;
          }
          const box = overlayPlacementStyle({
            ...placement,
            zIndex: resolveOverlayZIndex(item, selectedBySlot, placement.zIndex),
          });

          // Рисуем контейнер вещи и саму картинку внутри
          return (
            <div key={`${slot}_${item.id}`} style={box}>
              <img
                src={imagePath}
                alt={item.name}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain", // вписываем вещь в область без обрезки
                  objectPosition: "center",
                }}
              />
            </div>
          );
        })}

      </div>
    </div>
  );
}

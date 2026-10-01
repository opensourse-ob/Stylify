import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import {
  ITEM_OVERLAY_PLACEMENTS,
  overlayPlacementStyle,
  resolveBodyPlacement,
  resolveOverlayPlacement,
  type OverlayPlacement,
} from "../../client/src/config/overlayPlacements";
const requireFromClient = createRequire(resolve(process.cwd(), "../client/package.json"));
(globalThis as any).React = requireFromClient("react");

async function loadOutfitPreview() {
  const componentPath = resolve(
    process.cwd(),
    "../client/src/features/outfit/components/OutfitPreview.tsx"
  );
  return (await import(componentPath)).default as (props: any) => any;
}

const fallback: OverlayPlacement = {
  rect: { topPct: 11, leftPct: 10, widthPct: 80, heightPct: 55 },
  translateXPct: 0,
  translateYPct: 0,
  scaleX: 1,
  scaleY: 1,
  transformOrigin: "center center",
  zIndex: 2,
};

const fittedTee = {
  id: "ivory_fitted_tee",
  image: "/images/tops/ivory_fitted_tee.png",
};

test("Rectangle resolves to the exact verified fitted-tee placement", () => {
  const result = resolveOverlayPlacement(fittedTee, "rectangle", fallback);
  assert.equal(result.source, "manifest");
  assert.deepEqual(result.placement, ITEM_OVERLAY_PLACEMENTS.ivory_fitted_tee.bodyPresets?.rectangle);
  assert.deepEqual(overlayPlacementStyle(result.placement), {
    position: "absolute",
    top: "0%",
    left: "0%",
    width: "100%",
    height: "100%",
    transform: "translate(0.3%, 4.5%) scale(0.64, 0.63)",
    transformOrigin: "center top",
    zIndex: 2,
  });
});

for (const bodyPreset of ["pear", "hourglass", "apple"] as const) {
  test(`${bodyPreset} uses its supplied legacy fallback`, () => {
    const result = resolveOverlayPlacement(fittedTee, bodyPreset, fallback);
    assert.equal(result.source, "fallback");
    assert.deepEqual(result.placement, fallback);
  });
}

test("missing or mismatched item IDs use the supplied legacy fallback", () => {
  for (const id of ["", "ivory_fitted_tee_copy"]) {
    const result = resolveOverlayPlacement({ ...fittedTee, id }, "rectangle", fallback);
    assert.equal(result.source, "fallback");
    assert.deepEqual(result.placement, fallback);
  }
});

test("a mismatched image path uses the supplied legacy fallback", () => {
  for (const image of [
    "/images/tops/ivory_fitted_tee.png.backup",
    "/other/ivory_fitted_tee.png",
  ]) {
    const result = resolveOverlayPlacement({ ...fittedTee, image }, "rectangle", fallback);
    assert.equal(result.source, "fallback");
    assert.deepEqual(result.placement, fallback);
  }
});

test("a verified base supports future configurations without a body override", () => {
  const verifiedBase: OverlayPlacement = {
    ...fallback,
    translateYPct: 2,
  };
  assert.deepEqual(resolveBodyPlacement({
    expectedImagePath: "/images/tops/future.png",
    base: verifiedBase,
  }, "apple"), verifiedBase);
});

test("unconfigured items preserve the supplied legacy fallback placement", () => {
  const result = resolveOverlayPlacement({
    id: "top_007",
    image: "/images/tops/ivory_serenity_tee.png",
  }, "apple", fallback);
  assert.equal(result.source, "fallback");
  assert.deepEqual(result.placement, fallback);
});

test("OutfitPreview has no filename-specific fitted-tee conditional", () => {
  const source = readFileSync(
    resolve(process.cwd(), "../client/src/features/outfit/components/OutfitPreview.tsx"),
    "utf8"
  );
  assert.equal(source.includes("includes(\"ivory_fitted_tee.png\")"), false);
  assert.equal(source.includes("includes('ivory_fitted_tee.png')"), false);
});

test("OutfitPreview omits an empty avatar image without removing its stable layers", async () => {
  const OutfitPreview = await loadOutfitPreview();
  const preview = OutfitPreview({
    avatarUrl: "",
    selectedBySlot: {
      top: {
        id: "ivory_fitted_tee",
        name: "Ivory Fitted Tee",
        category: "top",
        image: "/images/tops/ivory_fitted_tee.png",
      },
    },
    layerOrder: ["top"],
    width: 360,
    height: 640,
    bodyPreset: "hourglass",
  }) as any;

  const canvas = preview.props.children;
  const [avatarLayer, clothingLayers] = canvas.props.children;
  assert.equal(avatarLayer.props.children, null);
  assert.equal(clothingLayers.length, 1);
  assert.equal(canvas.props.style.aspectRatio, "360 / 640");
});

test("OutfitPreview renders the avatar image when a URL is available", async () => {
  const OutfitPreview = await loadOutfitPreview();
  const preview = OutfitPreview({
    avatarUrl: "blob:test-avatar",
    selectedBySlot: {},
    layerOrder: [],
    bodyPreset: "hourglass",
  }) as any;

  const canvas = preview.props.children;
  const [avatarLayer] = canvas.props.children;
  assert.equal(avatarLayer.props.children.type, "img");
  assert.equal(avatarLayer.props.children.props.src, "blob:test-avatar");
});

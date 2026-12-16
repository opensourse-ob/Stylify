import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import { resolveAppleFootOcclusion } from "../../client/src/features/outfit/appleFootOcclusion";
import {
  ITEM_OVERLAY_PLACEMENTS,
  isItemReadyForPreset,
  overlayPlacementStyle,
  resolveCatalogImagePath,
  resolveBodyPlacement,
  resolveOverlayPlacement,
  resolveOverlayZIndex,
  type OverlayPlacement,
} from "../../client/src/config/overlayPlacements";
import { demoCatalog } from "../../client/src/demo/catalog";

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
  image: "/images/catalog/tops/ivory_fitted_tee.png",
};

const baggyBlueJeans = {
  id: "bottom_001",
  image: "/images/catalog/bottoms/jeans_baggy_fall_blue.png",
};

async function renderItemLayer(item: any, bodyPreset: "rectangle" | "pear" | "hourglass" | "apple") {
  const OutfitPreview = await loadOutfitPreview();
  const preview = OutfitPreview({
    avatarUrl: "blob:test-avatar",
    avatarGenerationId: bodyPreset === "apple" ? 36 : 34,
    selectedBySlot: { [item.category]: item },
    layerOrder: [item.category],
    bodyPreset,
  }) as any;
  return preview.props.children.props.children[1][0];
}

test("catalog readiness requires an exact identity with a Rectangle placement", () => {
  assert.equal(isItemReadyForPreset(fittedTee, "rectangle"), true);
  assert.equal(isItemReadyForPreset(baggyBlueJeans, "rectangle"), true);
  assert.equal(isItemReadyForPreset({
    id: "oversized_chocolate_leather_jacket",
    image: "/images/catalog/outerwear/oversized_chocolate_leather_jacket.png",
  }, "rectangle"), true);

  assert.equal(isItemReadyForPreset({ ...fittedTee, id: "legacy_top" }, "rectangle"), false);
  assert.equal(isItemReadyForPreset({
    ...fittedTee,
    image: "/images/tops/not-the-fitted-tee.png",
  }, "rectangle"), false);
  assert.equal(isItemReadyForPreset(fittedTee, "pear"), false);
});

test("catalog resolution keeps the clean product asset separate", () => {
  assert.equal(resolveCatalogImagePath({
    id: "bottom_001",
    image: "/images/bottoms/jeans_baggy_fall_blue.png",
  }), "/images/catalog/bottoms/jeans_baggy_fall_blue.png");
});

function placementWithoutImage(configured: { overlayImagePath?: string } & OverlayPlacement) {
  const { overlayImagePath: _overlayImagePath, ...placement } = configured;
  return placement;
}

test("Rectangle resolves the baggy-jeans image separately while preserving placement", () => {
  const result = resolveOverlayPlacement(baggyBlueJeans, "rectangle", fallback);
  assert.equal(result.source, "manifest");
  assert.equal(
    result.imagePath,
    "/images/overlays/rectangle/bottoms/jeans_baggy_fall_blue.png"
  );
  assert.deepEqual(
    result.placement,
    placementWithoutImage(ITEM_OVERLAY_PLACEMENTS.bottom_001.bodyPresets!.rectangle!)
  );
  assert.deepEqual(overlayPlacementStyle(result.placement), {
    position: "absolute",
    top: "0%",
    left: "0%",
    width: "100%",
    height: "100%",
    transform: "translate(0%, 0%) scale(1, 1)",
    transformOrigin: "center top",
    zIndex: 1,
  });
});

test("baggy-jeans placement requires the exact item ID and image path", () => {
  for (const item of [
    { ...baggyBlueJeans, id: "bottom_001_copy" },
    { ...baggyBlueJeans, image: "/images/catalog/bottoms/jeans_baggy_fall_blue.png.backup" },
  ]) {
    const result = resolveOverlayPlacement(item, "rectangle", fallback);
    assert.equal(result.source, "fallback");
    assert.deepEqual(result.placement, fallback);
    assert.equal(result.imagePath, item.image);
  }
});

test("only the exact fitted-tee and baggy-jeans pair raises the jeans above the tee", () => {
  const selectedPair = {
    top: fittedTee,
    bottom: baggyBlueJeans,
  };
  assert.equal(resolveOverlayZIndex(baggyBlueJeans, selectedPair, 1), 3);
  assert.equal(resolveOverlayZIndex(fittedTee, selectedPair, 2), 2);

  assert.equal(resolveOverlayZIndex(baggyBlueJeans, {
    ...selectedPair,
    top: { id: "top_007", image: "/images/tops/ivory_serenity_tee.png" },
  }, 1), 1);
  assert.equal(resolveOverlayZIndex({
    id: "bottom_002",
    image: "/images/bottoms/jeans_skinny_blue.png",
  }, {
    ...selectedPair,
    bottom: { id: "bottom_002", image: "/images/bottoms/jeans_skinny_blue.png" },
  }, 1), 1);
});

for (const bodyPreset of ["pear", "hourglass", "apple"] as const) {
  test(`baggy jeans use the supplied legacy fallback for ${bodyPreset}`, () => {
    const result = resolveOverlayPlacement(baggyBlueJeans, bodyPreset, fallback);
    assert.equal(result.source, "fallback");
    assert.deepEqual(result.placement, fallback);
    assert.equal(result.imagePath, baggyBlueJeans.image);
  });
}

test("Rectangle resolves the fitted-tee image separately while preserving placement", () => {
  const result = resolveOverlayPlacement(fittedTee, "rectangle", fallback);
  assert.equal(result.source, "manifest");
  assert.deepEqual(
    result.placement,
    placementWithoutImage(ITEM_OVERLAY_PLACEMENTS.ivory_fitted_tee.bodyPresets!.rectangle!)
  );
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
    catalogImagePath: "/images/tops/future.png",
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
  assert.equal(source.includes("jeans_baggy_fall_blue"), false);
});

test("Rectangle baggy-jeans overlay has the approved RGBA geometry", () => {
  const png = readFileSync(
    resolve(
      process.cwd(),
      "../client/public/images/overlays/rectangle/bottoms/jeans_baggy_fall_blue.png"
    )
  );
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.toString("ascii", 12, 16), "IHDR");
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 1536);
  assert.equal(png[25], 6);
});

test("OutfitPreview layers only the exact tucked pair with jeans above the tee", async () => {
  const OutfitPreview = await loadOutfitPreview();
  const item = (identity: typeof fittedTee, category: "top" | "bottom") => ({
    ...identity,
    name: identity.id,
    category,
  });
  const renderLayers = (top: typeof fittedTee) => {
    const preview = OutfitPreview({
      avatarUrl: "blob:test-avatar",
      selectedBySlot: {
        top: item(top, "top"),
        bottom: item(baggyBlueJeans, "bottom"),
      },
      layerOrder: ["bottom", "top"],
      bodyPreset: "rectangle",
    }) as any;
    return preview.props.children.props.children[1];
  };

  const pairedLayers = renderLayers(fittedTee);
  assert.equal(pairedLayers[0].props.style.zIndex, 3);
  assert.equal(pairedLayers[1].props.style.zIndex, 2);

  const defaultLayers = renderLayers({
    id: "top_007",
    image: "/images/tops/ivory_serenity_tee.png",
  });
  assert.equal(defaultLayers[0].props.style.zIndex, 1);
  assert.equal(defaultLayers[1].props.style.zIndex, 2);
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
  assert.deepEqual(avatarLayer.props.children, [null, null]);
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
  assert.equal(avatarLayer.props.children[0].type, "img");
  assert.equal(avatarLayer.props.children[0].props.src, "blob:test-avatar");
});

test("OutfitPreview preserves the exact Rectangle manifest placement", async () => {
  const item = { ...fittedTee, name: "Ivory Fitted Tee", category: "top", fitIntent: "fitted" };
  const layer = await renderItemLayer(item, "rectangle");
  const expected = placementWithoutImage(
    ITEM_OVERLAY_PLACEMENTS.ivory_fitted_tee.bodyPresets!.rectangle!
  );
  assert.deepEqual(layer.props.style, overlayPlacementStyle(expected));
});

test("OutfitPreview keeps Gray Apple on its specialized warp", async () => {
  const layer = await renderItemLayer({
    id: "gray_sweater", name: "Gray Sweater", category: "top",
    image: "/images/catalog/tops/gray_sweater.png", fitIntent: "oversized",
  }, "apple");
  assert.equal(layer.props.children.type.name, "TopWarpLayer");
  assert.equal(layer.props.children.props.config.cacheVersion, 6);
});

test("OutfitPreview keeps Green Apple on its specialized warp", async () => {
  const layer = await renderItemLayer({
    id: "forest_green_striped_oversized_long_sleeve", name: "Green Long Sleeve",
    category: "top", fitIntent: "oversized",
    image: "/images/catalog/tops/forest_green_striped_oversized_long_sleeve.png",
  }, "apple");
  assert.equal(layer.props.children.type.name, "TopWarpLayer");
  assert.equal(layer.props.children.props.config.cacheVersion, 18);
});

test("OutfitPreview applies affine placement to the fitted tee on Apple", async () => {
  const layer = await renderItemLayer({
    ...fittedTee, name: "Ivory Fitted Tee", category: "top", fitIntent: "fitted",
  }, "apple");
  assert.equal(layer.props.children.type, "img");
  assert.equal(layer.props.children.props.src, "/images/tops/ivory_fitted_tee.png");
  assert.equal(layer.props.style.transform,
    "translate(0.59296875%, 3.7838541666666656%) scale(0.8, 0.6862242562929062)");
});

test("OutfitPreview applies affine placement to baggy jeans on Apple", async () => {
  const layer = await renderItemLayer({
    ...baggyBlueJeans, name: "Baggy Dark Blue Jeans", category: "bottom", fitIntent: "relaxed",
  }, "apple");
  assert.equal(layer.props.children.props.src,
    "/images/overlays/rectangle/bottoms/jeans_baggy_fall_blue.png");
  assert.equal(layer.props.style.transform,
    "translate(0%, 0.846354166666663%) scale(1.28, 1.0232876712328767)");
});

test("OutfitPreview applies affine placement to oversized outerwear on Apple", async () => {
  const item = {
    id: "oversized_chocolate_leather_jacket", name: "Chocolate Jacket",
    category: "outerwear", fitIntent: "oversized",
    image: "/images/catalog/outerwear/oversized_chocolate_leather_jacket.png",
  };
  const layer = await renderItemLayer(item, "apple");
  assert.equal(layer.props.children.props.src,
    "/images/outerwear/oversized_chocolate_leather_jacket_overlay.png");
  assert.equal(layer.props.style.transform,
    "translate(0.29296875%, -0.7161458333333343%) scale(1.131, 1.045675057208238)");
});

test("Apple shoes use their body-specific full-canvas Wear asset", async () => {
  const item = {
    id: "camel_short_shearling_boots", name: "Camel Short Shearling Boots",
    category: "shoes", fitIntent: "regular",
    image: "/images/catalog/shoes/camel_short_shearling_boots.png",
  };
  const layer = await renderItemLayer(item, "apple");
  assert.equal(layer.props.children.type, "img");
  assert.equal(layer.props.children.props.src,
    "/images/shoes/camel_boots_apple_wear.png");
  assert.equal(layer.props.style.transform, "translate(0%, 0%) scale(1, 1)");
});

test("Rectangle shoes retain their exact calibrated image placement", async () => {
  const item = {
    id: "black_wavy_sole_sneakers", name: "Black Wavy-Sole Sneakers",
    category: "shoes", fitIntent: "regular",
    image: "/images/catalog/shoes/black_wavy_sole_sneakers_catalog.png",
  };
  const layer = await renderItemLayer(item, "rectangle");
  assert.equal(layer.props.children.type, "img");
  assert.equal(layer.props.children.props.src, "/images/shoes/black_wavy_sole_sneakers_worn.png");
  assert.equal(layer.props.style.transform, "translate(0%, 0%) scale(1, 1)");
});

test("shoe assets resolve by preset while catalog thumbnails and other preset fallbacks stay unchanged", async () => {
  const cases = [
    {
      id: "black_wavy_sole_sneakers",
      image: "/images/catalog/shoes/black_wavy_sole_sneakers_catalog.png",
      apple: "/images/shoes/black_sneakers_apple_wear.png",
      rectangle: "/images/shoes/black_wavy_sole_sneakers_worn.png",
    },
    {
      id: "camel_short_shearling_boots",
      image: "/images/catalog/shoes/camel_short_shearling_boots.png",
      apple: "/images/shoes/camel_boots_apple_wear.png",
      rectangle: "/images/shoes/camel_short_shearling_boots_overlay.png",
    },
  ];
  for (const shoe of cases) {
    assert.equal(resolveCatalogImagePath(shoe), shoe.image);
    for (const preset of ["apple", "rectangle"] as const) {
      const resolved = resolveOverlayPlacement(shoe, preset, fallback);
      assert.equal(resolved.source, "manifest");
      assert.equal(resolved.imagePath, shoe[preset]);
      assert.deepEqual(resolved.placement.rect, { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 });
      assert.equal(resolved.placement.translateXPct, 0);
      assert.equal(resolved.placement.translateYPct, 0);
      assert.equal(resolved.placement.scaleX, 1);
      assert.equal(resolved.placement.scaleY, 1);
      const layer = await renderItemLayer({ ...shoe, name: "Display name is not an asset key", category: "shoes", fitIntent: "regular" }, preset);
      assert.equal(layer.props.children.type, "img");
      assert.equal(layer.props.children.props.src, shoe[preset]);
    }
    for (const preset of ["pear", "hourglass"] as const) {
      const resolved = resolveOverlayPlacement(shoe, preset, fallback);
      assert.equal(resolved.source, "fallback");
      assert.equal(resolved.imagePath, shoe.image);
      assert.deepEqual(resolved.placement, fallback);
    }
  }
});

test("Apple foot occlusion is conditional and shares the avatar content box beneath shoes", async () => {
  const OutfitPreview = await loadOutfitPreview();
  const shoes = [
    { id: "black_wavy_sole_sneakers", image: "/images/catalog/shoes/black_wavy_sole_sneakers_catalog.png", category: "shoes" as const },
    { id: "camel_short_shearling_boots", image: "/images/catalog/shoes/camel_short_shearling_boots.png", category: "shoes" as const },
  ];
  for (const shoe of shoes) {
    assert.equal(resolveAppleFootOcclusion("apple", shoe), "/images/shoes/apple_feet_occlusion.png");
    for (const preset of ["rectangle", "pear", "hourglass"] as const) assert.equal(resolveAppleFootOcclusion(preset, shoe), null);
    assert.equal(resolveAppleFootOcclusion("apple", { ...shoe, image: "/unmatched.png" }), null);
    const preview = OutfitPreview({ avatarUrl: "blob:test-avatar", selectedBySlot: { shoes: shoe }, layerOrder: ["shoes"], bodyPreset: "apple" }) as any;
    const [avatarLayer, shoeLayers] = preview.props.children.props.children;
    const [avatar, patch] = avatarLayer.props.children;
    assert.equal(patch.props.src, "/images/shoes/apple_feet_occlusion.png");
    for (const key of ["width", "height", "objectFit", "border", "borderRadius"] as const) assert.equal(patch.props.style[key], avatar.props.style[key]);
    assert.equal(patch.props.style.borderColor, "transparent");
    assert.equal(patch.props.style.inset, 0);
    assert.equal(avatarLayer.props.style.zIndex, 0);
    assert.ok(shoeLayers[0].props.style.zIndex > avatarLayer.props.style.zIndex);
    const withoutAvatar = OutfitPreview({ avatarUrl: "", selectedBySlot: { shoes: shoe }, layerOrder: ["shoes"], bodyPreset: "apple" }) as any;
    assert.equal(withoutAvatar.props.children.props.children[0].props.children[1], null);
  }
  assert.equal(resolveAppleFootOcclusion("apple", undefined), null);
  assert.equal(resolveAppleFootOcclusion("apple", { ...shoes[0], id: "unsupported" }), null);
  const noShoes = OutfitPreview({ avatarUrl: "blob:test-avatar", selectedBySlot: {}, layerOrder: ["shoes"], bodyPreset: "apple" }) as any;
  assert.equal(noShoes.props.children.props.children[0].props.children[1], null);
});

test("OutfitPreview affine fallback uses the original Rectangle placement", async () => {
  const item = {
    ...fittedTee, name: "Ivory Fitted Tee", category: "top", fitIntent: "invalid",
  };
  const layer = await renderItemLayer(item, "apple");
  const original = placementWithoutImage(
    ITEM_OVERLAY_PLACEMENTS.ivory_fitted_tee.bodyPresets!.rectangle!
  );
  assert.deepEqual(layer.props.style, overlayPlacementStyle(original));
});

test("OutfitPreview routes Pear through the clothing transition and keeps Hourglass on its fallback", async () => {
  const item = { ...fittedTee, name: "Ivory Fitted Tee", category: "top", fitIntent: "fitted" };
  const OutfitPreview = await loadOutfitPreview();
  const preview = OutfitPreview({
    avatarUrl: "blob:test-avatar",
    selectedBySlot: { top: item },
    layerOrder: ["top"],
    bodyPreset: "pear",
  }) as any;
  const transition = preview.props.children.props.children[1];
  assert.equal(transition.type.name, "PearClothingTransition");
  assert.equal(transition.props.selectedBySlot.top, item);

  const hourglassLayer = await renderItemLayer(item, "hourglass");
  assert.equal(hourglassLayer.props.style.transform, "translate(0%, 0%) scale(1, 1)");
  assert.equal(hourglassLayer.props.children.props.src, item.image);
});

test("OutfitPreview affine rendering does not alter catalog image identity", async () => {
  const item = { ...fittedTee, name: "Ivory Fitted Tee", category: "top", fitIntent: "fitted" };
  await renderItemLayer(item, "apple");
  assert.equal(item.image, "/images/catalog/tops/ivory_fitted_tee.png");
});

test("top-warp cache identity changes with only the avatar generation ID", async () => {
  const { topWarpCacheKey } = await import(
    "../../client/src/features/outfit/topWarpEngine.js"
  );
  const config = {
    itemId: "gray_sweater",
    destinationPreset: "apple" as const,
    cacheVersion: 6,
    triangles: [],
  };
  const placement = {
    rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
    translateXPct: 0,
    translateYPct: 0,
    scaleX: 1,
    scaleY: 1,
    transformOrigin: "center top" as const,
    zIndex: 3,
  };

  assert.notEqual(
    topWarpCacheKey(config, "/images/tops/gray_sweater.png", placement, 34),
    topWarpCacheKey(config, "/images/tops/gray_sweater.png", placement, 36)
  );
  assert.notEqual(
    topWarpCacheKey(config, "/images/tops/gray_sweater.png", placement, null, "blob:avatar-one"),
    topWarpCacheKey(config, "/images/tops/gray_sweater.png", placement, null, "blob:avatar-two")
  );
});

test("guest catalog uses shipped thumbnails and Rectangle Wear layers", async () => {
  assert.equal(demoCatalog.length, 10);
  assert.deepEqual(new Set(demoCatalog.map(item => item.category)), new Set(["top", "bottom", "outerwear", "shoes"]));
  const publicDirectory = resolve(process.cwd(), "../client/public");
  assert.ok(existsSync(resolve(publicDirectory, "rectangle_type.png")));
  for (const item of demoCatalog) {
    const placement = resolveOverlayPlacement(item, "rectangle", fallback);
    assert.equal(placement.source, "manifest", item.id);
    assert.notEqual(placement.imagePath, item.image, item.id);
    assert.ok(existsSync(resolve(publicDirectory, `.${item.image}`)), item.image);
    assert.ok(existsSync(resolve(publicDirectory, `.${placement.imagePath}`)), placement.imagePath);
    const layer = await renderItemLayer(item, "rectangle");
    assert.equal(layer.props.children.props.src, placement.imagePath, item.id);
  }
});

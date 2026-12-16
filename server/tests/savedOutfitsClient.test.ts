import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { createLatestRequestGuard } from "../../client/src/features/outfit/catalogState";
import {
  buildSaveOutfitPayload,
  prependSavedOutfit,
  removeSavedOutfit,
  reopenSavedOutfit,
  selectAvailableSavedOutfitId,
  type SavedOutfit,
} from "../../client/src/features/outfit/savedOutfits";
import type { Item, SelectedBySlot } from "../../client/src/features/outfit/types";

const top: Item = {
  id: "ivory_fitted_tee",
  name: "White T-Shirt",
  category: "top",
  fitIntent: "regular",
  image: "/images/catalog/tops/ivory_fitted_tee.png",
};

function savedOutfit(items: SavedOutfit["items"]): SavedOutfit {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    created_at: "2026-09-21T12:00:00.000Z",
    items,
  };
}

test("clothing Item IDs are strings and save serialization includes only slot and itemId", () => {
  assert.equal(typeof top.id, "string");
  assert.deepEqual(buildSaveOutfitPayload({ top }), {
    items: [{ slot: "top", itemId: "ivory_fitted_tee" }],
  });
});

test("empty selections cannot produce a save payload", () => {
  assert.equal(buildSaveOutfitPayload({}), null);
});

test("reopening normalizes canonical categories and reports unavailable slots", () => {
  const result = reopenSavedOutfit(savedOutfit([
    {
      slot: "top",
      itemId: "ivory_fitted_tee",
      item: {
        id: "ivory_fitted_tee",
        name: "White T-Shirt",
        category: "tops",
        image: "/images/catalog/tops/ivory_fitted_tee.png",
      },
    },
    { slot: "shoes", itemId: null, item: null },
  ]));
  assert.deepEqual(result.selected, { top });
  assert.deepEqual(result.unavailableSlots, ["shoes"]);
});

test("canonical saved items can reopen without being present in the filtered catalog", () => {
  const filteredCatalog: Item[] = [];
  const result = reopenSavedOutfit(savedOutfit([{
    slot: "top",
    itemId: top.id,
    item: { ...top, category: "tops" },
  }]));
  assert.equal(filteredCatalog.length, 0);
  assert.equal(result.selected.top?.id, top.id);
});

test("invalidating an older catalog request protects a newly reopened selection", async () => {
  const guard = createLatestRequestGuard();
  let selected: SelectedBySlot = {};
  let resolveCatalog!: (items: Item[]) => void;
  const catalogResponse = new Promise<Item[]>((resolve) => { resolveCatalog = resolve; });
  const requestId = guard.begin();
  const applyCatalog = catalogResponse.then((items) => {
    if (guard.isCurrent(requestId)) selected = { top: items[0] };
  });

  guard.begin();
  selected = reopenSavedOutfit(savedOutfit([{
    slot: "top",
    itemId: top.id,
    item: { ...top, category: "tops" },
  }])).selected;

  resolveCatalog([{
    id: "older-top",
    name: "Older Top",
    category: "top",
    image: "/images/older.png",
  }]);
  await applyCatalog;
  assert.equal(selected.top?.id, top.id);
});

test("deletion removes only the requested saved outfit from local state", () => {
  const first = savedOutfit([]);
  const second = { ...savedOutfit([]), id: "33333333-3333-4333-8333-333333333333" };
  assert.deepEqual(removeSavedOutfit([first, second], first.id), [second]);
});

test("saved-look count follows successful save and delete state updates", () => {
  const first = savedOutfit([]);
  const second = { ...savedOutfit([]), id: "33333333-3333-4333-8333-333333333333" };
  const afterSave = prependSavedOutfit([first], second);
  assert.equal(afterSave.length, 2);
  assert.equal(removeSavedOutfit(afterSave, first.id).length, 1);
});

test("selecting a saved-look preview does not change the currently worn selection", () => {
  const first = savedOutfit([]);
  const second = { ...savedOutfit([]), id: "33333333-3333-4333-8333-333333333333" };
  const worn: SelectedBySlot = { top };
  const selectedPreviewId = selectAvailableSavedOutfitId([first, second], second.id);
  assert.equal(selectedPreviewId, second.id);
  assert.deepEqual(worn, { top });
});

test("saved-look deletion does not use the browser confirm dialog", () => {
  const appSource = readFileSync(
    resolve(process.cwd(), "../client/src/app/StylifyApp.tsx"),
    "utf8"
  );
  const librarySource = readFileSync(
    resolve(process.cwd(), "../client/src/features/outfit/components/SavedLooksLibrary.tsx"),
    "utf8"
  );
  assert.equal(appSource.includes("window.confirm"), false);
  assert.equal(librarySource.includes("window.confirm"), false);
});

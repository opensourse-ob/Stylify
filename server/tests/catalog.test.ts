import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import {
  buildCatalogQuery,
  createLatestRequestGuard,
  normalizeFitIntent,
  reconcileSelectedItems,
  styleForTab,
} from "../../client/src/features/outfit/catalogState";
import {
  CATALOG_SQL,
  createGetOutfit,
  normalizeCatalogStyle,
} from "../services/catalogService";
import type { Item, SelectedBySlot } from "../../client/src/features/outfit/types";

function responseRecorder() {
  const state = { status: 200, body: undefined as unknown };
  const response = {
    status(code: number) { state.status = code; return this; },
    json(body: unknown) { state.body = body; return this; },
  } as unknown as Response;
  return { response, state };
}

test("All sends no style restriction and named tabs map to normalized values", () => {
  assert.equal(buildCatalogQuery(styleForTab("All")), "");
  assert.equal(styleForTab("Casual"), "casual");
  assert.equal(styleForTab("Sport"), "sport");
  assert.equal(styleForTab("Classic"), "classic");
  assert.equal(buildCatalogQuery(styleForTab("Casual")), "style=casual");
});

test("server defaults an omitted style to all and accepts each exact allowlisted value", async () => {
  for (const [input, expected] of [
    [undefined, "all"],
    ["all", "all"],
    ["casual", "casual"],
    ["sport", "sport"],
    ["classic", "classic"],
  ] as const) {
    const styles: unknown[] = [];
    const handler = createGetOutfit(async (_text, values) => {
      styles.push(values[1]);
      return { rows: [] };
    });
    const { response, state } = responseRecorder();
    const query = input === undefined ? {} : { style: input };
    await handler({ query } as unknown as Request, response);
    assert.equal(state.status, 200);
    assert.deepEqual(styles, [expected, expected, expected, expected]);
  }
});

test("style validation rejects non-exact and non-string values", () => {
  for (const style of [
    "CLASSIC",
    " classic ",
    "",
    "Smart",
    "Chic",
    "formal",
    ["classic"],
    { style: "classic" },
  ]) {
    assert.equal(normalizeCatalogStyle(style), null);
  }
});

test("unsupported catalog styles return 400 without querying", async () => {
  for (const style of ["CLASSIC", " classic ", "", "Smart", "Chic", "formal", ["classic"], { style: "classic" }]) {
    let queries = 0;
    const handler = createGetOutfit(async () => { queries += 1; return { rows: [] }; });
    const { response, state } = responseRecorder();
    await handler({ query: { style } } as unknown as Request, response);
    assert.equal(state.status, 400);
    assert.equal(queries, 0);
  }
});

test("catalog SQL remains parameterized for an exact accepted style", async () => {
  const calls: Array<{ text: string; values: unknown[] }> = [];
  const handler = createGetOutfit(async (text, values) => {
    calls.push({ text, values });
    return { rows: [] };
  });
  const { response, state } = responseRecorder();
  await handler({ query: { style: "classic", limit: "2" } } as unknown as Request, response);
  assert.equal(state.status, 200);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((call) => call.text === CATALOG_SQL));
  assert.ok(calls.every((call) => call.values[1] === "classic"));
  assert.match(CATALOG_SQL, /i\.category = \$1/);
  assert.match(CATALOG_SQL, /lower\(tag\) = \$2/);
  assert.match(CATALOG_SQL, /LIMIT \$3/);
});

test("per-category limits preserve multiple categories", async () => {
  const calls: unknown[][] = [];
  const handler = createGetOutfit(async (_text, values) => {
    calls.push(values);
    return { rows: [{ id: `${values[0]}-1`, category: values[0] }] };
  });
  const { response, state } = responseRecorder();
  await handler({ query: { limit: "1" } } as unknown as Request, response);
  const body = state.body as Record<string, unknown[]>;
  assert.deepEqual(Object.keys(body), ["tops", "bottoms", "outerwear", "shoes"]);
  assert.ok(Object.values(body).every((items) => items.length === 1));
  assert.deepEqual(calls.map((values) => values[2]), [1, 1, 1, 1]);
  assert.match(CATALOG_SQL, /ORDER BY i\.category ASC, i\.id ASC/);
});

test("catalog API returns the selected fit intent as fitIntent", async () => {
  const handler = createGetOutfit(async () => ({
    rows: [{ id: "gray_sweater", category: "tops", fitIntent: "oversized" }],
  }));
  const { response, state } = responseRecorder();
  await handler({ query: { limit: "1" } } as unknown as Request, response);
  const body = state.body as Record<string, Array<{ fitIntent: string }>>;
  assert.equal(body.tops[0].fitIntent, "oversized");
  assert.match(CATALOG_SQL, /i\.fit_intent AS "fitIntent"/);
});

test("client fit-intent normalization preserves supported values and safely defaults others", () => {
  assert.equal(normalizeFitIntent("oversized"), "oversized");
  assert.equal(normalizeFitIntent("fitted"), "fitted");
  assert.equal(normalizeFitIntent(undefined), "regular");
  assert.equal(normalizeFitIntent("unsupported"), "regular");
});

test("an older slower catalog response cannot replace the newer visible result", async () => {
  const guard = createLatestRequestGuard();
  let visible = "initial";
  let resolveOlder!: (value: string) => void;
  let resolveNewer!: (value: string) => void;
  const olderResponse = new Promise<string>((resolve) => { resolveOlder = resolve; });
  const newerResponse = new Promise<string>((resolve) => { resolveNewer = resolve; });

  const applyResponse = async (requestId: number, response: Promise<string>) => {
    const result = await response;
    if (guard.isCurrent(requestId)) visible = result;
  };

  const olderRequest = guard.begin();
  const applyingOlder = applyResponse(olderRequest, olderResponse);
  const newerRequest = guard.begin();
  const applyingNewer = applyResponse(newerRequest, newerResponse);

  resolveNewer("newer");
  await applyingNewer;
  assert.equal(visible, "newer");

  resolveOlder("older");
  await applyingOlder;
  assert.equal(visible, "newer");
});

test("available outfit selections retain fit intent and unavailable selections are cleared", () => {
  const top: Item = { id: "top-1", name: "Top", category: "top", image: "/top.png", fitIntent: "oversized" };
  const shoes: Item = { id: "shoes-2", name: "Shoes", category: "shoes", image: "/shoes.png", fitIntent: "regular" };
  const selected: SelectedBySlot = { top, shoes };
  assert.deepEqual(reconcileSelectedItems(selected, [top]), { top });
  assert.equal(reconcileSelectedItems(selected, [top]).top?.fitIntent, "oversized");
});

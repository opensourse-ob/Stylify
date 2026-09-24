import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import { createApp } from "../app";
import { createSavedOutfitController } from "../controllers/savedOutfitController";
import { createRequireSupabaseAuth } from "../middleware/requireSupabaseAuth";
import { createSavedOutfitRoutes } from "../routes/savedOutfitRoutes";
import {
  getSavedOutfit,
  listSavedOutfits,
  saveOutfit,
  type SavedOutfitDatabase,
} from "../services/savedOutfitService";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OUTFIT_ID = "22222222-2222-4222-8222-222222222222";

function responseRecorder() {
  const state: { status: number; body?: unknown; ended: boolean } = {
    status: 200,
    ended: false,
  };
  const response = {
    status(code: number) { state.status = code; return response; },
    json(body: unknown) { state.body = body; return response; },
    end() { state.ended = true; return response; },
  } as unknown as Response;
  return { response, state };
}

function databaseMock(
  handle: (text: string, values?: unknown[]) => Promise<{ rows: any[] }>
) {
  let connects = 0;
  let releases = 0;
  const database: SavedOutfitDatabase = {
    query: handle,
    async connect() {
      connects += 1;
      return {
        query: handle,
        release() { releases += 1; },
      };
    },
  };
  return {
    database,
    get connects() { return connects; },
    get releases() { return releases; },
  };
}

async function invokeCreate(body: unknown, database = databaseMock(async () => ({ rows: [] }))) {
  const controller = createSavedOutfitController(database.database);
  const { response, state } = responseRecorder();
  let nextError: unknown;
  await controller.create(
    { authUserId: USER_ID, body } as Request,
    response,
    ((error?: unknown) => { nextError = error; }) as NextFunction
  );
  return { state, database, nextError };
}

async function withServer(app: ReturnType<typeof createApp>, run: (baseUrl: string) => Promise<void>) {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
}

test("every saved-outfit route requires authentication while catalog remains public", async () => {
  const controller = createSavedOutfitController(databaseMock(async () => ({ rows: [] })).database);
  const authenticate = createRequireSupabaseAuth(async () => USER_ID);
  const outfitRoutes = Router();
  outfitRoutes.get("/simple", (_req, res) => res.status(200).json({}));
  const app = createApp({
    outfitRoutes,
    itemRoutes: Router(),
    avatarGenerationRoutes: Router(),
    avatarPhotoRoutes: Router(),
    savedOutfitRoutes: createSavedOutfitRoutes(controller, authenticate),
  });

  await withServer(app, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/api/saved-outfits`, { method: "POST" })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/saved-outfits`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/saved-outfits/${OUTFIT_ID}`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/saved-outfits/${OUTFIT_ID}`, { method: "DELETE" })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/outfits/simple`)).status, 200);
  });
});

test("POST rejects empty and oversized outfits before opening a transaction", async () => {
  for (const items of [[], [1, 2, 3, 4, 5].map((n) => ({ slot: "top", itemId: String(n) }))]) {
    const result = await invokeCreate({ items });
    assert.equal(result.state.status, 400);
    assert.equal(result.database.connects, 0);
  }
});

test("POST rejects invalid and duplicate slots", async () => {
  for (const items of [
    [{ slot: "tops", itemId: "top-1" }],
    [{ slot: "top", itemId: "top-1" }, { slot: "top", itemId: "top-2" }],
  ]) {
    const result = await invokeCreate({ items });
    assert.equal(result.state.status, 400);
    assert.equal(result.database.connects, 0);
  }
});

test("POST rejects numeric, empty, and whitespace-only item IDs", async () => {
  for (const itemId of [7, "", "   "]) {
    const result = await invokeCreate({ items: [{ slot: "top", itemId }] });
    assert.equal(result.state.status, 400);
    assert.equal(result.database.connects, 0);
  }
});

test("request userId cannot control ownership", async () => {
  const result = await invokeCreate({
    userId: "33333333-3333-4333-8333-333333333333",
    items: [{ slot: "top", itemId: "top-1" }],
  });
  assert.equal(result.state.status, 400);
  assert.equal(result.database.connects, 0);
});

test("POST rejects nonexistent items and rolls back", async () => {
  const calls: string[] = [];
  const mock = databaseMock(async (text) => {
    calls.push(text.trim());
    return { rows: [] };
  });
  const result = await invokeCreate({ items: [{ slot: "top", itemId: "missing" }] }, mock);
  assert.equal(result.state.status, 400);
  assert.match(String((result.state.body as any).error), /not found/);
  assert.ok(calls.includes("BEGIN"));
  assert.ok(calls.includes("ROLLBACK"));
  assert.ok(!calls.some((text) => text.includes("INSERT INTO saved_outfits")));
});

test("POST rejects category and slot mismatches", async () => {
  const mock = databaseMock(async (text) => {
    if (text.includes("FROM items")) {
      return { rows: [{ id: "shoe-1", category: "shoes" }] };
    }
    return { rows: [] };
  });
  const result = await invokeCreate({ items: [{ slot: "top", itemId: "shoe-1" }] }, mock);
  assert.equal(result.state.status, 400);
  assert.match(String((result.state.body as any).error), /does not match/);
});

test("successful save uses authenticated ownership and commits parent and children", async () => {
  const calls: Array<{ text: string; values?: unknown[] }> = [];
  const createdAt = "2026-09-21T12:00:00.000Z";
  const mock = databaseMock(async (text, values) => {
    calls.push({ text, values });
    if (text.includes("FROM items")) {
      return {
        rows: [
          { id: "top-1", name: "Top", category: "tops", image: "/top.png", style_tags: [] },
          { id: "shoe-1", name: "Shoes", category: "shoes", image: "/shoes.png", style_tags: [] },
        ],
      };
    }
    if (text.includes("INSERT INTO saved_outfits")) {
      return { rows: [{ id: OUTFIT_ID, created_at: createdAt }] };
    }
    return { rows: [] };
  });
  const result = await invokeCreate({
    items: [{ slot: "top", itemId: "top-1" }, { slot: "shoes", itemId: "shoe-1" }],
  }, mock);

  assert.equal(result.state.status, 201);
  assert.equal((result.state.body as any).id, OUTFIT_ID);
  assert.equal((result.state.body as any).items[0].slot, "top");
  assert.equal((result.state.body as any).items[0].item.id, "top-1");
  const parentCall = calls.find((call) => call.text.includes("INSERT INTO saved_outfits"));
  assert.deepEqual(parentCall?.values, [USER_ID]);
  assert.equal(calls.filter((call) => call.text.includes("INSERT INTO saved_outfit_items")).length, 2);
  assert.ok(calls.some((call) => call.text.trim() === "COMMIT"));
  assert.equal(mock.releases, 1);
});

test("failed child insertion rolls back the parent transaction", async () => {
  const calls: string[] = [];
  const mock = databaseMock(async (text) => {
    calls.push(text.trim());
    if (text.includes("FROM items")) return { rows: [{ id: "top-1", category: "tops" }] };
    if (text.includes("INSERT INTO saved_outfits")) {
      return { rows: [{ id: OUTFIT_ID, created_at: "2026-09-21T12:00:00.000Z" }] };
    }
    if (text.includes("INSERT INTO saved_outfit_items")) throw new Error("insert failed");
    return { rows: [] };
  });
  await assert.rejects(
    saveOutfit(mock.database, USER_ID, [{ slot: "top", itemId: "top-1" }]),
    /insert failed/
  );
  assert.ok(calls.includes("ROLLBACK"));
  assert.ok(!calls.includes("COMMIT"));
  assert.equal(mock.releases, 1);
});

test("list is owner-scoped and deterministically ordered", async () => {
  let sql = "";
  let values: unknown[] | undefined;
  const result = await listSavedOutfits({
    async query(text, params) {
      sql = text;
      values = params;
      return { rows: [{ id: OUTFIT_ID, created_at: "2026-09-21", slot: null }] };
    },
  }, USER_ID);
  assert.equal(result.length, 1);
  assert.deepEqual(values, [USER_ID]);
  assert.match(sql, /WHERE so\.user_id = \$1/);
  assert.match(sql, /ORDER BY so\.created_at DESC, so\.id DESC/);
});

test("retrieve scopes by outfit and owner and preserves unavailable slots", async () => {
  let values: unknown[] | undefined;
  const outfit = await getSavedOutfit({
    async query(_text, params) {
      values = params;
      return {
        rows: [
          { id: OUTFIT_ID, created_at: "2026-09-21", slot: "top", item_id: null, canonical_item_id: null },
          {
            id: OUTFIT_ID, created_at: "2026-09-21", slot: "shoes", item_id: "shoe-1",
            canonical_item_id: "shoe-1", item_name: "Shoes", item_category: "shoes",
            item_image: "/shoes.png", item_style_tags: [], item_z_index: 1,
          },
        ],
      };
    },
  }, USER_ID, OUTFIT_ID);
  assert.deepEqual(values, [OUTFIT_ID, USER_ID]);
  assert.equal(outfit?.items[0].itemId, null);
  assert.equal(outfit?.items[0].item, null);
  assert.equal(outfit?.items[1].item.id, "shoe-1");
});

test("retrieve and delete return identical 404 for foreign and nonexistent outfits", async () => {
  const controller = createSavedOutfitController(databaseMock(async () => ({ rows: [] })).database);
  for (const handler of [controller.getOne, controller.remove]) {
    for (const authUserId of [USER_ID, "33333333-3333-4333-8333-333333333333"]) {
      const { response, state } = responseRecorder();
      await handler(
        { authUserId, params: { outfitId: OUTFIT_ID } } as unknown as Request,
        response,
        (() => undefined) as NextFunction
      );
      assert.equal(state.status, 404);
      assert.deepEqual(state.body, { error: "Saved outfit not found" });
    }
  }
});

test("retrieve and delete reject invalid outfit UUIDs without querying", async () => {
  let queries = 0;
  const controller = createSavedOutfitController(databaseMock(async () => {
    queries += 1;
    return { rows: [] };
  }).database);
  for (const handler of [controller.getOne, controller.remove]) {
    const { response, state } = responseRecorder();
    await handler(
      { authUserId: USER_ID, params: { outfitId: "not-a-uuid" } } as unknown as Request,
      response,
      (() => undefined) as NextFunction
    );
    assert.equal(state.status, 400);
  }
  assert.equal(queries, 0);
});

test("delete scopes by outfit and owner, returns 204 on success and 404 otherwise", async () => {
  const calls: unknown[][] = [];
  let exists = true;
  const controller = createSavedOutfitController(databaseMock(async (text, values) => {
    assert.match(text, /WHERE id = \$1 AND user_id = \$2/);
    calls.push(values ?? []);
    return { rows: exists ? [{ id: OUTFIT_ID }] : [] };
  }).database);

  const success = responseRecorder();
  await controller.remove(
    { authUserId: USER_ID, params: { outfitId: OUTFIT_ID } } as unknown as Request,
    success.response,
    (() => undefined) as NextFunction
  );
  assert.equal(success.state.status, 204);
  assert.equal(success.state.ended, true);

  exists = false;
  const missing = responseRecorder();
  await controller.remove(
    { authUserId: USER_ID, params: { outfitId: OUTFIT_ID } } as unknown as Request,
    missing.response,
    (() => undefined) as NextFunction
  );
  assert.equal(missing.state.status, 404);
  assert.deepEqual(calls, [[OUTFIT_ID, USER_ID], [OUTFIT_ID, USER_ID]]);
});

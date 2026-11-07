import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { Router, type RequestHandler } from "express";

import { createApp } from "../app.js";
import { createOwnerGarmentDraftRoutes } from "../routes/ownerGarmentDraftRoutes.js";
import { MAX_WEAR_PNG_BYTES } from "../services/wearPngStorage.js";
import type { CreateCatalogGarmentResult } from "../services/createCatalogGarmentWorkflow.js";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const safeResult: CreateCatalogGarmentResult = {
  item: { id: `item_${"a".repeat(32)}`, imageUrl: `/api/wear-assets/${"b".repeat(64)}` },
  source: {
    checksum: "b".repeat(64), width: 1024, height: 1536, byteSize: 10,
    visiblePixelCount: 100, transparentPixelCount: 100,
    visiblePixelRatio: 0.5, transparentPixelRatio: 0.5,
  },
  draft: { id: "draft-1", version: 1, status: "needs_review" },
  reconciliation: "not_required",
};

type HarnessOptions = Readonly<{
  createDraft?: () => Promise<CreateCatalogGarmentResult>;
  parseMultipart?: RequestHandler;
  events?: string[];
}>;

async function withEndpoint(options: HarnessOptions, run: (baseUrl: string) => Promise<void>) {
  const events = options.events ?? [];
  const authenticate: RequestHandler = (req, res, next) => {
    events.push("authentication");
    if (req.get("authorization") !== "Bearer valid") return res.status(401).json({ error: "Authentication required" });
    req.authUserId = OWNER;
    return next();
  };
  const authorizeOwner: RequestHandler = (req, res, next) => {
    events.push("owner");
    return req.get("x-owner") === "yes" ? next() : res.status(403).json({ error: "Forbidden" });
  };
  const routes = createOwnerGarmentDraftRoutes({
    authenticate,
    authorizeOwner,
    createDraft: async () => {
      events.push("workflow");
      return (options.createDraft ?? (async () => safeResult))();
    },
    ...(options.parseMultipart ? { parseMultipart: options.parseMultipart } : {}),
  });
  const empty = Router();
  const app = createApp({
    outfitRoutes: empty, itemRoutes: empty, avatarGenerationRoutes: empty, avatarPhotoRoutes: empty,
    ownerGarmentDraftRoutes: routes,
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

const headers = { Authorization: "Bearer valid", "X-Owner": "yes" };
const payload = JSON.stringify({
  itemName: "Top", category: "tops", styleTags: ["casual"], zIndex: 2,
  universalFit: true, fitIntent: "regular", geometry: {},
});
function multipart(fileCount = 1, fieldName = "wearPng", payloadValue = payload) {
  const form = new FormData();
  for (let index = 0; index < fileCount; index += 1) {
    form.append(fieldName, new Blob([Buffer.from("png")]), `wear-${index}.png`);
  }
  if (payloadValue !== "__missing__") form.append("payload", payloadValue);
  return form;
}

test("authentication and owner guard run before multipart and workflow", async () => {
  const events: string[] = [];
  const parseMultipart: RequestHandler = (req, _res, next) => {
    events.push("multipart");
    req.file = { buffer: Buffer.from("png") } as Express.Multer.File;
    req.body = { payload };
    next();
  };
  await withEndpoint({ events, parseMultipart }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/owner/garment-drafts`, { method: "POST", headers });
    assert.equal(response.status, 201);
  });
  assert.deepEqual(events, ["authentication", "owner", "multipart", "workflow"]);

  const scenarios: readonly Readonly<{ requestHeaders: Record<string, string>; expectedStatus: number }>[] = [
    { requestHeaders: {}, expectedStatus: 401 },
    { requestHeaders: { Authorization: "Bearer valid" }, expectedStatus: 403 },
  ];
  for (const { requestHeaders, expectedStatus } of scenarios) {
    const events: string[] = [];
    const parseMultipart: RequestHandler = (_req, _res, next) => { events.push("multipart"); next(); };
    await withEndpoint({ events, parseMultipart }, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/owner/garment-drafts`, {
        method: "POST", headers: requestHeaders,
      });
      assert.equal(response.status, expectedStatus);
    });
    assert.ok(!events.includes("multipart"));
    assert.ok(!events.includes("workflow"));
  }
});

test("valid multipart request returns the safe workflow result with 201", async () => {
  await withEndpoint({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/owner/garment-drafts`, {
      method: "POST", headers, body: multipart(),
    });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), safeResult);
  });
});

test("malformed or protected payload returns 400", async () => {
  await withEndpoint({}, async (baseUrl) => {
    const malformedResponse = await fetch(`${baseUrl}/api/owner/garment-drafts`, {
      method: "POST", headers, body: multipart(1, "wearPng", "{"),
    });
    assert.equal(malformedResponse.status, 400);

    const protectedPayload = JSON.stringify({ ...JSON.parse(payload), status: "approved" });
    assert.equal((await fetch(`${baseUrl}/api/owner/garment-drafts`, {
      method: "POST", headers, body: multipart(1, "wearPng", protectedPayload),
    })).status, 400);
  });
});

test("oversized file returns 413 before workflow", async () => {
  const events: string[] = [];
  await withEndpoint({ events }, async (baseUrl) => {
    const form = new FormData();
    form.append("wearPng", new Blob([Buffer.alloc(MAX_WEAR_PNG_BYTES + 1)]), "wear.png");
    form.append("payload", payload);
    const response = await fetch(`${baseUrl}/api/owner/garment-drafts`, { method: "POST", headers, body: form });
    assert.equal(response.status, 413);
  });
  assert.ok(!events.includes("workflow"));
});

test("reconciliation_required returns safe 503 with do_not_retry", async () => {
  await withEndpoint({ createDraft: async () => ({ ...safeResult, reconciliation: "reconciliation_required" }) }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/owner/garment-drafts`, { method: "POST", headers, body: multipart() });
    assert.equal(response.status, 503);
    const body = await response.json() as Record<string, unknown>;
    assert.equal(body.status, "reconciliation_required");
    assert.equal(body.do_not_retry, true);
  });
});

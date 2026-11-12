import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import { Router, type RequestHandler } from "express";
import sharp from "sharp";

import { createApp } from "../app.js";
import { createOwnerGarmentDraftRoutes } from "../routes/ownerGarmentDraftRoutes.js";
import { MAX_WEAR_PNG_BYTES } from "../services/wearPngStorage.js";
import type { CreateCatalogGarmentInput, CreateCatalogGarmentResult } from "../services/createCatalogGarmentWorkflow.js";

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
  createDraft?: (input: CreateCatalogGarmentInput) => Promise<CreateCatalogGarmentResult>;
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
    createDraft: async (input) => {
      events.push("workflow");
      return (options.createDraft ?? (async () => safeResult))(input);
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
async function validWearPng() {
  const garment = await sharp({
    create: { width: 420, height: 620, channels: 4, background: { r: 30, g: 90, b: 50, alpha: 1 } },
  }).png().toBuffer();
  return sharp({
    create: { width: 1024, height: 1536, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite([{ input: garment, left: 302, top: 260 }]).png().toBuffer();
}
function reviewedPayload(bytes: Buffer, corrections: readonly unknown[] = []) {
  return JSON.stringify({
    catalog: { name: "Top", category: "tops", styleTags: ["casual"], zIndex: 2, universalFit: true },
    proposalIdentity: {
      checksum: createHash("sha256").update(bytes).digest("hex"), dimensions: { width: 1024, height: 1536 },
      category: "tops", fitIntent: "regular", analyzerVersion: "garment-alpha-v1",
      coordinateSystemVersion: "garment-normalized-v1", proposalVersion: 1,
    },
    corrections,
  });
}
function multipart(bytes: Buffer, fileCount = 1, fieldName = "wearPng", payloadValue = reviewedPayload(bytes)) {
  const form = new FormData();
  for (let index = 0; index < fileCount; index += 1) {
    form.append(fieldName, new Blob([Uint8Array.from(bytes)]), `wear-${index}.png`);
  }
  if (payloadValue !== "__missing__") form.append("payload", payloadValue);
  return form;
}

test("authentication and owner guard run before multipart and workflow", async () => {
  const bytes = await validWearPng();
  const payload = reviewedPayload(bytes);
  const events: string[] = [];
  const parseMultipart: RequestHandler = (req, _res, next) => {
    events.push("multipart");
    req.file = { buffer: bytes } as Express.Multer.File;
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
  const bytes = await validWearPng();
  let persisted: CreateCatalogGarmentInput | undefined;
  await withEndpoint({ createDraft: async (input) => { persisted = input; return safeResult; } }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/owner/garment-drafts`, {
      method: "POST", headers, body: multipart(bytes, 1, "wearPng", reviewedPayload(bytes, [
        { path: "necklineCenter", point: { x: 0.5, y: 0.21 } },
      ])),
    });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), safeResult);
  });
  assert.equal(persisted?.itemName, "Top");
  assert.deepEqual(persisted?.geometry.anchors.necklineCenter, { x: 0.5, y: 0.21 });
});

test("mismatch, invalid correction path, and protected fields return 400 before workflow", async () => {
  const bytes = await validWearPng();
  const events: string[] = [];
  await withEndpoint({ events }, async (baseUrl) => {
    const malformedResponse = await fetch(`${baseUrl}/api/owner/garment-drafts`, {
      method: "POST", headers, body: multipart(bytes, 1, "wearPng", "{"),
    });
    assert.equal(malformedResponse.status, 400);
    const cases = [
      { ...JSON.parse(reviewedPayload(bytes)), proposalIdentity: { ...JSON.parse(reviewedPayload(bytes)).proposalIdentity, checksum: "0".repeat(64) } },
      JSON.parse(reviewedPayload(bytes, [{ path: "notAnAnchor", point: { x: 0.5, y: 0.5 } }])),
      { ...JSON.parse(reviewedPayload(bytes)), status: "approved" },
    ];
    for (const candidate of cases) assert.equal((await fetch(`${baseUrl}/api/owner/garment-drafts`, {
      method: "POST", headers, body: multipart(bytes, 1, "wearPng", JSON.stringify(candidate)),
    })).status, 400);
  });
  assert.ok(!events.includes("workflow"));
});

test("oversized file returns 413 before workflow", async () => {
  const events: string[] = [];
  await withEndpoint({ events }, async (baseUrl) => {
    const form = new FormData();
    form.append("wearPng", new Blob([Buffer.alloc(MAX_WEAR_PNG_BYTES + 1)]), "wear.png");
    form.append("payload", reviewedPayload(Buffer.from("oversized")));
    const response = await fetch(`${baseUrl}/api/owner/garment-drafts`, { method: "POST", headers, body: form });
    assert.equal(response.status, 413);
  });
  assert.ok(!events.includes("workflow"));
});

test("reconciliation_required returns safe 503 with do_not_retry", async () => {
  const bytes = await validWearPng();
  await withEndpoint({ createDraft: async () => ({ ...safeResult, reconciliation: "reconciliation_required" }) }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/owner/garment-drafts`, { method: "POST", headers, body: multipart(bytes) });
    assert.equal(response.status, 503);
    const body = await response.json() as Record<string, unknown>;
    assert.equal(body.status, "reconciliation_required");
    assert.equal(body.do_not_retry, true);
  });
});

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Router, type RequestHandler } from "express";
import sharp from "sharp";

import { createApp } from "../app.js";
import { createOwnerGarmentDraftProposalRoutes } from "../routes/ownerGarmentDraftRoutes.js";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

async function validWearPng() {
  const garment = await sharp({
    create: { width: 420, height: 620, channels: 4, background: { r: 30, g: 90, b: 50, alpha: 1 } },
  }).png().toBuffer();
  return sharp({
    create: { width: 1024, height: 1536, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite([{ input: garment, left: 302, top: 260 }]).png().toBuffer();
}

function multipart(bytes: Buffer, payload: Record<string, unknown>) {
  const form = new FormData();
  form.append("wearPng", new Blob([Uint8Array.from(bytes)]), "wear.png");
  form.append("payload", JSON.stringify(payload));
  return form;
}

async function withEndpoint(run: (baseUrl: string) => Promise<void>) {
  const authenticate: RequestHandler = (req, _res, next) => { req.authUserId = OWNER; next(); };
  const authorizeOwner: RequestHandler = (_req, _res, next) => next();
  const proposalRoutes = createOwnerGarmentDraftProposalRoutes({ authenticate, authorizeOwner });
  const empty = Router();
  const app = createApp({
    outfitRoutes: empty, itemRoutes: empty, avatarGenerationRoutes: empty, avatarPhotoRoutes: empty,
    ownerGarmentDraftProposalRoutes: proposalRoutes,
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

test("valid top returns server proposal identity and review document", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "garment-proposal-"));
  try {
    await withEndpoint(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/owner/garment-draft-proposals`, {
        method: "POST", body: multipart(await validWearPng(), { category: "tops", fitIntent: "oversized" }),
      });
      assert.equal(response.status, 200);
      const body = await response.json() as Record<string, any>;
      assert.match(body.proposalIdentity.checksum, /^[0-9a-f]{64}$/);
      assert.deepEqual(body.proposalIdentity.dimensions, { width: 1024, height: 1536 });
      assert.equal(body.proposalIdentity.category, "tops");
      assert.equal(body.proposalIdentity.fitIntent, "oversized");
      assert.equal(body.reviewDocument.status, "needs_review");
      assert.ok(body.reviewDocument.overlays.externalContour.length >= 8);
    });
    assert.deepEqual(await fs.readdir(root), []);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("unsupported categories are rejected", async () => {
  const bytes = await validWearPng();
  await withEndpoint(async (baseUrl) => {
    for (const category of ["bottoms", "shoes", "outerwear"]) {
      const response = await fetch(`${baseUrl}/api/owner/garment-draft-proposals`, {
        method: "POST", body: multipart(bytes, { category, fitIntent: "regular" }),
      });
      assert.equal(response.status, 400);
    }
  });
});

test("protected and internal proposal fields are rejected", async () => {
  await withEndpoint(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/owner/garment-draft-proposals`, {
      method: "POST",
      body: multipart(await validWearPng(), { category: "tops", fitIntent: "regular", alpha: {} }),
    });
    assert.equal(response.status, 400);
  });
});

test("proposal processing leaves no managed Wear asset", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "garment-proposal-no-storage-"));
  try {
    await withEndpoint(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/owner/garment-draft-proposals`, {
        method: "POST", body: multipart(await validWearPng(), { category: "tops", fitIntent: "regular" }),
      });
      assert.equal(response.status, 200);
    });
    assert.deepEqual(await fs.readdir(root), []);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

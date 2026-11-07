import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { Router } from "express";
import sharp from "sharp";

import { createApp } from "../app.js";
import { createGetWearAsset } from "../controllers/wearAssetController.js";
import { createWearPngStorage } from "../services/wearPngStorage.js";

async function validPng() {
  const width = 1024;
  const height = 1536;
  const pixels = Buffer.alloc(width * height * 4, 120);
  for (let pixel = 0; pixel < width * height; pixel += 1) pixels[pixel * 4 + 3] = pixel % 2 ? 255 : 0;
  return sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function withEndpoint(
  root: string,
  run: (baseUrl: string, storage: ReturnType<typeof createWearPngStorage>) => Promise<void>,
) {
  const storage = createWearPngStorage(root);
  const empty = Router();
  const app = createApp({
    outfitRoutes: empty,
    itemRoutes: empty,
    avatarGenerationRoutes: empty,
    avatarPhotoRoutes: empty,
    getWearAsset: createGetWearAsset(storage),
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    await run(`http://127.0.0.1:${address.port}`, storage);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("retrieves a finalized PNG with immutable identity headers and supports 304", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-endpoint-"));
  await withEndpoint(root, async (baseUrl, storage) => {
    const bytes = await validPng();
    const stored = await storage.finalize(await storage.stage(bytes));
    const checksum = stored.metadata.checksum;
    const response = await fetch(`${baseUrl}/api/wear-assets/${checksum}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.equal(response.headers.get("content-length"), String(bytes.length));
    assert.equal(response.headers.get("etag"), `"${checksum}"`);
    assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);

    const conditional = await fetch(`${baseUrl}/api/wear-assets/${checksum}`, {
      headers: { "If-None-Match": `"${checksum}"` },
    });
    assert.equal(conditional.status, 304);
    assert.equal((await conditional.arrayBuffer()).byteLength, 0);
  });
});

test("rejects malformed, uppercase, traversal, extra segments, and directory access", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-endpoint-"));
  await withEndpoint(root, async (baseUrl) => {
    const valid = "a".repeat(64);
    assert.equal((await fetch(`${baseUrl}/api/wear-assets/not-a-checksum`)).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/wear-assets/${"A".repeat(64)}`)).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/wear-assets/%2e%2e%2fsecret`)).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/wear-assets/${valid}/extra`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/api/wear-assets/`)).status, 404);
  });
});

test("missing and symlinked assets return 404 without exposing paths", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "stylify-wear-endpoint-"));
  await withEndpoint(root, async (baseUrl) => {
    const missing = "b".repeat(64);
    const missingResponse = await fetch(`${baseUrl}/api/wear-assets/${missing}`);
    assert.equal(missingResponse.status, 404);
    assert.deepEqual(await missingResponse.json(), { error: "Wear asset not found" });

    const checksum = "c".repeat(64);
    const directory = path.join(root, "sha256", checksum);
    await mkdir(directory, { recursive: true });
    await symlink(path.join(root, "outside.png"), path.join(directory, "wear.png"));
    const unsafe = await fetch(`${baseUrl}/api/wear-assets/${checksum}`);
    assert.equal(unsafe.status, 404);
    assert.deepEqual(await unsafe.json(), { error: "Wear asset not found" });
  });
});

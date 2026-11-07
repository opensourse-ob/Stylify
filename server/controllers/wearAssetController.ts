import type { RequestHandler } from "express";
import { createWearPngStorage, type ReadWearPng } from "../services/wearPngStorage.js";

const CHECKSUM_PATTERN = /^[0-9a-f]{64}$/;

type WearAssetReader = Readonly<{
  readFinalized(checksum: string): Promise<ReadWearPng | null>;
}>;

export function createGetWearAsset(
  storage: WearAssetReader = createWearPngStorage(),
): RequestHandler {
  return async (req, res) => {
    const checksum = req.params.checksum;
    if (typeof checksum !== "string" || !CHECKSUM_PATTERN.test(checksum)) {
      return res.status(400).json({ error: "Invalid asset checksum" });
    }

    try {
      const asset = await storage.readFinalized(checksum);
      if (!asset) return res.status(404).json({ error: "Wear asset not found" });

      const etag = `"${checksum}"`;
      res.set({
        "Content-Type": "image/png",
        "Content-Length": String(asset.byteSize),
        ETag: etag,
        "Cache-Control": "public, max-age=31536000, immutable",
      });
      const matches = (req.get("if-none-match") ?? "")
        .split(",")
        .map((value) => value.trim())
        .some((value) => value === etag || value === `W/${etag}` || value === "*");
      if (matches) return res.status(304).end();
      return res.status(200).send(asset.bytes);
    } catch {
      return res.status(404).json({ error: "Wear asset not found" });
    }
  };
}

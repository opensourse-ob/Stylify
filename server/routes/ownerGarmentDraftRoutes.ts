import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import multer from "multer";
import { MAX_WEAR_PNG_BYTES } from "../services/wearPngStorage.js";
import type {
  CreateCatalogGarmentInput,
  CreateCatalogGarmentResult,
} from "../services/createCatalogGarmentWorkflow.js";

type Options = Readonly<{
  authenticate: RequestHandler;
  authorizeOwner: RequestHandler;
  createDraft: (input: CreateCatalogGarmentInput) => Promise<CreateCatalogGarmentResult>;
  parseMultipart?: RequestHandler;
}>;

const PROTECTED_FIELDS = new Set([
  "ownerUserId", "ownerId", "itemId", "id", "checksum", "dimensions", "image", "imageUrl",
  "status", "version", "profileVersion", "provenance", "provenanceKind", "createdBy",
  "approvedBy", "approvedAt", "sourceImagePath", "sourceImageSha256",
]);

function containsProtectedField(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsProtectedField);
  return Object.entries(value).some(([key, nested]) => PROTECTED_FIELDS.has(key) || containsProtectedField(nested));
}

function parsePayload(value: unknown): Record<string, unknown> {
  if (typeof value !== "string") throw new Error("INVALID_PAYLOAD");
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("INVALID_PAYLOAD");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("INVALID_PAYLOAD");
  if (containsProtectedField(parsed)) throw new Error("PROTECTED_FIELD_OVERRIDE");
  return parsed as Record<string, unknown>;
}

function defaultMultipartParser(): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_WEAR_PNG_BYTES, files: 1, fields: 1 },
  }).single("wearPng");
  return (req, res, next) => {
    upload(req, res, (error) => {
      if (!error) return next();
      if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "Wear PNG exceeds the maximum size" });
      }
      return res.status(400).json({ error: "Invalid multipart request" });
    });
  };
}

function isInputError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return /^(INVALID_|PROTECTED_FIELD_OVERRIDE|WEAR_PNG_|GARMENT_)/.test(message);
}

export function createOwnerGarmentDraftRoutes(options: Options) {
  const router = Router();
  const parseMultipart = options.parseMultipart ?? defaultMultipartParser();
  router.post("/", options.authenticate, options.authorizeOwner, parseMultipart, async (req, res) => {
    if (!req.authUserId) return res.status(401).json({ error: "Authentication required" });
    if (!req.file) return res.status(400).json({ error: "Exactly one wearPng file is required" });

    try {
      const payload = parsePayload(req.body?.payload);
      const result = await options.createDraft({
        ownerUserId: req.authUserId,
        wearPng: req.file.buffer,
        itemName: payload.itemName,
        category: payload.category,
        styleTags: payload.styleTags,
        zIndex: payload.zIndex,
        universalFit: payload.universalFit,
        fitIntent: payload.fitIntent,
        geometry: payload.geometry,
      } as CreateCatalogGarmentInput);
      if (result.reconciliation === "reconciliation_required") {
        return res.status(503).json({ ...result, status: "reconciliation_required", do_not_retry: true });
      }
      return res.status(201).json(result);
    } catch (error) {
      if (isInputError(error)) return res.status(400).json({ error: "Invalid garment draft input" });
      return res.status(500).json({ error: "Unable to create garment draft" });
    }
  });
  return router;
}

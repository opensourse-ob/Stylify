import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import multer from "multer";
import {
  buildTopGarmentProposal, GARMENT_ANALYZER_VERSION, GARMENT_COORDINATE_VERSION,
  GARMENT_PROPOSAL_VERSION,
} from "../services/garmentGeometryProposal.js";
import { applyGarmentGeometryCorrections } from "../services/garmentGeometryReview.js";
import { createGarmentGeometryReviewDocument } from "../services/garmentGeometryReviewDocument.js";
import { MAX_WEAR_PNG_BYTES, validateWearPngBytes } from "../services/wearPngStorage.js";
import type { GarmentAnchorCorrection, GarmentFitIntent } from "../types/garmentGeometry.js";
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

type ProposalOptions = Readonly<{
  authenticate: RequestHandler;
  authorizeOwner: RequestHandler;
  parseMultipart?: RequestHandler;
}>;

const FIT_INTENTS: readonly GarmentFitIntent[] = ["fitted", "regular", "relaxed", "oversized"];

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

function parsePayload(value: unknown, rejectProtected = true): Record<string, unknown> {
  if (typeof value !== "string") throw new Error("INVALID_PAYLOAD");
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("INVALID_PAYLOAD");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("INVALID_PAYLOAD");
  if (rejectProtected && containsProtectedField(parsed)) throw new Error("PROTECTED_FIELD_OVERRIDE");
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
  return /^(INVALID_|PROTECTED_FIELD_OVERRIDE|WEAR_PNG_|GARMENT_|UNKNOWN_|EMPTY_|DUPLICATE_)/.test(message);
}

export function createOwnerGarmentDraftRoutes(options: Options) {
  const router = Router();
  const parseMultipart = options.parseMultipart ?? defaultMultipartParser();
  router.post("/", options.authenticate, options.authorizeOwner, parseMultipart, async (req, res) => {
    if (!req.authUserId) return res.status(401).json({ error: "Authentication required" });
    if (!req.file) return res.status(400).json({ error: "Exactly one wearPng file is required" });

    try {
      const payload = parsePayload(req.body?.payload, false);
      if (Object.keys(payload).some((key) => !["catalog", "proposalIdentity", "corrections"].includes(key))) {
        throw new Error("PROTECTED_FIELD_OVERRIDE");
      }
      const catalog = payload.catalog as Record<string, unknown> | undefined;
      const identity = payload.proposalIdentity as Record<string, unknown> | undefined;
      const corrections = payload.corrections as readonly GarmentAnchorCorrection[] | undefined;
      if (!catalog || !identity || !Array.isArray(corrections) ||
          Object.keys(catalog).some((key) => !["name", "category", "styleTags", "zIndex", "universalFit"].includes(key)) ||
          Object.keys(identity).some((key) => !["checksum", "dimensions", "category", "fitIntent", "analyzerVersion", "coordinateSystemVersion", "proposalVersion"].includes(key))) {
        throw new Error("INVALID_PAYLOAD");
      }
      if (corrections.some((correction) => !correction || typeof correction !== "object" ||
          Object.keys(correction).some((key) => !["path", "point", "segment", "contour"].includes(key)) ||
          containsProtectedField(correction))) throw new Error("PROTECTED_FIELD_OVERRIDE");
      if (catalog.category !== "tops" || identity.category !== "tops") throw new Error("GARMENT_CATEGORY_NOT_IMPLEMENTED");
      if (typeof identity.fitIntent !== "string" || !FIT_INTENTS.includes(identity.fitIntent as GarmentFitIntent)) {
        throw new Error("INVALID_FIT_INTENT");
      }
      const metadata = await validateWearPngBytes(req.file.buffer);
      const dimensions = identity.dimensions as Record<string, unknown> | undefined;
      if (!dimensions || Object.keys(dimensions).some((key) => !["width", "height"].includes(key)) ||
          identity.checksum !== metadata.checksum || dimensions.width !== metadata.width ||
          dimensions?.height !== metadata.height || identity.analyzerVersion !== GARMENT_ANALYZER_VERSION ||
          identity.coordinateSystemVersion !== GARMENT_COORDINATE_VERSION ||
          identity.proposalVersion !== GARMENT_PROPOSAL_VERSION) {
        throw new Error("INVALID_PROPOSAL_IDENTITY");
      }
      const proposal = await buildTopGarmentProposal(
        req.file.buffer, metadata, identity.fitIntent as GarmentFitIntent, req.authUserId,
      );
      const reviewed = applyGarmentGeometryCorrections(proposal, corrections);
      if (!reviewed.validation.valid) throw new Error("INVALID_GARMENT_GEOMETRY");
      const result = await options.createDraft({
        ownerUserId: req.authUserId,
        wearPng: req.file.buffer,
        itemName: catalog.name,
        category: catalog.category,
        styleTags: catalog.styleTags,
        zIndex: catalog.zIndex,
        universalFit: catalog.universalFit,
        fitIntent: identity.fitIntent,
        geometry: {
          alpha: reviewed.alpha, anchors: reviewed.anchors, regions: reviewed.regions,
          rigidity: reviewed.rigidity, deformationLimits: reviewed.deformationLimits,
          textureSensitivity: reviewed.textureSensitivity,
        },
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

export function createOwnerGarmentDraftProposalRoutes(options: ProposalOptions) {
  const router = Router();
  const parseMultipart = options.parseMultipart ?? defaultMultipartParser();
  router.post("/", options.authenticate, options.authorizeOwner, parseMultipart, async (req, res) => {
    if (!req.authUserId) return res.status(401).json({ error: "Authentication required" });
    if (!req.file) return res.status(400).json({ error: "Exactly one wearPng file is required" });
    try {
      const payload = parsePayload(req.body?.payload);
      if (Object.keys(payload).some((key) => !["category", "fitIntent"].includes(key))) {
        throw new Error("PROTECTED_FIELD_OVERRIDE");
      }
      if (payload.category !== "tops") throw new Error("GARMENT_CATEGORY_NOT_IMPLEMENTED");
      if (typeof payload.fitIntent !== "string" || !FIT_INTENTS.includes(payload.fitIntent as GarmentFitIntent)) {
        throw new Error("INVALID_FIT_INTENT");
      }
      const fitIntent = payload.fitIntent as GarmentFitIntent;
      const metadata = await validateWearPngBytes(req.file.buffer);
      const proposal = await buildTopGarmentProposal(req.file.buffer, metadata, fitIntent, req.authUserId);
      return res.status(200).json({
        proposalIdentity: {
          checksum: metadata.checksum,
          dimensions: { width: metadata.width, height: metadata.height },
          category: "tops",
          fitIntent,
          analyzerVersion: GARMENT_ANALYZER_VERSION,
          coordinateSystemVersion: GARMENT_COORDINATE_VERSION,
          proposalVersion: GARMENT_PROPOSAL_VERSION,
        },
        reviewDocument: createGarmentGeometryReviewDocument(proposal),
      });
    } catch (error) {
      if (isInputError(error)) return res.status(400).json({ error: "Invalid or unsupported garment proposal input" });
      return res.status(500).json({ error: "Unable to create garment proposal" });
    }
  });
  return router;
}

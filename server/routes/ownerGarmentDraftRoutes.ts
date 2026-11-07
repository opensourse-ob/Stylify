import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import multer from "multer";
import { analyzeGarmentAlpha } from "../services/garmentAlphaAnalyzer.js";
import { DEFAULT_TOP_DEFORMATION_LIMITS, DEFAULT_TOP_RIGIDITY, easeForFitIntent } from "../services/garmentGeometryDefaults.js";
import { proposeTopAnchors } from "../services/garmentGeometryProposal.js";
import { createGarmentGeometryReviewDocument } from "../services/garmentGeometryReviewDocument.js";
import { validateGarmentGeometryProfile } from "../services/garmentGeometryValidator.js";
import { MAX_WEAR_PNG_BYTES, validateWearPngBytes } from "../services/wearPngStorage.js";
import type { GarmentFitIntent, GarmentGeometryProfile } from "../types/garmentGeometry.js";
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
const ANALYZER_VERSION = "garment-alpha-v1";
const COORDINATE_VERSION = "garment-normalized-v1" as const;
const PROPOSAL_VERSION = 1;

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
      const alpha = await analyzeGarmentAlpha(req.file.buffer);
      const anchors = proposeTopAnchors(alpha);
      const placement: GarmentGeometryProfile["sourcePlacement"] = {
        rect: { topPct: 0, leftPct: 0, widthPct: 100, heightPct: 100 },
        translateXPct: 0, translateYPct: 0, scaleX: 1, scaleY: 1,
        transformOrigin: "center top", zIndex: 0,
      };
      const base: GarmentGeometryProfile = {
        itemId: `proposal_${metadata.checksum}`,
        sourceImagePath: `/api/wear-assets/${metadata.checksum}`,
        sourceImageSha256: metadata.checksum,
        sourceDimensions: { width: metadata.width, height: metadata.height },
        sourceAvatarGeometryProfileId: "canonical-avatar-34-rectangle-v1",
        sourceBodyPreset: "rectangle",
        sourceCoordinateSpaceVersion: "avatar-normalized-v1",
        sourcePlacement: placement,
        sourcePlacementSignature: JSON.stringify(placement),
        sourceAvatarChecksum: "461f7a0d982401f1e7290d0b13680aaaa01b4f84e908bc8267a1d121c3b8ac65",
        category: "top",
        fitIntent,
        textureSensitivity: "standard",
        coordinateSystemVersion: COORDINATE_VERSION,
        alpha,
        anchors,
        anchorProvenance: { status: "automatic_proposal" },
        regions: {
          collar: anchors.necklineInnerContour,
          viewerLeftSleeve: undefined, viewerRightSleeve: undefined, torso: undefined,
          hem: [anchors.hem.viewerLeft, anchors.hem.center, anchors.hem.viewerRight],
          openFront: undefined,
        },
        ease: easeForFitIntent(fitIntent),
        rigidity: DEFAULT_TOP_RIGIDITY,
        deformationLimits: DEFAULT_TOP_DEFORMATION_LIMITS,
        validation: { valid: false, errors: [], warnings: [] },
        status: "needs_review",
        profileVersion: PROPOSAL_VERSION,
        provenanceKind: "human",
        createdBy: req.authUserId,
        approvedBy: null,
        approvedAt: null,
        supersedesProfileId: null,
      };
      const proposal = { ...base, validation: validateGarmentGeometryProfile(base) };
      return res.status(200).json({
        proposalIdentity: {
          checksum: metadata.checksum,
          dimensions: { width: metadata.width, height: metadata.height },
          category: "tops",
          fitIntent,
          analyzerVersion: ANALYZER_VERSION,
          coordinateSystemVersion: COORDINATE_VERSION,
          proposalVersion: PROPOSAL_VERSION,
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

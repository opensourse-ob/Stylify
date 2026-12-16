import { createGenerationDiagnostics, generationFailureResponse } from "../services/avatarGenerationDiagnostics";
import db from "../db/connect";
import path from "node:path";
import type { Request, Response, NextFunction, RequestHandler } from "express";

import {
  createAvatarGenerationWithinMonthlyLimit,
  claimPendingAvatarGeneration,
  getAvatarGenerationByIdForUser,
  getLatestAvatarGenerationByUserProfileId,
  updateAvatarGenerationById,
  generateAvatarFromPhoto, countAvatarGenerationsThisMonth, OPENAI_IMAGE_MODEL,
  persistReadyGenerationAndActiveAvatar
} from "../services/avatarGenerationService";

import { getUserProfileByUserId } from "../services/userProfileService";
import { createAvatarImageHandler } from "./avatarImageHandler";
import { runAvatarGenerationAttempt } from "../services/avatarGenerationLifecycle";
import { getAvatarGenerationQuota } from "../services/avatarGenerationQuota";
import { removeFileWithinDirectory, resolveManagedFile } from "../services/managedFile";

type BodyType = "rectangle" | "pear" | "hourglass" | "apple";

function isBodyType(value: unknown): value is BodyType {
  return ["rectangle", "pear", "hourglass", "apple"].includes(value as string);
}

function mapBodyShapeToLayoutPreset(bodyShape: string) {
  const s = String(bodyShape ?? "").toLowerCase();
  if (s === "pear" || s === "hourglass") return "curvy";
  return "average";
}

interface AvatarGenerationController {
  createAvatar: RequestHandler;
  getAvatarById: RequestHandler;
  getLatestAvatarByUserId: RequestHandler;
  generateAvatarFromPhoto: RequestHandler;
  getAvatarUsage: RequestHandler;
  getAvatarImage: RequestHandler;
}

const avatarGenerationController = {} as AvatarGenerationController;

avatarGenerationController.createAvatar = async (
  req: Request, res: Response, next: NextFunction
) => {
  try {
    const userId = req.authUserId;
    if (!userId) return res.status(401).json({ error: "Authentication required" });

    const profile = await getUserProfileByUserId(userId);
    if (!profile) {
      return res.status(404).json({ error: "User profile not found" });
    }
    const avatar = await createAvatarGenerationWithinMonthlyLimit({
      userProfileId: profile.id,
      promptVersion: "v1",
      model: OPENAI_IMAGE_MODEL,
      status: "pending",
      imageUrl: null,
      layoutPreset: mapBodyShapeToLayoutPreset(profile.body_shape),
    }, getAvatarGenerationQuota(process.env, userId).admissionLimit);
    if (!avatar) {
      return res.status(429).json({
        error: "Monthly avatar generation limit reached. Please try again next month.",
      });
    }
    return res.status(201).json(avatar);
  } catch (error) {
    return next({ log: `createAvatar: ${error}`, status: 500, message: { err: "Failed to create avatar" } });
  }
};

avatarGenerationController.generateAvatarFromPhoto = async (
  req: Request, res: Response, next: NextFunction
) => {
  const parsedId = Number(req.params.id);
  const diagnostics = createGenerationDiagnostics(Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : null);
  diagnostics.stage("request_received");
  try {
    const userId = req.authUserId;
    if (!userId) return res.status(401).json({ error: "Authentication required" });

    const avatarId = Number(req.params.id);
    if (!Number.isFinite(avatarId) || avatarId <= 0) {
      return res.status(400).json({ error: "Invalid avatar generation id" });
    }

    const { bodyType } = req.body as { bodyType?: unknown };
    if (!isBodyType(bodyType)) {
      return res.status(400).json({ error: "Invalid bodyType. Must be: rectangle | pear | hourglass | apple" });
    }

    const uploadsDirectory = path.resolve(process.cwd(), "public", "uploads");
    const generatedDirectory = path.resolve(process.cwd(), "public", "generated-avatars");
    const result = await runAvatarGenerationAttempt(avatarId, userId, bodyType, {
      find: getAvatarGenerationByIdForUser,
      claim: claimPendingAvatarGeneration,
      async getSourceImagePath(ownerId) {
        const profileResult = await db.query(
          `SELECT reference_photo_url FROM profiles WHERE id = $1`,
          [ownerId]
        );
        const storedPath = profileResult.rows[0]?.reference_photo_url;
        return storedPath
          ? resolveManagedFile(storedPath, uploadsDirectory, "/uploads")
          : null;
      },
      generate: generateAvatarFromPhoto,
      async persistReady(id, ownerId, generated, layoutPreset) {
        return persistReadyGenerationAndActiveAvatar(
          id, ownerId, generated.imageUrl, layoutPreset
        );
      },
      async markFailed(id, ownerId) {
        await updateAvatarGenerationById(id, ownerId, { status: "failed" });
      },
      async removeGeneratedFile(outputPath) {
        await removeFileWithinDirectory(outputPath, generatedDirectory);
      },
    }, diagnostics);

    if (result.kind === "not-found") {
      return res.status(404).json({ error: "Avatar generation not found" });
    }
    if (result.kind === "processing") {
      return res.status(409).json({ error: "Avatar generation is already processing" });
    }
    if (result.kind === "failed") {
      return res.status(409).json({ error: "Create a new avatar generation to try again" });
    }
    return res.status(200).json({
      ...result.generation,
      ...(result.skinToneHex !== undefined ? { skinToneHex: result.skinToneHex } : {}),
    });

  } catch (error) {
    diagnostics.fail(error);
    return next({
      log: `generateAvatarFromPhoto failed`,
      status: 500,
      message: generationFailureResponse,
    });
  }
};

avatarGenerationController.getAvatarById = async (
  req: Request, res: Response, next: NextFunction
) => {
  try {
    const userId = req.authUserId;
    if (!userId) return res.status(401).json({ error: "Authentication required" });

    const avatarId = Number(req.params.id);
    if (!Number.isFinite(avatarId) || avatarId <= 0) {
      return res.status(400).json({ error: "Invalid avatar generation id" });
    }
    const avatar = await getAvatarGenerationByIdForUser(avatarId, userId);
    if (!avatar) {
      return res.status(404).json({ error: "Avatar generation not found" });
    }
    return res.status(200).json(avatar);
  } catch (error) {
    return next({ log: `getAvatarById: ${error}`, status: 500, message: { err: "Failed to fetch avatar" } });
  }
};

avatarGenerationController.getLatestAvatarByUserId = async (
  req: Request, res: Response, next: NextFunction
) => {
  try {
    const userId = req.authUserId;
    if (!userId) return res.status(401).json({ error: "Authentication required" });
    
    const profile = await getUserProfileByUserId(userId);
    if (!profile) {
      return res.status(404).json({ error: "User profile not found" });
    }
    const avatar = await getLatestAvatarGenerationByUserProfileId(profile.id);
    if (!avatar) {
      return res.status(404).json({ error: "No avatar generation found" });
    }
    return res.status(200).json(avatar);
  } catch (error) {
    return next({ log: `getLatestAvatarByUserId: ${error}`, status: 500, message: { err: "Failed to fetch avatar" } });
  }
};

avatarGenerationController.getAvatarUsage = async (
  req: Request, res: Response, next: NextFunction
) => {
  try {
    const userId = req.authUserId;
    if (!userId) return res.status(401).json({ error: "Authentication required" });

    const used = await countAvatarGenerationsThisMonth(userId);
    return res.status(200).json(getAvatarGenerationQuota(process.env, userId).usage(used));
  } catch (error) {
    return next({
      log: `getAvatarUsage: ${error}`,
      status: 500,
      message: { err: "Failed to get avatar usage" },
    });
  }
};

avatarGenerationController.getAvatarImage = createAvatarImageHandler({
  findAvatar: getAvatarGenerationByIdForUser,
});

export default avatarGenerationController;

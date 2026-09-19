import db from "../db/connect";
import path from "node:path";
import type { Request, Response, NextFunction, RequestHandler } from "express";

import {
  createAvatarGeneration,
  getAvatarGenerationByIdForUser,
  getLatestAvatarGenerationByUserProfileId,
  updateAvatarGenerationById,
  generateAvatarFromPhoto, countAvatarGenerationsThisMonth, OPENAI_IMAGE_MODEL
} from "../services/avatarGenerationService";

import { getUserProfileByUserId } from "../services/userProfileService";
import { createAvatarImageHandler } from "./avatarImageHandler";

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
    const avatar = await createAvatarGeneration({
      userProfileId: profile.id,
      promptVersion: "v1",
      model: OPENAI_IMAGE_MODEL,
      status: "pending",
      imageUrl: null,
      layoutPreset: mapBodyShapeToLayoutPreset(profile.body_shape),
    });
    return res.status(201).json(avatar);
  } catch (error) {
    return next({ log: `createAvatar: ${error}`, status: 500, message: { err: "Failed to create avatar" } });
  }
};

avatarGenerationController.generateAvatarFromPhoto = async (
  req: Request, res: Response, next: NextFunction
) => {
  let ownedAvatarId: number | null = null;
  let ownedUserId: string | null = null;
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

    const avatar = await getAvatarGenerationByIdForUser(avatarId, userId);
    if (!avatar) {
      return res.status(404).json({ error: "Avatar generation not found" });
    }
    ownedAvatarId = avatarId;
    ownedUserId = userId;

    const profileResult = await db.query(
  `
    SELECT
      id,
      reference_photo_url
    FROM profiles
    WHERE id = $1
  `,
  [userId]
);

const profile = profileResult.rows[0];

    if (!profile) {
      return res.status(404).json({ error: "User profile not found" });
    };

    if (!profile.reference_photo_url) {
      return res.status(400).json({ error: "No reference photo found. Please upload a photo first." });
    };

    const monthlyGenerationCount = await countAvatarGenerationsThisMonth(
  userId
);

if (monthlyGenerationCount > 3) {
  return res.status(429).json({
    error: "Monthly avatar generation limit reached. Please try again next month.",
  });
}

    const sourceImagePath = path.resolve(
      process.cwd(), "public",
      profile.reference_photo_url.replace(/^\//, "")
    );

    await updateAvatarGenerationById(avatarId, userId, { status: "processing" });

    const generated = await generateAvatarFromPhoto({
      generationId: avatarId,
      sourceImagePath,
      bodyType,
    });

    const updated = await updateAvatarGenerationById(avatarId, userId, {
      status: "ready",
      imageUrl: generated.imageUrl,
      layoutPreset: avatar.layout_preset,
    });

    return res.status(200).json({
      ...updated,
      skinToneHex: generated.skinToneHex,
    });

  } catch (error) {
    if (ownedAvatarId !== null && ownedUserId !== null) {
      await updateAvatarGenerationById(ownedAvatarId, ownedUserId, { status: "failed" }).catch(() => {});
    }
    return next({ log: `generateAvatarFromPhoto: ${error}`, status: 500, message: { err: String(error) } });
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
    const limit = 3;
    const remaining = Math.max(limit - used, 0);

    return res.status(200).json({
      used,
      limit,
      remaining,
    });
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

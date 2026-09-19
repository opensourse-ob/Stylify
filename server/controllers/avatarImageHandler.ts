import path from "node:path";
import type { NextFunction, Request, RequestHandler, Response } from "express";

type AvatarGeneration = { image_url?: string | null };

export function createAvatarImageHandler({
  findAvatar,
  generatedDirectory = path.resolve(process.cwd(), "public", "generated-avatars"),
}: {
  findAvatar: (id: number, userId: string) => Promise<AvatarGeneration | null>;
  generatedDirectory?: string;
}): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.authUserId;
      if (!userId) return res.status(401).json({ error: "Authentication required" });

      const avatarId = Number(req.params.id);
      if (!Number.isFinite(avatarId) || avatarId <= 0) {
        return res.status(400).json({ error: "Invalid avatar generation id" });
      }

      const avatar = await findAvatar(avatarId, userId);
      if (!avatar) {
        return res.status(404).json({ error: "Avatar generation not found" });
      }
      if (!avatar.image_url) {
        return res.status(404).json({ error: "Avatar image not found" });
      }

      return res.sendFile(path.basename(avatar.image_url), {
        root: generatedDirectory,
      });
    } catch (error) {
      return next({
        log: `getAvatarImage: ${error}`,
        status: 500,
        message: { err: "Failed to fetch avatar image" },
      });
    }
  };
}

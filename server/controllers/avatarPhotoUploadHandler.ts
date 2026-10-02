import type { NextFunction, Request, RequestHandler, Response } from "express";
import path from "node:path";
import { removeFileWithinDirectory, removeManagedFile } from "../services/managedFile";

type Database = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
};

export function createAvatarPhotoUploadHandler(
  database: Database,
  options: {
    uploadDirectory?: string;
    removeNewFile?: (filePath: string) => Promise<void>;
    removeOldFile?: (storedPath: string) => Promise<void>;
  } = {}
): RequestHandler {
  const uploadDirectory = options.uploadDirectory ??
    path.resolve(process.cwd(), "public", "uploads");
  const removeNewFile = options.removeNewFile ?? (async (filePath: string) => {
    await removeFileWithinDirectory(filePath, uploadDirectory);
  });
  const removeOldFile = options.removeOldFile ?? (async (storedPath: string) => {
    await removeManagedFile(storedPath, uploadDirectory, "/uploads");
  });

  return async (req: Request, res: Response, next: NextFunction) => {
    let newFilePath: string | null = null;
    try {
      const userId = req.authUserId;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }
      newFilePath = req.file.path;

      const imageUrl = `/uploads/${req.file.filename}`;
      await database.query("BEGIN");
      const previous = await database.query(
        `SELECT reference_photo_url FROM profiles WHERE id = $1 FOR UPDATE`,
        [userId]
      );
      if (!previous.rows.length) {
        await database.query("ROLLBACK");
        await removeNewFile(newFilePath);
        return res.status(404).json({ error: "User profile not found" });
      }
      const { rows } = await database.query(
        `UPDATE profiles
         SET reference_photo_url = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, display_name, body_type, fit_preference,
                   onboarding_completed, reference_photo_url, created_at, updated_at`,
        [imageUrl, userId]
      );

      if (!rows.length) {
        await database.query("ROLLBACK");
        await removeNewFile(newFilePath);
        return res.status(404).json({ error: "User profile not found" });
      }
      await database.query("COMMIT");
      newFilePath = null;

      const previousPath = (previous.rows[0] as { reference_photo_url?: string | null })
        .reference_photo_url;
      if (previousPath && previousPath !== imageUrl) {
        await removeOldFile(previousPath).catch(() => {});
      }

      return res.status(201).json({
        message: "Photo uploaded successfully",
        filename: req.file.filename,
        imageUrl,
        profile: rows[0],
      });
    } catch (error) {
      await database.query("ROLLBACK").catch(() => {});
      if (newFilePath) await removeNewFile(newFilePath).catch(() => {});
      return next({
        log: `uploadPhoto: ${error}`,
        status: 500,
        message: { err: "Failed to upload avatar photo" },
      });
    }
  };
}

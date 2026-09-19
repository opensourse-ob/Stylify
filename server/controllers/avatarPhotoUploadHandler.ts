import type { NextFunction, Request, RequestHandler, Response } from "express";

type Database = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
};

export function createAvatarPhotoUploadHandler(database: Database): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.authUserId;
      if (!userId) {
        return res.status(401).json({ error: "Authentication required" });
      }

      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const imageUrl = `/uploads/${req.file.filename}`;
      const { rows } = await database.query(
        `UPDATE profiles
         SET reference_photo_url = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, display_name, body_type, fit_preference,
                   onboarding_completed, reference_photo_url, created_at, updated_at`,
        [imageUrl, userId]
      );

      if (!rows.length) {
        return res.status(404).json({ error: "User profile not found" });
      }

      return res.status(201).json({
        message: "Photo uploaded successfully",
        filename: req.file.filename,
        imageUrl,
        profile: rows[0],
      });
    } catch (error) {
      return next({
        log: `uploadPhoto: ${error}`,
        status: 500,
        message: { err: "Failed to upload avatar photo" },
      });
    }
  };
}

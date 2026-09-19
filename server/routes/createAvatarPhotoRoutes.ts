import { Router, type RequestHandler } from "express";

export function createAvatarPhotoRoutes({
  authenticate,
  authorizeUserId,
  parseUpload,
  uploadPhoto,
}: {
  authenticate: RequestHandler;
  authorizeUserId: RequestHandler;
  parseUpload: RequestHandler;
  uploadPhoto: RequestHandler;
}) {
  const router = Router();
  router.post(
    "/user/:userId/upload-photo",
    authenticate,
    authorizeUserId,
    parseUpload,
    uploadPhoto
  );
  return router;
}

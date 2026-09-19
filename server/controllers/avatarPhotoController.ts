import type { RequestHandler } from "express";
import db from "../db/connect";
import { createAvatarPhotoUploadHandler } from "./avatarPhotoUploadHandler";

interface AvatarPhotoController {
  uploadPhoto: RequestHandler;
}

const avatarPhotoController = {} as AvatarPhotoController;

avatarPhotoController.uploadPhoto = createAvatarPhotoUploadHandler(db);

export default avatarPhotoController;

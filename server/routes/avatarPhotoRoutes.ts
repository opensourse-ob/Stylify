import avatarPhotoController from "../controllers/avatarPhotoController";
import uploadAvatarPhoto from "../middleware/uploadAvatarPhoto";
import {
  requireMatchingUserId,
  requireSupabaseAuth,
} from "../middleware/requireSupabaseAuth";
import { createAvatarPhotoRoutes } from "./createAvatarPhotoRoutes";

const router = createAvatarPhotoRoutes({
  authenticate: requireSupabaseAuth,
  authorizeUserId: requireMatchingUserId,
  parseUpload: uploadAvatarPhoto.single("photo"),
  uploadPhoto: avatarPhotoController.uploadPhoto,
});

export default router;

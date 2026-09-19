import avatarGenerationController from "../controllers/avatarGenerationController";
import {
  requireMatchingUserId,
  requireSupabaseAuth,
} from "../middleware/requireSupabaseAuth";
import { createAvatarGenerationRoutes } from "./createAvatarGenerationRoutes";

const router = createAvatarGenerationRoutes({
  controller: avatarGenerationController,
  authenticate: requireSupabaseAuth,
  authorizeUserId: requireMatchingUserId,
});

export default router;

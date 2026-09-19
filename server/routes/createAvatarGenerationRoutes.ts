import { Router, type RequestHandler } from "express";

type Controller = {
  createAvatar: RequestHandler;
  generateAvatarFromPhoto: RequestHandler;
  getLatestAvatarByUserId: RequestHandler;
  getAvatarUsage: RequestHandler;
  getAvatarImage: RequestHandler;
  getAvatarById: RequestHandler;
};

export function createAvatarGenerationRoutes({
  controller,
  authenticate,
  authorizeUserId,
}: {
  controller: Controller;
  authenticate: RequestHandler;
  authorizeUserId: RequestHandler;
}) {
  const router = Router();

  router.post("/user/:userId", authenticate, authorizeUserId, controller.createAvatar);
  router.post("/:id/generate-from-photo", authenticate, controller.generateAvatarFromPhoto);
  router.get(
    "/user/:userId/latest",
    authenticate,
    authorizeUserId,
    controller.getLatestAvatarByUserId
  );
  router.get(
    "/user/:userId/usage",
    authenticate,
    authorizeUserId,
    controller.getAvatarUsage
  );
  router.get("/:id/image", authenticate, controller.getAvatarImage);
  router.get("/:id", authenticate, controller.getAvatarById);

  return router;
}

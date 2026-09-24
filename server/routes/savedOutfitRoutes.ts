import { Router, type RequestHandler } from "express";

type SavedOutfitController = {
  create: RequestHandler;
  list: RequestHandler;
  getOne: RequestHandler;
  remove: RequestHandler;
};

export function createSavedOutfitRoutes(
  controller: SavedOutfitController,
  authenticate: RequestHandler
) {
  const router = Router();
  router.use(authenticate);
  router.post("/", controller.create);
  router.get("/", controller.list);
  router.get("/:outfitId", controller.getOne);
  router.delete("/:outfitId", controller.remove);
  return router;
}

import path from "node:path";
import type { NextFunction, Request, RequestHandler, Response, Router } from "express";
import express from "express";
import cors from "cors";
import { createGetWearAsset } from "./controllers/wearAssetController.js";

type AppRoutes = {
  outfitRoutes: Router;
  itemRoutes: Router;
  avatarGenerationRoutes: Router;
  avatarPhotoRoutes: Router;
  savedOutfitRoutes?: Router;
  publicDirectory?: string;
  getWearAsset?: RequestHandler;
  ownerGarmentDraftRoutes?: Router;
  ownerGarmentDraftProposalRoutes?: Router;
};

export function createApp({
  outfitRoutes,
  itemRoutes,
  avatarGenerationRoutes,
  avatarPhotoRoutes,
  savedOutfitRoutes,
  publicDirectory = path.resolve(process.cwd(), "public"),
  getWearAsset = createGetWearAsset(),
  ownerGarmentDraftRoutes,
  ownerGarmentDraftProposalRoutes,
}: AppRoutes) {
  const app = express();

  app.use(
    cors({
      origin: ["http://localhost:5173", "http://localhost:5174"],
      credentials: true,
    })
  );
  app.use(express.json());

  app.use(["/uploads", "/generated-avatars"], (_req, res) => {
    res.status(404).send("Not found");
  });
  app.use(express.static(publicDirectory));

  app.get("/health", (_req, res) => res.status(200).json({ ok: true }));
  app.get("/api/wear-assets/:checksum", getWearAsset);
  if (ownerGarmentDraftRoutes) app.use("/api/owner/garment-drafts", ownerGarmentDraftRoutes);
  if (ownerGarmentDraftProposalRoutes) app.use("/api/owner/garment-draft-proposals", ownerGarmentDraftProposalRoutes);

  // Legacy integer-ID user/profile routes are intentionally disabled pending
  // legacy-data migration. No user-measurements HTTP route is mounted.
  app.use("/api/outfits", outfitRoutes);
  if (savedOutfitRoutes) app.use("/api/saved-outfits", savedOutfitRoutes);
  app.use("/api/items", itemRoutes);
  app.use("/api/avatar-generations", avatarGenerationRoutes);
  app.use("/api/avatar-photo", avatarPhotoRoutes);

  app.use((_req, res) => {
    res.status(404).send("oops, nothing here!");
  });

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const defaultErr = {
      log: "Express error handler caught unknown middleware error",
      status: 500,
      message: { err: "An error occurred" },
    };
    const errorObj = Object.assign({}, defaultErr, err);
    console.error(errorObj.log, err);
    return res.status(errorObj.status).json(errorObj.message);
  });

  return app;
}

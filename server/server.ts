// server/server.ts
import path from "path";
import "dotenv/config";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

import { createApp } from "./app";
import outfitRoutes from "./routes/outfitRoutes";
import itemRoutes from "./routes/itemRoutes";
import avatarGenerationRoutes from "./routes/avatarGenerationRoutes";
import avatarPhotoRoutes from "./routes/avatarPhotoRoutes"
import { pool } from "./db/connect";
import { createSavedOutfitController } from "./controllers/savedOutfitController";
import { requireSupabaseAuth } from "./middleware/requireSupabaseAuth";
import { createSavedOutfitRoutes } from "./routes/savedOutfitRoutes";
import { requireOwnerAccess } from "./middleware/requireOwnerAccess";
import { createOwnerGarmentDraftProposalRoutes, createOwnerGarmentDraftRoutes } from "./routes/ownerGarmentDraftRoutes";
import { createWearPngStorage } from "./services/wearPngStorage";
import { createGarmentGeometryProfileRepository } from "./services/garmentGeometryRepository";
import { createCatalogGarmentWithDraft } from "./services/createCatalogGarmentWorkflow";

const savedOutfitRoutes = createSavedOutfitRoutes(
  createSavedOutfitController(pool),
  requireSupabaseAuth
);
const wearPngStorage = createWearPngStorage();
const garmentGeometryRepository = createGarmentGeometryProfileRepository(pool);
const ownerGarmentDraftRoutes = createOwnerGarmentDraftRoutes({
  authenticate: requireSupabaseAuth,
  authorizeOwner: requireOwnerAccess,
  createDraft: (input) => createCatalogGarmentWithDraft(input, {
    pool,
    repository: garmentGeometryRepository,
    storage: wearPngStorage,
  }),
});
const ownerGarmentDraftProposalRoutes = createOwnerGarmentDraftProposalRoutes({
  authenticate: requireSupabaseAuth,
  authorizeOwner: requireOwnerAccess,
});

const PORT = Number(process.env.PORT) || 3000;
const app = createApp({
  outfitRoutes,
  itemRoutes,
  avatarGenerationRoutes,
  avatarPhotoRoutes,
  savedOutfitRoutes,
  ownerGarmentDraftRoutes,
  ownerGarmentDraftProposalRoutes,
});

app.listen(PORT, () => {
  console.log(`Server listening on port: ${PORT}`);
});

export default app;

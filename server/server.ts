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

const savedOutfitRoutes = createSavedOutfitRoutes(
  createSavedOutfitController(pool),
  requireSupabaseAuth
);

const PORT = Number(process.env.PORT) || 3000;
const app = createApp({
  outfitRoutes,
  itemRoutes,
  avatarGenerationRoutes,
  avatarPhotoRoutes,
  savedOutfitRoutes,
});

app.listen({ port: PORT, host: process.env.HOST }, () => {
  console.log(`Server listening on port: ${PORT}`);
});

export default app;

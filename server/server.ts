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

const PORT = Number(process.env.PORT) || 3000;
const app = createApp({
  outfitRoutes,
  itemRoutes,
  avatarGenerationRoutes,
  avatarPhotoRoutes,
});

app.listen(PORT, () => {
  console.log(`Server listening on port: ${PORT}`);
});

export default app;

// server/server.ts
import path from "path";
import "dotenv/config";
import dotenv from "dotenv";
import type { Request, Response, NextFunction } from "express";
import express from "express";
import cors from "cors";

dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

import db from "./db/connect";

import outfitRoutes from "./routes/outfitRoutes";
import userRouter from "./routes/userRoutes";
import itemRoutes from "./routes/itemRoutes";
import userProfileRoutes from "./routes/userProfileRoutes";
import avatarGenerationRoutes from "./routes/avatarGenerationRoutes";
import avatarPhotoRoutes from "./routes/avatarPhotoRoutes"

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(
  cors({
    origin: ["http://localhost:5173", "http://localhost:5174"],
    credentials: true,
  })
);

app.use(express.json());

app.use(express.static(path.resolve(process.cwd(), "public")));

// health-check для оркестратора/браузера
app.get("/health", (_req, res) => res.status(200).json({ ok: true }));

// явный ping к БД
app.get("/api/dbcheck", async (_req, res) => {
  try {
    const now = await db.ping();
    res.json({ ok: true, now });
  } catch (e: any) {
    console.error("DB check failed:", e);
    res.status(500).json({ ok: false, error: e?.message || String(e) });
  }
});

(async () => {
  try {
    const now = await db.ping();
  } catch (e) {
    console.error("❌ DB connect failed:", e);
  }
})();

app.use("/api/users", userRouter);
app.use("/api/outfits", outfitRoutes);
app.use("/api/items", itemRoutes);
app.use("/api/user-profiles", userProfileRoutes);
app.use("/api/avatar-generations", avatarGenerationRoutes);
app.use("/api/avatar-photo", avatarPhotoRoutes);


app.use((req, res) => {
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

app.listen(PORT, () => {
  console.log(`Server listening on port: ${PORT}`);
});

export default app;

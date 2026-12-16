import path from "node:path";
import dotenv from "dotenv";

// Shell values win, followed by the server-local file and the documented root file.
dotenv.config({ path: [path.join(__dirname, ".env"), path.join(__dirname, "../.env")] });

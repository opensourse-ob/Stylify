import { pool } from "../db/connect";
import { createGetOutfit } from "../services/catalogService";

export const getOutfit = createGetOutfit((text, values) => pool.query(text, values));

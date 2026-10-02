import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  deleteSavedOutfit,
  getSavedOutfit,
  listSavedOutfits,
  SAVED_OUTFIT_SLOTS,
  saveOutfit,
  SavedOutfitValidationError,
  type SavedOutfitDatabase,
  type SavedOutfitItemInput,
  type SavedOutfitSlot,
} from "../services/savedOutfitService";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseItems(body: unknown): SavedOutfitItemInput[] | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (Object.prototype.hasOwnProperty.call(body, "userId")) return null;
  const items = (body as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 4) return null;

  const seen = new Set<string>();
  const parsed: SavedOutfitItemInput[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const { slot, itemId } = item as { slot?: unknown; itemId?: unknown };
    if (typeof slot !== "string" || !SAVED_OUTFIT_SLOTS.includes(slot as SavedOutfitSlot)) {
      return null;
    }
    if (seen.has(slot)) return null;
    if (typeof itemId !== "string" || itemId.trim().length === 0) return null;
    seen.add(slot);
    parsed.push({ slot: slot as SavedOutfitSlot, itemId });
  }
  return parsed;
}

export function createSavedOutfitController(database: SavedOutfitDatabase) {
  const create: RequestHandler = async (req, res, next) => {
    const userId = req.authUserId;
    if (!userId) return res.status(401).json({ error: "Authentication required" });
    const items = parseItems(req.body);
    if (!items) return res.status(400).json({ error: "Invalid saved outfit" });

    try {
      return res.status(201).json(await saveOutfit(database, userId, items));
    } catch (error) {
      if (error instanceof SavedOutfitValidationError) {
        return res.status(400).json({ error: error.message });
      }
      return next(error);
    }
  };

  const list: RequestHandler = async (req, res, next) => {
    if (!req.authUserId) return res.status(401).json({ error: "Authentication required" });
    try {
      return res.status(200).json(await listSavedOutfits(database, req.authUserId));
    } catch (error) {
      return next(error);
    }
  };

  const getOne: RequestHandler = async (req, res, next) => {
    if (!req.authUserId) return res.status(401).json({ error: "Authentication required" });
    const outfitId = req.params.outfitId;
    if (typeof outfitId !== "string" || !UUID_PATTERN.test(outfitId)) {
      return res.status(400).json({ error: "Invalid saved outfit id" });
    }
    try {
      const outfit = await getSavedOutfit(database, req.authUserId, outfitId);
      return outfit
        ? res.status(200).json(outfit)
        : res.status(404).json({ error: "Saved outfit not found" });
    } catch (error) {
      return next(error);
    }
  };

  const remove: RequestHandler = async (req, res, next) => {
    if (!req.authUserId) return res.status(401).json({ error: "Authentication required" });
    const outfitId = req.params.outfitId;
    if (typeof outfitId !== "string" || !UUID_PATTERN.test(outfitId)) {
      return res.status(400).json({ error: "Invalid saved outfit id" });
    }
    try {
      const deleted = await deleteSavedOutfit(database, req.authUserId, outfitId);
      return deleted
        ? res.status(204).end()
        : res.status(404).json({ error: "Saved outfit not found" });
    } catch (error) {
      return next(error);
    }
  };

  return { create, list, getOne, remove };
}

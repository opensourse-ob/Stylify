export const SAVED_OUTFIT_SLOTS = ["top", "bottom", "outerwear", "shoes"] as const;
export type SavedOutfitSlot = (typeof SAVED_OUTFIT_SLOTS)[number];

export type SavedOutfitItemInput = {
  slot: SavedOutfitSlot;
  itemId: string;
};

type QueryResult = { rows: any[] };
type Queryable = {
  query: (text: string, values?: unknown[]) => Promise<QueryResult>;
};
type TransactionClient = Queryable & { release: () => void };
export type SavedOutfitDatabase = Queryable & {
  connect: () => Promise<TransactionClient>;
};

const CATEGORY_BY_SLOT: Record<SavedOutfitSlot, string> = {
  top: "tops",
  bottom: "bottoms",
  outerwear: "outerwear",
  shoes: "shoes",
};

export class SavedOutfitValidationError extends Error {}

function canonicalItem(row: any) {
  if (row.canonical_item_id == null) return null;
  return {
    id: row.canonical_item_id,
    name: row.item_name,
    category: row.item_category,
    image: row.item_image,
    fitIntent: row.item_fit_intent,
    universal_fit: row.item_universal_fit,
    style_tags: row.item_style_tags,
    z_index: row.item_z_index,
  };
}

function mapRows(rows: any[]) {
  const outfits = new Map<string, { id: string; created_at: string; items: any[] }>();
  for (const row of rows) {
    let outfit = outfits.get(row.id);
    if (!outfit) {
      outfit = { id: row.id, created_at: row.created_at, items: [] };
      outfits.set(row.id, outfit);
    }
    if (row.slot != null) {
      outfit.items.push({
        slot: row.slot,
        itemId: row.item_id,
        item: canonicalItem(row),
      });
    }
  }
  return [...outfits.values()];
}

const SELECT_SAVED_OUTFITS = `
SELECT so.id, so.created_at, soi.slot, soi.item_id,
       i.id AS canonical_item_id, i.name AS item_name,
       i.category AS item_category, i.image AS item_image,
       i.style_tags AS item_style_tags, i.z_index AS item_z_index,
       i.fit_intent AS item_fit_intent, COALESCE(i.universal_fit, false) AS item_universal_fit
FROM saved_outfits so
LEFT JOIN saved_outfit_items soi ON soi.saved_outfit_id = so.id
LEFT JOIN items i ON i.id = soi.item_id`;

const SLOT_ORDER = `CASE soi.slot
  WHEN 'top' THEN 1 WHEN 'bottom' THEN 2
  WHEN 'outerwear' THEN 3 WHEN 'shoes' THEN 4 END`;

export async function saveOutfit(
  database: SavedOutfitDatabase,
  userId: string,
  items: SavedOutfitItemInput[]
) {
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const itemIds = items.map((item) => item.itemId);
    const catalogResult = await client.query(
      `SELECT id, name, category, image, style_tags, z_index,
              fit_intent AS "fitIntent", COALESCE(universal_fit, false) AS universal_fit
       FROM items
       WHERE id = ANY($1::text[])`,
      [itemIds]
    );
    const catalogById = new Map(catalogResult.rows.map((row) => [row.id, row]));

    for (const input of items) {
      const catalogItem = catalogById.get(input.itemId);
      if (!catalogItem) {
        throw new SavedOutfitValidationError("Catalog item not found");
      }
      if (catalogItem.category !== CATEGORY_BY_SLOT[input.slot]) {
        throw new SavedOutfitValidationError("Catalog item category does not match slot");
      }
    }

    const parentResult = await client.query(
      `INSERT INTO saved_outfits (user_id)
       VALUES ($1)
       RETURNING id, created_at`,
      [userId]
    );
    const parent = parentResult.rows[0];

    for (const input of items) {
      await client.query(
        `INSERT INTO saved_outfit_items (saved_outfit_id, slot, item_id)
         VALUES ($1, $2, $3)`,
        [parent.id, input.slot, input.itemId]
      );
    }

    await client.query("COMMIT");
    return {
      id: parent.id,
      created_at: parent.created_at,
      items: items.map((input) => {
        const item = catalogById.get(input.itemId);
        return { slot: input.slot, itemId: input.itemId, item };
      }),
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original transaction error.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function listSavedOutfits(database: Queryable, userId: string) {
  const result = await database.query(
    `${SELECT_SAVED_OUTFITS}
     WHERE so.user_id = $1
     ORDER BY so.created_at DESC, so.id DESC, ${SLOT_ORDER}`,
    [userId]
  );
  return mapRows(result.rows);
}

export async function getSavedOutfit(
  database: Queryable,
  userId: string,
  outfitId: string
) {
  const result = await database.query(
    `${SELECT_SAVED_OUTFITS}
     WHERE so.id = $1 AND so.user_id = $2
     ORDER BY ${SLOT_ORDER}`,
    [outfitId, userId]
  );
  return mapRows(result.rows)[0] ?? null;
}

export async function deleteSavedOutfit(
  database: Queryable,
  userId: string,
  outfitId: string
) {
  const result = await database.query(
    `DELETE FROM saved_outfits
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [outfitId, userId]
  );
  return result.rows.length > 0;
}

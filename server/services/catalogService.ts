import type { Request, Response } from "express";

export const CATALOG_STYLES = ["all", "casual", "sport", "classic"] as const;
export type CatalogStyle = (typeof CATALOG_STYLES)[number];

export const CATALOG_SQL = `
SELECT i.id, i.name, i.category, i.image, i.style_tags, i.z_index,
       i.fit_intent AS "fitIntent"
FROM items i
WHERE i.category = $1
  AND (
    $2 = 'all'
    OR EXISTS (
      SELECT 1
      FROM unnest(COALESCE(i.style_tags, ARRAY[]::text[])) AS tag
      WHERE lower(tag) = $2
    )
  )
  AND i.universal_fit = true
ORDER BY i.category ASC, i.id ASC
LIMIT $3`;

type Query = (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>;

export function normalizeCatalogStyle(value: unknown): CatalogStyle | null {
  if (value === undefined) return "all";
  return typeof value === "string" && CATALOG_STYLES.includes(value as CatalogStyle)
    ? value as CatalogStyle
    : null;
}

export function createGetOutfit(query: Query) {
  return async function getOutfit(req: Request, res: Response) {
    const style = normalizeCatalogStyle(req.query.style);
    if (!style) {
      return res.status(400).json({ error: "Unsupported catalog style" });
    }

    const requestedLimit = Number(req.query.limit ?? 12);
    const limitPerCategory = Number.isInteger(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 12)
      : 12;
    const categories = ["tops", "bottoms", "outerwear", "shoes"];

    try {
      const pairs = await Promise.all(
        categories.map(async (category) => {
          const { rows } = await query(CATALOG_SQL, [category, style, limitPerCategory]);
          return [category, rows] as const;
        })
      );
      return res.status(200).json(Object.fromEntries(pairs));
    } catch {
      return res.status(500).json({ error: "Unable to load catalog" });
    }
  };
}

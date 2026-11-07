import type { RequestHandler } from "express";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseOwnerUserIds(value: string | undefined): ReadonlySet<string> | null {
  if (!value?.trim()) return null;
  const entries = value.split(",").map((entry) => entry.trim().toLowerCase());
  if (entries.some((entry) => !UUID_PATTERN.test(entry))) return null;
  const ownerIds = new Set(entries);
  return ownerIds.size > 0 ? ownerIds : null;
}

export function createRequireOwnerAccess(
  readOwnerUserIds: () => string | undefined = () => process.env.OWNER_USER_IDS,
): RequestHandler {
  return (req, res, next) => {
    if (!req.authUserId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const ownerIds = parseOwnerUserIds(readOwnerUserIds());
    if (!ownerIds?.has(req.authUserId.toLowerCase())) {
      return res.status(403).json({ error: "Forbidden" });
    }

    return next();
  };
}

export const requireOwnerAccess = createRequireOwnerAccess();

import type { NextFunction, Request, RequestHandler, Response } from "express";

type VerifyAccessToken = (token: string) => Promise<string | null>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class AuthConfigurationError extends Error {}

export async function verifySupabaseAccessToken(
  token: string
): Promise<string | null> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new AuthConfigurationError("Supabase authentication is not configured");
  }

  const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) return null;

  const body = (await response.json()) as { id?: unknown };
  return typeof body.id === "string" && UUID_PATTERN.test(body.id)
    ? body.id
    : null;
}

export function createRequireSupabaseAuth(
  verifyAccessToken: VerifyAccessToken = verifySupabaseAccessToken
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authorization = req.get("authorization");
    const match = authorization?.match(/^Bearer ([^\s]+)$/);

    if (!match) {
      return res.status(401).json({ error: "Authentication required" });
    }

    try {
      const userId = await verifyAccessToken(match[1]);
      if (!userId) {
        return res.status(401).json({ error: "Invalid or expired access token" });
      }

      req.authUserId = userId;
      return next();
    } catch (error) {
      if (error instanceof AuthConfigurationError) return next(error);
      return res.status(401).json({ error: "Invalid or expired access token" });
    }
  };
}

export const requireSupabaseAuth = createRequireSupabaseAuth();

export const requireMatchingUserId: RequestHandler = (req, res, next) => {
  if (!req.authUserId) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (req.params.userId !== req.authUserId) {
    return res.status(403).json({ error: "Forbidden" });
  }

  return next();
};

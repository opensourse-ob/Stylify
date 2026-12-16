const MONTHLY_AVATAR_GENERATION_LIMIT = 3;

export function getAvatarGenerationQuota(env: NodeJS.ProcessEnv = process.env, userId?: string) {
  const bypassUserId = env.STYLIFY_AVATAR_GENERATION_BYPASS_USER_ID;
  const bypass = env.NODE_ENV === "development" &&
    env.HOST === "127.0.0.1" &&
    env.STYLIFY_DISABLE_AVATAR_GENERATION_LIMIT === "true" &&
    Boolean(bypassUserId) && bypassUserId === userId;

  return {
    admissionLimit: bypass ? Infinity : MONTHLY_AVATAR_GENERATION_LIMIT,
    usage(used: number) {
      const limit = MONTHLY_AVATAR_GENERATION_LIMIT;
      return { used, limit, remaining: Math.max(limit - used, bypass ? 1 : 0) };
    },
  };
}

type Database = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
};

export async function getLatestReadyAvatarGeneration(
  database: Database,
  userProfileId: string
) {
  const result = await database.query(
    `SELECT * FROM avatar_generations
     WHERE user_profile_id = $1 AND status = 'ready'
     ORDER BY created_at DESC
     LIMIT 1`,
    [userProfileId]
  );

  return result.rows[0] ?? null;
}

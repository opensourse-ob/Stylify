export type ProfileRecord = {
  id: string;
  onboarding_completed: boolean;
  [key: string]: unknown;
};

export async function ensureProfile<T extends ProfileRecord>(
  userId: string,
  repository: {
    read: (userId: string) => Promise<T | null>;
    create: (userId: string) => Promise<T>;
  }
): Promise<T> {
  const existing = await repository.read(userId);
  if (existing) return existing;

  try {
    return await repository.create(userId);
  } catch (createError) {
    const concurrentProfile = await repository.read(userId);
    if (concurrentProfile) return concurrentProfile;
    throw createError;
  }
}

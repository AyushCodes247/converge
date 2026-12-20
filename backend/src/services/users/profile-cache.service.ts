import redis from "@configs/redis.config.js";

const PROFILE_CACHE_TTL = 5 * 60;

const getProfileKey = (publicId: string): string => {
  return `user:profile:${publicId}`;
};

export const getCacheProfile = async <T>(
  publicId: string,
): Promise<T | null> => {
  const cachedProfile = await redis.get(getProfileKey(publicId));

  if (!cachedProfile) {
    return null;
  }

  try {
    return JSON.parse(cachedProfile) as T;
  } catch {
    await redis.del(getProfileKey(publicId));
    return null;
  }
};

export const cacheProfile = async (
  publicId: string,
  profile: Record<string, unknown>,
): Promise<void> => {
  await redis.set(
    getProfileKey(publicId),
    JSON.stringify(profile),
    "EX",
    PROFILE_CACHE_TTL,
  );
};

export const deleteProfileCache = async (publicId: string): Promise<void> => {
  await redis.del(getProfileKey(publicId));
};

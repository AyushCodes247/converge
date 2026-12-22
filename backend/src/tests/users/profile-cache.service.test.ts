
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

// ---------------------------------------------
// Redis Mock
// ---------------------------------------------

const mockRedis = {
  get: jest.fn(),
  set: jest.fn(),
  del: jest.fn(),
};

jest.unstable_mockModule("@configs/redis.config.js", () => ({
  default: mockRedis,
}));

const {
  getCacheProfile,
  cacheProfile,
  deleteProfileCache,
} = await import("../../services/users/profile-cache.service.js");

// ---------------------------------------------
// Test Configuration
// ---------------------------------------------

const PUBLIC_ID = "550e8400-e29b-41d4-a716-446655440000";

const PROFILE_KEY = `user:profile:${PUBLIC_ID}`;

interface TestProfile {
  [key: string]: unknown;
  publicId: string;
  username: string;
  email: string;
  userHandle: string;
}

const mockProfile: TestProfile = {
  publicId: PUBLIC_ID,
  username: "ayush",
  email: "ayush@example.com",
  userHandle: "ayush_dev",
};

// ---------------------------------------------
// Test Setup
// ---------------------------------------------

beforeEach(() => {
  jest.clearAllMocks();
});

// ---------------------------------------------
// Get Cached Profile
// ---------------------------------------------

describe("Profile Cache Service - getCacheProfile()", () => {
  it("should return the cached profile successfully", async () => {
    mockRedis.get.mockResolvedValue(JSON.stringify(mockProfile) as never);

    const result = await getCacheProfile(PUBLIC_ID);

    expect(result).toEqual(mockProfile);

    expect(mockRedis.get).toHaveBeenCalledTimes(1);
    expect(mockRedis.get).toHaveBeenCalledWith(PROFILE_KEY);
  });

  it("should return null when the profile is not cached", async () => {
    mockRedis.get.mockResolvedValue(null as never);

    const result = await getCacheProfile(PUBLIC_ID);

    expect(result).toBeNull();

    expect(mockRedis.get).toHaveBeenCalledWith(PROFILE_KEY);
    expect(mockRedis.del).not.toHaveBeenCalled();
  });

  it("should return null when the cached profile is an empty string", async () => {
    mockRedis.get.mockResolvedValue("" as never);

    const result = await getCacheProfile(PUBLIC_ID);

    expect(result).toBeNull();

    expect(mockRedis.del).not.toHaveBeenCalled();
  });

  it("should parse and return valid cached JSON", async () => {
    const profile = {
      username: "testuser",
      preferences: {
        theme: "dark",
        notifications: true,
      },
    };

    mockRedis.get.mockResolvedValue(JSON.stringify(profile) as never);

    const result = await getCacheProfile(PUBLIC_ID);

    expect(result).toEqual(profile);
  });

  it("should delete corrupted cached JSON and return null", async () => {
    mockRedis.get.mockResolvedValue("{invalid-json}" as never);

    const result = await getCacheProfile(PUBLIC_ID);

    expect(result).toBeNull();

    expect(mockRedis.del).toHaveBeenCalledTimes(1);
    expect(mockRedis.del).toHaveBeenCalledWith(PROFILE_KEY);
  });

  it("should delete cached JSON containing incomplete data", async () => {
    mockRedis.get.mockResolvedValue('{"username":' as never);

    const result = await getCacheProfile(PUBLIC_ID);

    expect(result).toBeNull();

    expect(mockRedis.del).toHaveBeenCalledWith(PROFILE_KEY);
  });

  it("should propagate Redis GET errors", async () => {
    mockRedis.get.mockRejectedValue(new Error("Redis unavailable") as never);

    await expect(
      getCacheProfile(PUBLIC_ID),
    ).rejects.toThrow("Redis unavailable");

    expect(mockRedis.del).not.toHaveBeenCalled();
  });

  it("should propagate Redis DEL errors when removing corrupted JSON", async () => {
    mockRedis.get.mockResolvedValue("{invalid-json}" as never);

    mockRedis.del.mockRejectedValue(
      new Error("Failed to delete corrupted cache") as never,
    );

    await expect(
      getCacheProfile(PUBLIC_ID),
    ).rejects.toThrow("Failed to delete corrupted cache");
  });
});

// ---------------------------------------------
// Cache Profile
// ---------------------------------------------

describe("Profile Cache Service - cacheProfile()", () => {
  it("should cache the profile successfully", async () => {
    mockRedis.set.mockResolvedValue("OK" as never);

    await expect(
      cacheProfile(PUBLIC_ID, { ...mockProfile }),
    ).resolves.toBeUndefined();

    expect(mockRedis.set).toHaveBeenCalledTimes(1);

    expect(mockRedis.set).toHaveBeenCalledWith(
      PROFILE_KEY,
      JSON.stringify(mockProfile),
      "EX",
      5 * 60,
    );
  });

  it("should serialize the profile correctly before caching", async () => {
    const profile = {
      username: "testuser",
      preferences: {
        theme: "dark",
      },
      isActive: true,
    };

    mockRedis.set.mockResolvedValue("OK" as never);

    await cacheProfile(PUBLIC_ID, profile);

    const cachedValue = mockRedis.set.mock.calls[0]?.[1] as string;

    expect(cachedValue).toBe(JSON.stringify(profile));
    expect(JSON.parse(cachedValue!)).toEqual(profile);
  });

  it("should cache an empty profile object", async () => {
    mockRedis.set.mockResolvedValue("OK" as never);

    await cacheProfile(PUBLIC_ID, {});

    expect(mockRedis.set).toHaveBeenCalledWith(
      PROFILE_KEY,
      "{}",
      "EX",
      5 * 60,
    );
  });

  it("should use the correct user-specific cache key", async () => {
    mockRedis.set.mockResolvedValue("OK" as never);

    await cacheProfile(PUBLIC_ID, { ...mockProfile });

    expect(mockRedis.set.mock.calls[0]?.[0]).toBe(PROFILE_KEY);
  });

  it("should propagate Redis SET errors", async () => {
    mockRedis.set.mockRejectedValue(new Error("Redis unavailable") as never);

    await expect(
      cacheProfile(PUBLIC_ID, { ...mockProfile }),
    ).rejects.toThrow("Redis unavailable");
  });

  it("should propagate serialization errors without calling Redis", async () => {
    const circularProfile: Record<string, unknown> = {};

    circularProfile.self = circularProfile;

    await expect(
      cacheProfile(PUBLIC_ID, circularProfile),
    ).rejects.toThrow();

    expect(mockRedis.set).not.toHaveBeenCalled();
  });

  it("should not pass an incorrect TTL to Redis", async () => {
    mockRedis.set.mockResolvedValue("OK" as never);

    await cacheProfile(PUBLIC_ID, { ...mockProfile });

    expect(mockRedis.set.mock.calls[0]?.[3]).toBe(300);
  });
});

// ---------------------------------------------
// Delete Profile Cache
// ---------------------------------------------

describe("Profile Cache Service - deleteProfileCache()", () => {
  it("should delete the profile cache successfully", async () => {
    mockRedis.del.mockResolvedValue(1 as never);

    await expect(
      deleteProfileCache(PUBLIC_ID),
    ).resolves.toBeUndefined();

    expect(mockRedis.del).toHaveBeenCalledTimes(1);
    expect(mockRedis.del).toHaveBeenCalledWith(PROFILE_KEY);
  });

  it("should complete successfully when the cache does not exist", async () => {
    mockRedis.del.mockResolvedValue(0 as never);

    await expect(
      deleteProfileCache(PUBLIC_ID),
    ).resolves.toBeUndefined();

    expect(mockRedis.del).toHaveBeenCalledWith(PROFILE_KEY);
  });

  it("should propagate Redis DEL errors", async () => {
    mockRedis.del.mockRejectedValue(new Error("Redis unavailable") as never);

    await expect(
      deleteProfileCache(PUBLIC_ID),
    ).rejects.toThrow("Redis unavailable");
  });

  it("should delete only the specified user's profile cache", async () => {
    mockRedis.del.mockResolvedValue(1 as never);

    await deleteProfileCache(PUBLIC_ID);

    expect(mockRedis.del).toHaveBeenCalledWith(
      `user:profile:${PUBLIC_ID}`,
    );
  });
});

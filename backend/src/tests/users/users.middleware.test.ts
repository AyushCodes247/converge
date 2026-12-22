import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import type { Request, Response, NextFunction } from "express";

// ---------------------------------------------
// Mocks
// ---------------------------------------------

const mockLimit = jest.fn();
const mockFrom = jest.fn();
const mockWhere = jest.fn();

const mockDb = {
  select: jest.fn(),
};

const mockVerifyAccessToken = jest.fn();
const mockVerifyToken = jest.fn();
const mockGetCacheProfile = jest.fn();
const mockCacheProfile = jest.fn();

const mockUsersTable = {
  publicId: "publicId",
  username: "username",
  email: "email",
  userHandle: "userHandle",
  accountStatus: "accountStatus",
  profilePicUrl: "profilePicUrl",
  avatarUrl: "avatarUrl",
  createdAt: "createdAt",
  deletedAt: "deletedAt",
};

jest.unstable_mockModule("@/index.js", () => ({
  default: mockDb,
}));

jest.unstable_mockModule("@schemas/users/users.schema", () => ({
  usersTable: mockUsersTable,
}));

jest.unstable_mockModule("drizzle-orm", () => ({
  and: jest.fn((...conditions: unknown[]) => conditions),
  eq: jest.fn((column: unknown, value: unknown) => ({
    column,
    value,
  })),
  isNull: jest.fn((column: unknown) => ({
    column,
    isNull: true,
  })),
}));

jest.unstable_mockModule("@utils/authentication.util.js", () => ({
  verifyAccessToken: mockVerifyAccessToken,
}));

jest.unstable_mockModule("@services/users/session-cache.service.js", () => ({
  verifyToken: mockVerifyToken,
}));

jest.unstable_mockModule("@services/users/profile-cache.service.js", () => ({
  cacheProfile: mockCacheProfile,
  getCacheProfile: mockGetCacheProfile,
}));

const { default: auth } = await import("../../middlewares/users.middleware.js");

// ---------------------------------------------
// Test Data
// ---------------------------------------------

const PUBLIC_ID = "user-public-id";
const SESSION_ID = "session-id";
const ACCESS_TOKEN = "valid-access-token";

const mockPayload = {
  publicId: PUBLIC_ID,
  username: "testuser",
  sessionId: SESSION_ID,
};

const mockProfile = {
  publicId: PUBLIC_ID,
  username: "testuser",
  email: "test@example.com",
  userHandle: "test_handle",
  accountStatus: "active",
  sessionId: SESSION_ID,
  profileUrl: "https://example.com/profile.png",
  avatarUrl: "https://example.com/avatar.png",
  createdAt: new Date("2026-12-20T10:00:00.000Z"),
};

const mockDatabaseUser = {
  publicId: PUBLIC_ID,
  username: "testuser",
  email: "test@example.com",
  userHandle: "test_handle",
  accountStatus: "active",
  profileUrl: "https://example.com/profile.png",
  avatarUrl: "https://example.com/avatar.png",
  createdAt: new Date("2026-12-20T10:00:00.000Z"),
};

// ---------------------------------------------
// Helpers
// ---------------------------------------------

const createMocks = (authorization?: string) => {
  const req = {
    headers: {
      authorization,
    },
    user: undefined,
  } as unknown as Request;

  const res = {} as Response;

  // Express NextFunction has overloads. Using an unknown-argument
  // Jest mock avoids incompatibilities between those overloads.
  const next = jest.fn(
    (..._args: unknown[]) => undefined,
  ) as unknown as jest.Mock & NextFunction;

  return { req, res, next };
};

const invoke = async (authorization?: string) => {
  const mocks = createMocks(authorization);

  await auth(mocks.req, mocks.res, mocks.next);

  return mocks;
};

const configureDatabase = (result: unknown[]) => {
  mockLimit.mockResolvedValue(result as never);
};

const configureSuccessfulAuthentication = () => {
  mockVerifyAccessToken.mockReturnValue(mockPayload);
  mockVerifyToken.mockResolvedValue(true as never);
};

// ---------------------------------------------
// Tests
// ---------------------------------------------

describe("Users Authentication Middleware", () => {
  beforeEach(() => {
    mockDb.select.mockImplementation(() => ({
      from: mockFrom,
    }));

    mockFrom.mockReturnValue({
      where: mockWhere,
    });

    mockWhere.mockReturnValue({
      limit: mockLimit,
    });

    configureSuccessfulAuthentication();

    mockGetCacheProfile.mockResolvedValue(mockProfile as never);
    mockCacheProfile.mockResolvedValue(undefined as never);

    configureDatabase([
      {
        accountStatus: "active",
      },
    ]);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // -------------------------------------------
  // Authorization Header
  // -------------------------------------------

  describe("Authorization header", () => {
    it("should reject when the authorization header is missing", async () => {
      const { next } = await invoke();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Unauthorized.",
          statusCode: 401,
        }),
      );

      expect(mockVerifyAccessToken).not.toHaveBeenCalled();
      expect(mockVerifyToken).not.toHaveBeenCalled();
    });

    it("should reject when the authorization header is empty", async () => {
      const { next } = await invoke("");

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );

      expect(mockVerifyAccessToken).not.toHaveBeenCalled();
    });

    it("should reject when the Bearer prefix is missing", async () => {
      const { next } = await invoke(ACCESS_TOKEN);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );

      expect(mockVerifyAccessToken).not.toHaveBeenCalled();
    });

    it("should reject when the authorization scheme is lowercase", async () => {
      const { next } = await invoke(`bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );

      expect(mockVerifyAccessToken).not.toHaveBeenCalled();
    });

    it("should reject when the token is empty after the Bearer prefix", async () => {
      const { next } = await invoke("Bearer ");

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );

      expect(mockVerifyAccessToken).not.toHaveBeenCalled();
    });

    it("should reject when the token contains only whitespace", async () => {
      const { next } = await invoke("Bearer     ");

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );

      expect(mockVerifyAccessToken).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------
  // Access Token Verification
  // -------------------------------------------

  describe("Access token verification", () => {
    it("should verify the extracted access token", async () => {
      await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(mockVerifyAccessToken).toHaveBeenCalledWith(ACCESS_TOKEN);
    });

    it("should trim whitespace around the access token", async () => {
      await invoke(`Bearer   ${ACCESS_TOKEN}   `);

      expect(mockVerifyAccessToken).toHaveBeenCalledWith(ACCESS_TOKEN);
    });

    it("should reject when access token verification fails", async () => {
      mockVerifyAccessToken.mockImplementation(() => {
        throw new Error("Invalid JWT");
      });

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Unauthorized.",
          statusCode: 401,
        }),
      );

      expect(mockVerifyToken).not.toHaveBeenCalled();
      expect(mockGetCacheProfile).not.toHaveBeenCalled();
    });

    it("should not expose the original token verification error", async () => {
      mockVerifyAccessToken.mockImplementation(() => {
        throw new Error("Sensitive JWT verification details");
      });

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      const error = next.mock.calls[0]?.[0];

      expect(error).toBeInstanceOf(Error);

      if (!(error instanceof Error)) {
        throw new Error("Expected an Error instance.");
      }

      expect(error.message).toBe("Unauthorized.");
      expect(error.message).not.toContain("Sensitive JWT verification details");
    });
  });

  // -------------------------------------------
  // Redis Session Verification
  // -------------------------------------------

  describe("Redis session verification", () => {
    it("should verify the access token against the Redis session", async () => {
      await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(mockVerifyToken).toHaveBeenCalledWith(
        PUBLIC_ID,
        SESSION_ID,
        ACCESS_TOKEN,
        "access",
      );
    });

    it("should reject when the Redis session is invalid", async () => {
      mockVerifyToken.mockResolvedValue(false as never);

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );

      expect(mockGetCacheProfile).not.toHaveBeenCalled();
      expect(mockDb.select).not.toHaveBeenCalled();
    });

    it("should forward Redis verification errors", async () => {
      const redisError = new Error("Redis unavailable");

      mockVerifyToken.mockRejectedValue(redisError as never);

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(redisError);
      expect(mockGetCacheProfile).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------
  // Cached Profile
  // -------------------------------------------

  describe("Cached profile", () => {
    it("should authenticate using a valid cached profile", async () => {
      const { req, next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(mockGetCacheProfile).toHaveBeenCalledWith(PUBLIC_ID);

      expect(req.user).toEqual({
        publicId: PUBLIC_ID,
        username: "testuser",
        email: "test@example.com",
        userHandle: "test_handle",
        accountStatus: "active",
        sessionId: SESSION_ID,
        profileUrl: mockProfile.profileUrl,
        avatarUrl: mockProfile.avatarUrl,
        createdAt: mockProfile.createdAt,
      });

      expect(next).toHaveBeenCalledWith();
      expect(mockCacheProfile).not.toHaveBeenCalled();
    });

    it("should use the current database account status instead of cached status", async () => {
      mockGetCacheProfile.mockResolvedValue({
        ...mockProfile,
        accountStatus: "pending_verification",
      } as never);

      configureDatabase([
        {
          accountStatus: "suspended",
        },
      ]);

      const { req } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual(
        expect.objectContaining({
          accountStatus: "suspended",
        }),
      );
    });

    it("should accept a cached profile with a string createdAt value", async () => {
      const date = "2026-12-20T10:00:00.000Z";

      mockGetCacheProfile.mockResolvedValue({
        ...mockProfile,
        createdAt: date,
      } as never);

      const { req } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual(
        expect.objectContaining({
          createdAt: new Date(date),
        }),
      );
    });

    it("should accept null profile and avatar URLs", async () => {
      mockGetCacheProfile.mockResolvedValue({
        ...mockProfile,
        profileUrl: null,
        avatarUrl: null,
      } as never);

      const { req } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual(
        expect.objectContaining({
          profileUrl: null,
          avatarUrl: null,
        }),
      );
    });

    it("should reject when the cached profile belongs to another user and fall back to the database", async () => {
      mockGetCacheProfile.mockResolvedValue({
        ...mockProfile,
        publicId: "another-user",
      } as never);

      configureDatabase([mockDatabaseUser]);

      const { req, next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual({
        ...mockDatabaseUser,
        sessionId: SESSION_ID,
      });

      expect(mockCacheProfile).toHaveBeenCalledWith(PUBLIC_ID, {
        ...mockDatabaseUser,
        sessionId: SESSION_ID,
      });

      expect(next).toHaveBeenCalledWith();
    });

    it("should fall back when the cached profile is null", async () => {
      mockGetCacheProfile.mockResolvedValue(null as never);

      configureDatabase([mockDatabaseUser]);

      const { req } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual({
        ...mockDatabaseUser,
        sessionId: SESSION_ID,
      });

      expect(mockCacheProfile).toHaveBeenCalled();
    });

    it("should fall back when the cached profile is not an object", async () => {
      mockGetCacheProfile.mockResolvedValue("invalid-cache" as never);

      configureDatabase([mockDatabaseUser]);

      const { req } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual({
        ...mockDatabaseUser,
        sessionId: SESSION_ID,
      });

      expect(mockCacheProfile).toHaveBeenCalled();
    });

    it("should fall back when a required cached profile field is missing", async () => {
      const invalidProfile = {
        ...mockProfile,
      } as Record<string, unknown>;

      delete invalidProfile["email"];

      mockGetCacheProfile.mockResolvedValue(invalidProfile as never);

      configureDatabase([mockDatabaseUser]);

      const { req } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual({
        ...mockDatabaseUser,
        sessionId: SESSION_ID,
      });

      expect(mockCacheProfile).toHaveBeenCalled();
    });

    it("should fall back when the cached createdAt value is invalid", async () => {
      mockGetCacheProfile.mockResolvedValue({
        ...mockProfile,
        createdAt: "not-a-valid-date",
      } as never);

      configureDatabase([mockDatabaseUser]);

      const { req } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual({
        ...mockDatabaseUser,
        sessionId: SESSION_ID,
      });

      expect(mockCacheProfile).toHaveBeenCalled();
    });

    it("should reject when the user no longer exists in the database", async () => {
      configureDatabase([]);

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Unauthorized.",
          statusCode: 401,
        }),
      );

      expect(mockCacheProfile).not.toHaveBeenCalled();
    });

    it("should reject when the cached profile database lookup fails", async () => {
      const dbError = new Error("Database unavailable");

      mockLimit.mockRejectedValue(dbError as never);

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(dbError);
    });
  });

  // -------------------------------------------
  // Database Fallback
  // -------------------------------------------

  describe("Database fallback", () => {
    beforeEach(() => {
      mockGetCacheProfile.mockResolvedValue(null as never);
    });

    it("should retrieve the user from the database on a cache miss", async () => {
      configureDatabase([mockDatabaseUser]);

      await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(mockDb.select).toHaveBeenCalled();
      expect(mockFrom).toHaveBeenCalledWith(mockUsersTable);
      expect(mockWhere).toHaveBeenCalled();
      expect(mockLimit).toHaveBeenCalledWith(1);
    });

    it("should cache the retrieved user profile", async () => {
      configureDatabase([mockDatabaseUser]);

      await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(mockCacheProfile).toHaveBeenCalledWith(PUBLIC_ID, {
        ...mockDatabaseUser,
        sessionId: SESSION_ID,
      });
    });

    it("should attach the database user and session ID to the request", async () => {
      configureDatabase([mockDatabaseUser]);

      const { req, next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(req.user).toEqual({
        ...mockDatabaseUser,
        sessionId: SESSION_ID,
      });

      expect(next).toHaveBeenCalledWith();
    });

    it("should reject when the database user does not exist", async () => {
      configureDatabase([]);

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Unauthorized.",
          statusCode: 401,
        }),
      );

      expect(mockCacheProfile).not.toHaveBeenCalled();
    });

    it("should forward database errors", async () => {
      const dbError = new Error("Database query failed");

      mockLimit.mockRejectedValue(dbError as never);

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(dbError);
    });

    it("should forward profile cache errors", async () => {
      configureDatabase([mockDatabaseUser]);

      const cacheError = new Error("Cache write failed");

      mockCacheProfile.mockRejectedValue(cacheError as never);

      const { next } = await invoke(`Bearer ${ACCESS_TOKEN}`);

      expect(next).toHaveBeenCalledWith(cacheError);
    });
  });
});

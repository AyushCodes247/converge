import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import crypto from "node:crypto";

// ---------------------------------------------
// Redis Mock
// ---------------------------------------------

const mockRedis = {
  eval: jest.fn(),
  get: jest.fn(),
  smembers: jest.fn(),
  pipeline: jest.fn(),
  srem: jest.fn(),
};

jest.unstable_mockModule("@configs/redis.config.js", () => ({
  default: mockRedis,
}));

const {
  storeSessionTokens,
  verifyToken,
  rotateTokens,
  deleteSession,
  getUserSessions,
  deleteAllSessions,
} = await import("../../services/users/session-cache.service.js");

type TokenType = "access" | "refresh";

// ---------------------------------------------
// Test Configuration
// ---------------------------------------------

const PUBLIC_ID = "550e8400-e29b-41d4-a716-446655440000";

const SESSION_ID = "6ba7b810-9dad-41d1-80b4-00c04fd430c8";

const ACCESS_TOKEN = "valid-access-token";
const REFRESH_TOKEN = "valid-refresh-token";

const NEW_ACCESS_TOKEN = "new-access-token";
const NEW_REFRESH_TOKEN = "new-refresh-token";

const hashToken = (token: string): string =>
  crypto.createHash("sha256").update(token).digest("hex");

const getSessionKey = (
  publicId: string,
  sessionId: string,
  type: TokenType,
): string => `session:{${publicId}}:${sessionId}:${type}`;

const getUserSessionsKey = (publicId: string): string =>
  `user:{${publicId}}:sessions`;

// ---------------------------------------------
// Session Creation
// ---------------------------------------------

describe("Session Cache Service - storeSessionTokens()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should store access and refresh token hashes successfully", async () => {
    mockRedis.eval.mockResolvedValue(1 as never);

    const result = await storeSessionTokens(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      REFRESH_TOKEN,
    );

    expect(result).toBe(true);

    expect(mockRedis.eval).toHaveBeenCalledTimes(1);

    expect(mockRedis.eval).toHaveBeenCalledWith(
      expect.any(String),
      3,
      getSessionKey(PUBLIC_ID, SESSION_ID, "access"),
      getSessionKey(PUBLIC_ID, SESSION_ID, "refresh"),
      getUserSessionsKey(PUBLIC_ID),
      hashToken(ACCESS_TOKEN),
      hashToken(REFRESH_TOKEN),
      20 * 60,
      7 * 24 * 60 * 60,
      SESSION_ID,
    );
  });

  it("should return false when Redis does not report successful storage", async () => {
    mockRedis.eval.mockResolvedValue(0 as never);

    const result = await storeSessionTokens(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      REFRESH_TOKEN,
    );

    expect(result).toBe(false);
  });

  it("should return false when Redis returns an unexpected numeric result", async () => {
    mockRedis.eval.mockResolvedValue(2 as never);

    const result = await storeSessionTokens(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      REFRESH_TOKEN,
    );

    expect(result).toBe(false);
  });

  it("should propagate Redis errors", async () => {
    mockRedis.eval.mockRejectedValue(new Error("Redis unavailable") as never);

    await expect(
      storeSessionTokens(PUBLIC_ID, SESSION_ID, ACCESS_TOKEN, REFRESH_TOKEN),
    ).rejects.toThrow("Redis unavailable");
  });

  it("should never pass raw tokens to Redis", async () => {
    mockRedis.eval.mockResolvedValue(1 as never);

    await storeSessionTokens(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      REFRESH_TOKEN,
    );

    const args = mockRedis.eval.mock.calls[0];

    expect(args).toBeDefined();
    expect(args).not.toContain(ACCESS_TOKEN);
    expect(args).not.toContain(REFRESH_TOKEN);

    expect(args).toContain(hashToken(ACCESS_TOKEN));
    expect(args).toContain(hashToken(REFRESH_TOKEN));
  });
});

// ---------------------------------------------
// Token Verification
// ---------------------------------------------

describe("Session Cache Service - verifyToken()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should verify a valid access token", async () => {
    mockRedis.get.mockResolvedValue(hashToken(ACCESS_TOKEN) as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      "access",
    );

    expect(result).toBe(true);

    expect(mockRedis.get).toHaveBeenCalledWith(
      getSessionKey(PUBLIC_ID, SESSION_ID, "access"),
    );
  });

  it("should verify a valid refresh token", async () => {
    mockRedis.get.mockResolvedValue(hashToken(REFRESH_TOKEN) as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      REFRESH_TOKEN,
      "refresh",
    );

    expect(result).toBe(true);

    expect(mockRedis.get).toHaveBeenCalledWith(
      getSessionKey(PUBLIC_ID, SESSION_ID, "refresh"),
    );
  });

  it("should reject an incorrect token", async () => {
    mockRedis.get.mockResolvedValue(hashToken(ACCESS_TOKEN) as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      "incorrect-token",
      "access",
    );

    expect(result).toBe(false);
  });

  it("should reject a missing stored token", async () => {
    mockRedis.get.mockResolvedValue(null as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      "access",
    );

    expect(result).toBe(false);
  });

  it("should reject an empty stored hash", async () => {
    mockRedis.get.mockResolvedValue("" as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      "access",
    );

    expect(result).toBe(false);
  });

  it("should reject a malformed stored hash", async () => {
    mockRedis.get.mockResolvedValue("invalid-hash" as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      "access",
    );

    expect(result).toBe(false);
  });

  it("should reject a stored hash containing non-hexadecimal characters", async () => {
    mockRedis.get.mockResolvedValue("z".repeat(64) as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      "access",
    );

    expect(result).toBe(false);
  });

  it("should reject a stored hash with an incorrect length", async () => {
    mockRedis.get.mockResolvedValue("a".repeat(63) as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      "access",
    );

    expect(result).toBe(false);
  });

  it("should reject a token when the stored hash belongs to another token", async () => {
    mockRedis.get.mockResolvedValue(hashToken(REFRESH_TOKEN) as never);

    const result = await verifyToken(
      PUBLIC_ID,
      SESSION_ID,
      ACCESS_TOKEN,
      "access",
    );

    expect(result).toBe(false);
  });

  it("should propagate Redis errors", async () => {
    mockRedis.get.mockRejectedValue(new Error("Redis unavailable") as never);

    await expect(
      verifyToken(PUBLIC_ID, SESSION_ID, ACCESS_TOKEN, "access"),
    ).rejects.toThrow("Redis unavailable");
  });
});

// ---------------------------------------------
// Refresh Token Rotation
// ---------------------------------------------

describe("Session Cache Service - rotateTokens()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should rotate tokens successfully", async () => {
    mockRedis.eval.mockResolvedValue(1 as never);

    const result = await rotateTokens(
      PUBLIC_ID,
      SESSION_ID,
      REFRESH_TOKEN,
      NEW_REFRESH_TOKEN,
      NEW_ACCESS_TOKEN,
    );

    expect(result).toBe("rotated");

    expect(mockRedis.eval).toHaveBeenCalledTimes(1);

    expect(mockRedis.eval).toHaveBeenCalledWith(
      expect.any(String),
      3,
      getSessionKey(PUBLIC_ID, SESSION_ID, "refresh"),
      getSessionKey(PUBLIC_ID, SESSION_ID, "access"),
      getUserSessionsKey(PUBLIC_ID),
      hashToken(REFRESH_TOKEN),
      hashToken(NEW_REFRESH_TOKEN),
      hashToken(NEW_ACCESS_TOKEN),
      7 * 24 * 60 * 60,
      20 * 60,
      SESSION_ID,
    );
  });

  it("should return missing when the old refresh token does not exist", async () => {
    mockRedis.eval.mockResolvedValue(0 as never);

    const result = await rotateTokens(
      PUBLIC_ID,
      SESSION_ID,
      REFRESH_TOKEN,
      NEW_REFRESH_TOKEN,
      NEW_ACCESS_TOKEN,
    );

    expect(result).toBe("missing");
  });

  it("should return mismatch when the old refresh token hash does not match", async () => {
    mockRedis.eval.mockResolvedValue(-1 as never);

    const result = await rotateTokens(
      PUBLIC_ID,
      SESSION_ID,
      REFRESH_TOKEN,
      NEW_REFRESH_TOKEN,
      NEW_ACCESS_TOKEN,
    );

    expect(result).toBe("mismatch");
  });

  it("should throw when Redis returns an unexpected result", async () => {
    mockRedis.eval.mockResolvedValue(99 as never);

    await expect(
      rotateTokens(
        PUBLIC_ID,
        SESSION_ID,
        REFRESH_TOKEN,
        NEW_REFRESH_TOKEN,
        NEW_ACCESS_TOKEN,
      ),
    ).rejects.toThrow("Unexpected token rotation result.");
  });

  it("should propagate Redis errors", async () => {
    mockRedis.eval.mockRejectedValue(new Error("Redis unavailable") as never);

    await expect(
      rotateTokens(
        PUBLIC_ID,
        SESSION_ID,
        REFRESH_TOKEN,
        NEW_REFRESH_TOKEN,
        NEW_ACCESS_TOKEN,
      ),
    ).rejects.toThrow("Redis unavailable");
  });

  it("should never pass raw tokens to Redis during rotation", async () => {
    mockRedis.eval.mockResolvedValue(1 as never);

    await rotateTokens(
      PUBLIC_ID,
      SESSION_ID,
      REFRESH_TOKEN,
      NEW_REFRESH_TOKEN,
      NEW_ACCESS_TOKEN,
    );

    const args = mockRedis.eval.mock.calls[0];

    expect(args).toBeDefined();
    expect(args).not.toContain(REFRESH_TOKEN);
    expect(args).not.toContain(NEW_REFRESH_TOKEN);
    expect(args).not.toContain(NEW_ACCESS_TOKEN);

    expect(args).toContain(hashToken(REFRESH_TOKEN));
    expect(args).toContain(hashToken(NEW_REFRESH_TOKEN));
    expect(args).toContain(hashToken(NEW_ACCESS_TOKEN));
  });
});

// ---------------------------------------------
// Individual Session Revocation
// ---------------------------------------------

describe("Session Cache Service - deleteSession()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should successfully delete an existing session", async () => {
    mockRedis.eval.mockResolvedValue(1 as never);

    const result = await deleteSession(PUBLIC_ID, SESSION_ID);

    expect(result).toBe(true);

    expect(mockRedis.eval).toHaveBeenCalledWith(
      expect.any(String),
      3,
      getSessionKey(PUBLIC_ID, SESSION_ID, "access"),
      getSessionKey(PUBLIC_ID, SESSION_ID, "refresh"),
      getUserSessionsKey(PUBLIC_ID),
      SESSION_ID,
    );
  });

  it("should return false when the session does not exist", async () => {
    mockRedis.eval.mockResolvedValue(0 as never);

    const result = await deleteSession(PUBLIC_ID, SESSION_ID);

    expect(result).toBe(false);
  });

  it("should propagate Redis errors", async () => {
    mockRedis.eval.mockRejectedValue(new Error("Redis unavailable") as never);

    await expect(deleteSession(PUBLIC_ID, SESSION_ID)).rejects.toThrow(
      "Redis unavailable",
    );
  });
});

// ---------------------------------------------
// User Session Lookup
// ---------------------------------------------

describe("Session Cache Service - getUserSessions()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should return an empty array when the user has no sessions", async () => {
    mockRedis.smembers.mockResolvedValue([] as never);

    const result = await getUserSessions(PUBLIC_ID);

    expect(result).toEqual([]);

    expect(mockRedis.pipeline).not.toHaveBeenCalled();
  });

  it("should return active sessions", async () => {
    const sessionIds = [SESSION_ID, "6ba7b811-9dad-41d1-80b4-00c04fd430c8"];

    const mockPipeline = {
      exists: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        [null, 1],
        [null, 1],
      ] as never),
    };

    mockRedis.smembers.mockResolvedValue(sessionIds as never);
    mockRedis.pipeline.mockReturnValue(mockPipeline as never);

    const result = await getUserSessions(PUBLIC_ID);

    expect(result).toEqual(sessionIds);

    expect(mockPipeline.exists).toHaveBeenCalledTimes(2);

    expect(mockPipeline.exists).toHaveBeenNthCalledWith(
      1,
      getSessionKey(PUBLIC_ID, sessionIds[0]!, "refresh"),
    );

    expect(mockPipeline.exists).toHaveBeenNthCalledWith(
      2,
      getSessionKey(PUBLIC_ID, sessionIds[1]!, "refresh"),
    );
  });

  it("should remove expired sessions from the index", async () => {
    const activeSession = SESSION_ID;
    const expiredSession = "6ba7b811-9dad-41d1-80b4-00c04fd430c8";

    const mockPipeline = {
      exists: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        [null, 1],
        [null, 0],
      ] as never),
    };

    mockRedis.smembers.mockResolvedValue([
      activeSession,
      expiredSession,
    ] as never);

    mockRedis.pipeline.mockReturnValue(mockPipeline as never);
    mockRedis.srem.mockResolvedValue(1 as never);

    const result = await getUserSessions(PUBLIC_ID);

    expect(result).toEqual([activeSession]);

    expect(mockRedis.srem).toHaveBeenCalledWith(
      getUserSessionsKey(PUBLIC_ID),
      expiredSession,
    );
  });

  it("should return an empty array when every session has expired", async () => {
    const sessionIds = [SESSION_ID, "6ba7b811-9dad-41d1-80b4-00c04fd430c8"];

    const mockPipeline = {
      exists: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        [null, 0],
        [null, 0],
      ] as never),
    };

    mockRedis.smembers.mockResolvedValue(sessionIds as never);
    mockRedis.pipeline.mockReturnValue(mockPipeline as never);
    mockRedis.srem.mockResolvedValue(2 as never);

    const result = await getUserSessions(PUBLIC_ID);

    expect(result).toEqual([]);

    expect(mockRedis.srem).toHaveBeenCalledWith(
      getUserSessionsKey(PUBLIC_ID),
      ...sessionIds,
    );
  });

  it("should throw when the Redis pipeline fails to execute", async () => {
    const mockPipeline = {
      exists: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null as never),
    };

    mockRedis.smembers.mockResolvedValue([SESSION_ID] as never);
    mockRedis.pipeline.mockReturnValue(mockPipeline as never);

    await expect(getUserSessions(PUBLIC_ID)).rejects.toThrow(
      "Failed to retrieve user sessions.",
    );
  });

  it("should propagate individual pipeline command errors", async () => {
    const pipelineError = new Error("Pipeline command failed");

    const mockPipeline = {
      exists: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([[pipelineError, null]] as never),
    };

    mockRedis.smembers.mockResolvedValue([SESSION_ID] as never);
    mockRedis.pipeline.mockReturnValue(mockPipeline as never);

    await expect(getUserSessions(PUBLIC_ID)).rejects.toThrow(
      "Pipeline command failed",
    );
  });

  it("should propagate Redis errors from session lookup", async () => {
    mockRedis.smembers.mockRejectedValue(
      new Error("Redis unavailable") as never,
    );

    await expect(getUserSessions(PUBLIC_ID)).rejects.toThrow(
      "Redis unavailable",
    );
  });

  it("should propagate errors while removing expired session indexes", async () => {
    const mockPipeline = {
      exists: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([[null, 0]] as never),
    };

    mockRedis.smembers.mockResolvedValue([SESSION_ID] as never);
    mockRedis.pipeline.mockReturnValue(mockPipeline as never);

    mockRedis.srem.mockRejectedValue(
      new Error("Failed to remove expired session") as never,
    );

    await expect(getUserSessions(PUBLIC_ID)).rejects.toThrow(
      "Failed to remove expired session",
    );
  });
});

// ---------------------------------------------
// Revoke All User Sessions
// ---------------------------------------------

describe("Session Cache Service - deleteAllSessions()", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should delete all user sessions and return the number removed", async () => {
    mockRedis.eval.mockResolvedValue(3 as never);

    const result = await deleteAllSessions(PUBLIC_ID);

    expect(result).toBe(3);

    expect(mockRedis.eval).toHaveBeenCalledWith(
      expect.any(String),
      1,
      getUserSessionsKey(PUBLIC_ID),
      `session:{${PUBLIC_ID}}:`,
    );
  });

  it("should return zero when the user has no sessions", async () => {
    mockRedis.eval.mockResolvedValue(0 as never);

    const result = await deleteAllSessions(PUBLIC_ID);

    expect(result).toBe(0);
  });

  it("should propagate Redis errors", async () => {
    mockRedis.eval.mockRejectedValue(new Error("Redis unavailable") as never);

    await expect(deleteAllSessions(PUBLIC_ID)).rejects.toThrow(
      "Redis unavailable",
    );
  });

  it("should use the correct user-specific session key prefix", async () => {
    mockRedis.eval.mockResolvedValue(2 as never);

    await deleteAllSessions(PUBLIC_ID);

    const args = mockRedis.eval.mock.calls[0];

    expect(args).toBeDefined();
    expect(args).toContain(`session:{${PUBLIC_ID}}:`);
    expect(args).toContain(getUserSessionsKey(PUBLIC_ID));
  });
});

import crypto from "node:crypto";

import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const mockRedis = {
  set: jest.fn(),
  eval: jest.fn(),
};

jest.unstable_mockModule("@configs/redis.config.js", () => ({
  default: mockRedis,
}));

const { default: oauthCodeService } =
  await import("../../services/users/oauth-code.service.js");

const PUBLIC_ID = "550e8400-e29b-41d4-a716-446655440000";
const ACCESS_TOKEN = "mock-access-token";

const mockPayload = {
  user: {
    publicId: PUBLIC_ID,
    username: "testuser",
    email: "test@example.com",
    userHandle: "testuser",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    accountStatus: "active",
    profileUrl: null,
    avatarUrl: null,
  },
  accessToken: ACCESS_TOKEN,
};

const hashCode = (code: string): string =>
  crypto.createHash("sha256").update(code).digest("hex");

beforeEach(() => {
  jest.clearAllMocks();

  mockRedis.set.mockResolvedValue("OK" as never);
  mockRedis.eval.mockResolvedValue(JSON.stringify(mockPayload) as never);
});

// ---------------------------------------------
// Create Authorization Code Tests
// ---------------------------------------------

describe("createAuthorizationCode", () => {
  it("should successfully create an authorization code", async () => {
    const code = await oauthCodeService.createAuthorizationCode(mockPayload);

    expect(code).toEqual(expect.any(String));
    expect(code).toHaveLength(43);
  });

  it("should generate a cryptographically secure authorization code", async () => {
    const code = await oauthCodeService.createAuthorizationCode(mockPayload);

    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("should generate a different authorization code for each request", async () => {
    const firstCode =
      await oauthCodeService.createAuthorizationCode(mockPayload);

    const secondCode =
      await oauthCodeService.createAuthorizationCode(mockPayload);

    expect(firstCode).not.toBe(secondCode);
  });

  it("should store only the SHA-256 hash of the authorization code", async () => {
    const code = await oauthCodeService.createAuthorizationCode(mockPayload);

    const expectedKey = `oauth:authorization-code:${hashCode(code)}`;

    expect(mockRedis.set).toHaveBeenCalledWith(
      expectedKey,
      JSON.stringify(mockPayload),
      "EX",
      300,
      "NX",
    );

    expect(mockRedis.set.mock.calls[0]?.[0]).not.toContain(code);
  });

  it("should reject when the access token is missing", async () => {
    await expect(
      oauthCodeService.createAuthorizationCode({
        ...mockPayload,
        accessToken: "",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(mockRedis.set).not.toHaveBeenCalled();
  });

  it("should reject when the user's public ID is missing", async () => {
    await expect(
      oauthCodeService.createAuthorizationCode({
        ...mockPayload,
        user: {
          ...mockPayload.user,
          publicId: "",
        },
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(mockRedis.set).not.toHaveBeenCalled();
  });

  it("should reject when Redis does not confirm code creation", async () => {
    mockRedis.set.mockResolvedValue(null as never);

    await expect(
      oauthCodeService.createAuthorizationCode(mockPayload),
    ).rejects.toMatchObject({
      statusCode: 500,
    });
  });

  it("should propagate Redis errors during code creation", async () => {
    mockRedis.set.mockRejectedValue(
      new Error("Redis connection failed") as never,
    );

    await expect(
      oauthCodeService.createAuthorizationCode(mockPayload),
    ).rejects.toThrow("Redis connection failed");
  });
});

// ---------------------------------------------
// Consume Authorization Code Tests
// ---------------------------------------------

describe("consumeAuthorizationCode", () => {
  it("should successfully consume an authorization code", async () => {
    const code = "mock-authorization-code";

    mockRedis.eval.mockResolvedValue(JSON.stringify(mockPayload) as never);

    const result = await oauthCodeService.consumeAuthorizationCode(code);

    expect(result).toEqual({
      ...mockPayload,
      user: {
        ...mockPayload.user,
        createdAt: mockPayload.user.createdAt.toISOString(),
      },
    });

    expect(mockRedis.eval).toHaveBeenCalledWith(
      expect.any(String),
      1,
      `oauth:authorization-code:${hashCode(code)}`,
    );
  });

  it("should reject when the authorization code is missing", async () => {
    await expect(
      oauthCodeService.consumeAuthorizationCode(""),
    ).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(mockRedis.eval).not.toHaveBeenCalled();
  });

  it("should reject when the authorization code is not a string", async () => {
    await expect(
      oauthCodeService.consumeAuthorizationCode(null as unknown as string),
    ).rejects.toMatchObject({
      statusCode: 400,
    });

    expect(mockRedis.eval).not.toHaveBeenCalled();
  });

  it("should reject when the authorization code does not exist or has expired", async () => {
    mockRedis.eval.mockResolvedValue(null as never);

    await expect(
      oauthCodeService.consumeAuthorizationCode("expired-authorization-code"),
    ).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("should reject malformed JSON stored in Redis", async () => {
    mockRedis.eval.mockResolvedValue("{invalid-json" as never);

    await expect(
      oauthCodeService.consumeAuthorizationCode("malformed-authorization-code"),
    ).rejects.toMatchObject({
      statusCode: 500,
    });
  });

  it("should reject an authorization payload without an access token", async () => {
    mockRedis.eval.mockResolvedValue(
      JSON.stringify({
        user: mockPayload.user,
        accessToken: "",
      }) as never,
    );

    await expect(
      oauthCodeService.consumeAuthorizationCode("invalid-payload"),
    ).rejects.toMatchObject({
      statusCode: 500,
    });
  });

  it("should reject an authorization payload without a user public ID", async () => {
    mockRedis.eval.mockResolvedValue(
      JSON.stringify({
        accessToken: ACCESS_TOKEN,
        user: {
          ...mockPayload.user,
          publicId: "",
        },
      }) as never,
    );

    await expect(
      oauthCodeService.consumeAuthorizationCode("invalid-payload"),
    ).rejects.toMatchObject({
      statusCode: 500,
    });
  });

  it("should propagate Redis errors during code consumption", async () => {
    mockRedis.eval.mockRejectedValue(
      new Error("Redis connection failed") as never,
    );

    await expect(
      oauthCodeService.consumeAuthorizationCode("authorization-code"),
    ).rejects.toThrow("Redis connection failed");
  });
});

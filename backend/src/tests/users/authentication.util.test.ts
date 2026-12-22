import { beforeAll, describe, expect, it } from "@jest/globals";

import jwt from "jsonwebtoken";
import argon2 from "argon2";

import env from "../../configs/env.config.js";

import {
  generateAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashPassword,
  verifyPassword,
  type TokenPayload,
} from "../../utils/authentication.util.js";

// ---------------------------------------------
// Test Configuration
// ---------------------------------------------

const VALID_PAYLOAD: TokenPayload = {
  publicId: "550e8400-e29b-41d4-a716-446655440000",
  username: "converge_user",
  sessionId: "6ba7b810-9dad-41d1-80b4-00c04fd430c8",
};

const JWT_ISSUER = "converge";
const JWT_AUDIENCE = "converge_api";

const JWT_OPTIONS: jwt.SignOptions = {
  algorithm: "HS256",
  issuer: JWT_ISSUER,
  audience: JWT_AUDIENCE,
  expiresIn: "20m",
};

const createAccessToken = (
  payload: object,
  secret: string = env.JWT_ACCESS,
  options: jwt.SignOptions = JWT_OPTIONS,
): string => {
  return jwt.sign({ ...payload }, secret, options);
};

// ---------------------------------------------
// Password Hashing and Verification
// ---------------------------------------------

describe("Authentication Utility - Password Operations", () => {
  let hashedPassword: string;

  beforeAll(async () => {
    hashedPassword = await hashPassword("Converge@Secure123");
  });

  describe("hashPassword()", () => {
    it("should generate a valid Argon2id password hash", () => {
      expect(typeof hashedPassword).toBe("string");
      expect(hashedPassword).toMatch(/^\$argon2id\$/);
    });

    it("should use the configured Argon2id parameters", () => {
      expect(hashedPassword).toContain("$argon2id$v=19$m=19456,t=2,p=1$");
    });

    it("should generate different hashes for the same password because of unique salts", async () => {
      const anotherHash = await hashPassword("Converge@Secure123");

      expect(anotherHash).not.toBe(hashedPassword);
    });

    it("should generate different hashes for different passwords", async () => {
      const anotherHash = await hashPassword("DifferentPassword@123");

      expect(anotherHash).not.toBe(hashedPassword);
    });

    it("should support an empty password at the utility level", async () => {
      const emptyPasswordHash = await hashPassword("");

      expect(emptyPasswordHash).toMatch(/^\$argon2id\$/);
      await expect(verifyPassword(emptyPasswordHash, "")).resolves.toBe(true);
    });

    it("should correctly hash passwords containing Unicode characters", async () => {
      const password = "Converge@安全🔐123";
      const hash = await hashPassword(password);

      await expect(verifyPassword(hash, password)).resolves.toBe(true);
    });
  });

  describe("verifyPassword()", () => {
    it("should verify the correct password", async () => {
      await expect(
        verifyPassword(hashedPassword, "Converge@Secure123"),
      ).resolves.toBe(true);
    });

    it("should reject an incorrect password", async () => {
      await expect(
        verifyPassword(hashedPassword, "WrongPassword@123"),
      ).resolves.toBe(false);
    });

    it("should reject an empty password against a non-empty password hash", async () => {
      await expect(verifyPassword(hashedPassword, "")).resolves.toBe(false);
    });

    it("should reject a malformed password hash", async () => {
      await expect(
        verifyPassword("invalid-argon2-hash", "Converge@Secure123"),
      ).rejects.toThrow();
    });

    it("should reject a corrupted Argon2 hash", async () => {
      const corruptedHash = `${hashedPassword.slice(0, -5)}XXXXX`;

      await expect(
        verifyPassword(corruptedHash, "Converge@Secure123"),
      ).resolves.toBe(false);
    });
  });
});

// ---------------------------------------------
// Access Token Generation and Verification
// ---------------------------------------------

describe("Authentication Utility - Access Tokens", () => {
  it("should generate a valid access token", () => {
    const token = generateAccessToken(VALID_PAYLOAD);

    expect(typeof token).toBe("string");
    expect(token.split(".")).toHaveLength(3);
  });

  it("should verify a valid access token", () => {
    const token = generateAccessToken(VALID_PAYLOAD);

    expect(verifyAccessToken(token)).toEqual(VALID_PAYLOAD);
  });

  it("should include the expected JWT claims", () => {
    const token = generateAccessToken(VALID_PAYLOAD);
    const decoded = jwt.decode(token) as jwt.JwtPayload;

    expect(decoded.iss).toBe(JWT_ISSUER);
    expect(decoded.aud).toBe(JWT_AUDIENCE);
    expect(decoded.jti).toEqual(expect.any(String));
    expect(decoded.exp).toEqual(expect.any(Number));
    expect(decoded.iat).toEqual(expect.any(Number));
  });

  it("should use HS256 as the signing algorithm", () => {
    const token = generateAccessToken(VALID_PAYLOAD);
    const decoded = jwt.decode(token, { complete: true });

    expect(decoded).not.toBeNull();

    if (decoded && typeof decoded !== "string") {
      expect(decoded.header.alg).toBe("HS256");
    }
  });

  it("should use a 20-minute expiration for access tokens", () => {
    const token = generateAccessToken(VALID_PAYLOAD);
    const decoded = jwt.decode(token) as jwt.JwtPayload;

    expect(decoded.exp! - decoded.iat!).toBe(20 * 60);
  });

  it("should generate a unique JWT ID for each access token", () => {
    const firstToken = generateAccessToken(VALID_PAYLOAD);
    const secondToken = generateAccessToken(VALID_PAYLOAD);

    const firstDecoded = jwt.decode(firstToken) as jwt.JwtPayload;
    const secondDecoded = jwt.decode(secondToken) as jwt.JwtPayload;

    expect(typeof firstDecoded.jti).toBe("string");
    expect(typeof secondDecoded.jti).toBe("string");
    expect(firstDecoded.jti).not.toBe(secondDecoded.jti);
  });

  it("should reject an access token signed with an incorrect secret", () => {
    const token = createAccessToken(VALID_PAYLOAD, "incorrect-access-secret");

    expect(() => verifyAccessToken(token)).toThrow(jwt.JsonWebTokenError);
  });

  it("should reject an expired access token", () => {
    const token = createAccessToken(VALID_PAYLOAD, env.JWT_ACCESS, {
      ...JWT_OPTIONS,
      expiresIn: "-1s",
    });

    expect(() => verifyAccessToken(token)).toThrow(jwt.TokenExpiredError);
  });

  it("should reject a token with an incorrect issuer", () => {
    const token = createAccessToken(VALID_PAYLOAD, env.JWT_ACCESS, {
      ...JWT_OPTIONS,
      issuer: "incorrect-issuer",
    });

    expect(() => verifyAccessToken(token)).toThrow(jwt.JsonWebTokenError);
  });

  it("should reject a token with an incorrect audience", () => {
    const token = createAccessToken(VALID_PAYLOAD, env.JWT_ACCESS, {
      ...JWT_OPTIONS,
      audience: "incorrect-audience",
    });

    expect(() => verifyAccessToken(token)).toThrow(jwt.JsonWebTokenError);
  });

  it("should reject tokens signed using an unsupported algorithm", () => {
    const token = createAccessToken(VALID_PAYLOAD, env.JWT_ACCESS, {
      ...JWT_OPTIONS,
      algorithm: "HS384",
    });

    expect(() => verifyAccessToken(token)).toThrow(jwt.JsonWebTokenError);
  });

  it("should reject a tampered access token", () => {
    const token = generateAccessToken(VALID_PAYLOAD);
    const tamperedToken = `${token.slice(0, -1)}x`;

    expect(() => verifyAccessToken(tamperedToken)).toThrow();
  });

  it("should reject a malformed JWT", () => {
    expect(() => verifyAccessToken("not-a-valid-jwt")).toThrow();
  });

  it("should reject an empty token", () => {
    expect(() => verifyAccessToken("")).toThrow();
  });
});

// ---------------------------------------------
// Refresh Token Generation and Verification
// ---------------------------------------------

describe("Authentication Utility - Refresh Tokens", () => {
  it("should generate a valid refresh token", () => {
    const token = generateRefreshToken(VALID_PAYLOAD);

    expect(typeof token).toBe("string");
    expect(token.split(".")).toHaveLength(3);
  });

  it("should verify a valid refresh token", () => {
    const token = generateRefreshToken(VALID_PAYLOAD);

    expect(verifyRefreshToken(token)).toEqual(VALID_PAYLOAD);
  });

  it("should use a 7-day expiration for refresh tokens", () => {
    const token = generateRefreshToken(VALID_PAYLOAD);
    const decoded = jwt.decode(token) as jwt.JwtPayload;

    expect(decoded.exp! - decoded.iat!).toBe(7 * 24 * 60 * 60);
  });

  it("should generate unique JWT IDs for refresh tokens", () => {
    const firstToken = generateRefreshToken(VALID_PAYLOAD);
    const secondToken = generateRefreshToken(VALID_PAYLOAD);

    const firstDecoded = jwt.decode(firstToken) as jwt.JwtPayload;
    const secondDecoded = jwt.decode(secondToken) as jwt.JwtPayload;

    expect(firstDecoded.jti).not.toBe(secondDecoded.jti);
  });

  it("should reject a refresh token signed with an incorrect secret", () => {
    const token = jwt.sign({ ...VALID_PAYLOAD }, "incorrect-refresh-secret", {
      ...JWT_OPTIONS,
      expiresIn: "7d",
    });

    expect(() => verifyRefreshToken(token)).toThrow(jwt.JsonWebTokenError);
  });

  it("should reject an expired refresh token", () => {
    const token = jwt.sign({ ...VALID_PAYLOAD }, env.JWT_REFRESH, {
      ...JWT_OPTIONS,
      expiresIn: "-1s",
    });

    expect(() => verifyRefreshToken(token)).toThrow(jwt.TokenExpiredError);
  });

  it("should reject a tampered refresh token", () => {
    const token = generateRefreshToken(VALID_PAYLOAD);
    const tamperedToken = `${token.slice(0, -1)}x`;

    expect(() => verifyRefreshToken(tamperedToken)).toThrow();
  });

  it("should reject an empty refresh token", () => {
    expect(() => verifyRefreshToken("")).toThrow();
  });
});

// ---------------------------------------------
// Access and Refresh Token Isolation
// ---------------------------------------------

describe("Authentication Utility - Token Type Isolation", () => {
  it("should reject an access token when verified as a refresh token", () => {
    const accessToken = generateAccessToken(VALID_PAYLOAD);

    expect(() => verifyRefreshToken(accessToken)).toThrow();
  });

  it("should reject a refresh token when verified as an access token", () => {
    const refreshToken = generateRefreshToken(VALID_PAYLOAD);

    expect(() => verifyAccessToken(refreshToken)).toThrow();
  });

  it("should use different secrets for access and refresh tokens", () => {
    const accessToken = generateAccessToken(VALID_PAYLOAD);
    const refreshToken = generateRefreshToken(VALID_PAYLOAD);

    expect(() => {
      jwt.verify(accessToken, env.JWT_REFRESH, {
        algorithms: ["HS256"],
      });
    }).toThrow();

    expect(() => {
      jwt.verify(refreshToken, env.JWT_ACCESS, {
        algorithms: ["HS256"],
      });
    }).toThrow();
  });
});

// ---------------------------------------------
// JWT Payload Validation
// ---------------------------------------------

describe("Authentication Utility - JWT Payload Validation", () => {
  it("should reject a token with a missing publicId", () => {
    const token = createAccessToken({
      username: VALID_PAYLOAD.username,
      sessionId: VALID_PAYLOAD.sessionId,
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject an empty publicId", () => {
    const token = createAccessToken({
      ...VALID_PAYLOAD,
      publicId: "",
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject a non-string publicId", () => {
    const token = createAccessToken({
      ...VALID_PAYLOAD,
      publicId: 123,
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject a missing username", () => {
    const token = createAccessToken({
      publicId: VALID_PAYLOAD.publicId,
      sessionId: VALID_PAYLOAD.sessionId,
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject an empty username", () => {
    const token = createAccessToken({
      ...VALID_PAYLOAD,
      username: "",
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject a non-string username", () => {
    const token = createAccessToken({
      ...VALID_PAYLOAD,
      username: 123,
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject a missing sessionId", () => {
    const token = createAccessToken({
      publicId: VALID_PAYLOAD.publicId,
      username: VALID_PAYLOAD.username,
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject an invalid sessionId", () => {
    const token = createAccessToken({
      ...VALID_PAYLOAD,
      sessionId: "invalid-session-id",
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject an empty sessionId", () => {
    const token = createAccessToken({
      ...VALID_PAYLOAD,
      sessionId: "",
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject a non-string sessionId", () => {
    const token = createAccessToken({
      ...VALID_PAYLOAD,
      sessionId: 123,
    });

    expect(() => verifyAccessToken(token)).toThrow("Invalid token payload");
  });

  it("should reject a token with a string payload instead of an object", () => {
    const token = jwt.sign("invalid-payload", env.JWT_ACCESS, {
      algorithm: "HS256",
    });

    expect(() => verifyAccessToken(token)).toThrow(jwt.JsonWebTokenError);
  });

  it("should return only the expected application payload fields", () => {
    const token = createAccessToken({
      ...VALID_PAYLOAD,
      role: "admin",
      internalData: "should-not-be-returned",
    });

    const result = verifyAccessToken(token);

    expect(result).toEqual(VALID_PAYLOAD);
    expect(result).not.toHaveProperty("role");
    expect(result).not.toHaveProperty("internalData");
  });

  it("should accept a valid UUID sessionId", () => {
    const token = generateAccessToken(VALID_PAYLOAD);

    expect(verifyAccessToken(token).sessionId).toBe(VALID_PAYLOAD.sessionId);
  });
});

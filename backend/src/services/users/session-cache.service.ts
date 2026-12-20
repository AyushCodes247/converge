import crypto from "node:crypto";

import redis from "@configs/redis.config.js";

// ---------------------------------------------
// Session Configuration
// ---------------------------------------------

const ACCESS_TOKEN_TTL = 20 * 60;
const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60;

export type TokenType = "access" | "refresh";

export type TokenRotationResult = "rotated" | "missing" | "mismatch";

// ---------------------------------------------
// Redis Key Management
// ---------------------------------------------

const getSessionKey = (
  publicId: string,
  sessionId: string,
  type: TokenType,
): string => {
  return `session:{${publicId}}:${sessionId}:${type}`;
};

const getUserSessionsKey = (publicId: string): string => {
  return `user:{${publicId}}:sessions`;
};

// ---------------------------------------------
// Token Hashing
// ---------------------------------------------

const hashToken = (token: string): string => {
  return crypto.createHash("sha256").update(token).digest("hex");
};

// ---------------------------------------------
// Session Creation
// ---------------------------------------------

const STORE_SESSION_SCRIPT = `
  redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[3])
  redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[4])
  redis.call("SADD", KEYS[3], ARGV[5])
  redis.call("EXPIRE", KEYS[3], ARGV[4])

  return 1
`;

export const storeSessionTokens = async (
  publicId: string,
  sessionId: string,
  accessToken: string,
  refreshToken: string,
): Promise<boolean> => {
  const result = await redis.eval(
    STORE_SESSION_SCRIPT,
    3,
    getSessionKey(publicId, sessionId, "access"),
    getSessionKey(publicId, sessionId, "refresh"),
    getUserSessionsKey(publicId),
    hashToken(accessToken),
    hashToken(refreshToken),
    ACCESS_TOKEN_TTL,
    REFRESH_TOKEN_TTL,
    sessionId,
  );

  return Number(result) === 1;
};

// ---------------------------------------------
// Token Verification
// ---------------------------------------------

export const verifyToken = async (
  publicId: string,
  sessionId: string,
  token: string,
  type: TokenType,
): Promise<boolean> => {
  const storedHash = await redis.get(getSessionKey(publicId, sessionId, type));

  if (!storedHash || !/^[a-f0-9]{64}$/i.test(storedHash)) {
    return false;
  }

  const incomingHash = Buffer.from(hashToken(token), "hex");
  const existingHash = Buffer.from(storedHash, "hex");

  if (incomingHash.length !== existingHash.length) {
    return false;
  }

  return crypto.timingSafeEqual(incomingHash, existingHash);
};

// ---------------------------------------------
// Refresh Token Rotation
// ---------------------------------------------

const ROTATE_TOKENS_SCRIPT = `
  local storedHash = redis.call("GET", KEYS[1])

  if not storedHash then
    return 0
  end

  if storedHash ~= ARGV[1] then
    return -1
  end

  redis.call("SET", KEYS[1], ARGV[2], "EX", ARGV[4])
  redis.call("SET", KEYS[2], ARGV[3], "EX", ARGV[5])

  redis.call("SADD", KEYS[3], ARGV[6])
  redis.call("EXPIRE", KEYS[3], ARGV[4])

  return 1
`;

export const rotateTokens = async (
  publicId: string,
  sessionId: string,
  oldRefreshToken: string,
  newRefreshToken: string,
  newAccessToken: string,
): Promise<TokenRotationResult> => {
  const result = Number(
    await redis.eval(
      ROTATE_TOKENS_SCRIPT,
      3,
      getSessionKey(publicId, sessionId, "refresh"),
      getSessionKey(publicId, sessionId, "access"),
      getUserSessionsKey(publicId),
      hashToken(oldRefreshToken),
      hashToken(newRefreshToken),
      hashToken(newAccessToken),
      REFRESH_TOKEN_TTL,
      ACCESS_TOKEN_TTL,
      sessionId,
    ),
  );

  switch (result) {
    case 1:
      return "rotated";

    case 0:
      return "missing";

    case -1:
      return "mismatch";

    default:
      throw new Error("Unexpected token rotation result.");
  }
};

// ---------------------------------------------
// Individual Session Revocation
// ---------------------------------------------

const DELETE_SESSION_SCRIPT = `
  local existed = redis.call("EXISTS", KEYS[1], KEYS[2])
  local indexed = redis.call("SREM", KEYS[3], ARGV[1])

  redis.call("DEL", KEYS[1], KEYS[2])

  if existed > 0 or indexed > 0 then
    return 1
  end

  return 0
`;

export const deleteSession = async (
  publicId: string,
  sessionId: string,
): Promise<boolean> => {
  const result = await redis.eval(
    DELETE_SESSION_SCRIPT,
    3,
    getSessionKey(publicId, sessionId, "access"),
    getSessionKey(publicId, sessionId, "refresh"),
    getUserSessionsKey(publicId),
    sessionId,
  );

  return Number(result) === 1;
};

// ---------------------------------------------
// User Session Lookup
// ---------------------------------------------

export const getUserSessions = async (publicId: string): Promise<string[]> => {
  const sessionIds = await redis.smembers(getUserSessionsKey(publicId));

  if (sessionIds.length === 0) {
    return [];
  }

  const pipeline = redis.pipeline();

  for (const sessionId of sessionIds) {
    pipeline.exists(getSessionKey(publicId, sessionId, "refresh"));
  }

  const results = await pipeline.exec();

  if (!results) {
    throw new Error("Failed to retrieve user sessions.");
  }

  const activeSessions: string[] = [];
  const expiredSessions: string[] = [];

  results.forEach(([error, result], index) => {
    if (error) {
      throw error;
    }

    const sessionId = sessionIds[index];

    if (!sessionId) {
      return;
    }

    if (Number(result) === 1) {
      activeSessions.push(sessionId);
    } else {
      expiredSessions.push(sessionId);
    }
  });

  if (expiredSessions.length > 0) {
    await redis.srem(getUserSessionsKey(publicId), ...expiredSessions);
  }

  return activeSessions;
};

// ---------------------------------------------
// Revoke All User Sessions
// ---------------------------------------------

const DELETE_ALL_SESSIONS_SCRIPT = `
  local sessionIds = redis.call("SMEMBERS", KEYS[1])

  for _, sessionId in ipairs(sessionIds) do
    redis.call("DEL", ARGV[1] .. sessionId .. ":access")
    redis.call("DEL", ARGV[1] .. sessionId .. ":refresh")
  end

  redis.call("DEL", KEYS[1])

  return #sessionIds
`;

export const deleteAllSessions = async (publicId: string): Promise<number> => {
  const result = await redis.eval(
    DELETE_ALL_SESSIONS_SCRIPT,
    1,
    getUserSessionsKey(publicId),
    `session:{${publicId}}:`,
  );

  return Number(result);
};

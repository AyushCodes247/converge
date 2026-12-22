import crypto from "node:crypto";

import redis from "@configs/redis.config.js";
import { AppError } from "@utils/general.util.js";

import type { GlobalPayload } from "./index.service.js";

// AUTHORIZATION CODE CONFIGURATION
const AUTHORIZATION_CODE_TTL = 5 * 60;
const AUTHORIZATION_CODE_KEY_PREFIX = "oauth:authorization-code:";

// DATA STORED AGAINST AN AUTHORIZATION CODE
export interface OAuthCodePayload {
  user: GlobalPayload["user"];
  accessToken: string;
}

// ATOMICALLY RETRIEVE AND DELETE AN AUTHORIZATION CODE
const CONSUME_AUTHORIZATION_CODE_SCRIPT = `
  local value = redis.call("GET", KEYS[1])

  if not value then
    return nil
  end

  redis.call("DEL", KEYS[1])

  return value
`;

// GENERATE A SHA-256 HASH FOR REDIS STORAGE
const hashAuthorizationCode = (code: string): string => {
  return crypto.createHash("sha256").update(code).digest("hex");
};

class OAuthCodeService {
  /**
   * Generate a secure, single-use OAuth authorization code.
   */
  async createAuthorizationCode(payload: OAuthCodePayload): Promise<string> {
    if (!payload.accessToken || !payload.user.publicId) {
      throw new AppError("Invalid OAuth authorization payload.", 400);
    }

    // Generate a cryptographically secure authorization code.
    const authorizationCode = crypto.randomBytes(32).toString("base64url");

    // Store only its SHA-256 hash in Redis.
    const hashedCode = hashAuthorizationCode(authorizationCode);

    const redisKey = `${AUTHORIZATION_CODE_KEY_PREFIX}${hashedCode}`;

    const result = await redis.set(
      redisKey,
      JSON.stringify(payload),
      "EX",
      AUTHORIZATION_CODE_TTL,
      "NX",
    );

    if (result !== "OK") {
      throw new AppError("Unable to create OAuth authorization code.", 500);
    }

    // Return the original code only to the backend caller.
    return authorizationCode;
  }

  /**
   * Atomically consume an OAuth authorization code.
   *
   * A code can only be exchanged once.
   */
  async consumeAuthorizationCode(
    authorizationCode: string,
  ): Promise<OAuthCodePayload> {
    if (!authorizationCode || typeof authorizationCode !== "string") {
      throw new AppError("Authorization code is required.", 400);
    }

    const hashedCode = hashAuthorizationCode(authorizationCode);

    const redisKey = `${AUTHORIZATION_CODE_KEY_PREFIX}${hashedCode}`;

    const storedPayload = (await redis.eval(
      CONSUME_AUTHORIZATION_CODE_SCRIPT,
      1,
      redisKey,
    )) as string | null;

    if (!storedPayload) {
      throw new AppError(
        "Authorization code is invalid, expired, or already used.",
        401,
      );
    }

    try {
      const payload = JSON.parse(storedPayload) as OAuthCodePayload;

      if (
        !payload ||
        typeof payload.accessToken !== "string" ||
        !payload.accessToken ||
        !payload.user ||
        typeof payload.user.publicId !== "string" ||
        !payload.user.publicId
      ) {
        throw new Error("Invalid authorization payload.");
      }

      return payload;
    } catch {
      throw new AppError("Unable to process OAuth authorization code.", 500);
    }
  }
}

export default new OAuthCodeService();

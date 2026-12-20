import env from "@configs/env.config.js";
import argon2 from "argon2";
import jwt, { type SignOptions } from "jsonwebtoken";
import crypto from "node:crypto";
import { z } from "zod";

export interface TokenPayload {
  publicId: string;
  username: string;
  sessionId: string;
}

type TokenType = "access" | "refresh";

interface TokenConfiguration {
  secret: string;
  expiresIn: SignOptions["expiresIn"];
  algorithm: SignOptions["algorithm"];
}

// ---------------------------------------------
// JWT Configuration
// ---------------------------------------------

const JWT_ISSUER = "converge";
const JWT_AUDIENCE = "converge_api";
const JWT_ALGORITHM = "HS256" as const;

const TOKEN_CONFIG = {
  access: {
    secret: env.JWT_ACCESS,
    expiresIn: "20m",
    algorithm: JWT_ALGORITHM,
  },
  refresh: {
    secret: env.JWT_REFRESH,
    expiresIn: "7d",
    algorithm: JWT_ALGORITHM,
  },
} satisfies Record<TokenType, TokenConfiguration>;

type Argon2Options = NonNullable<Parameters<typeof argon2.hash>[1]>;

const ARGON2_OPTIONS: Argon2Options = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

const sessionIdSchema = z.string().uuid();

const validateTokenPayload = (
  decoded: string | jwt.JwtPayload,
): TokenPayload => {
  if (
    typeof decoded !== "object" ||
    decoded === null ||
    typeof decoded["publicId"] !== "string" ||
    decoded["publicId"].length === 0 ||
    typeof decoded["username"] !== "string" ||
    decoded["username"].length === 0 ||
    !sessionIdSchema.safeParse(decoded["sessionId"]).success
  ) {
    throw new jwt.JsonWebTokenError("Invalid token payload");
  }

  return {
    publicId: decoded["publicId"],
    username: decoded["username"],
    sessionId: decoded["sessionId"],
  };
};

const generateToken = (payload: TokenPayload, type: TokenType): string => {
  const config = TOKEN_CONFIG[type];

  return jwt.sign(payload, config.secret, {
    expiresIn: config.expiresIn,
    algorithm: JWT_ALGORITHM,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    jwtid: crypto.randomUUID(),
  });
};

const verifyToken = (token: string, type: TokenType): TokenPayload => {
  const config = TOKEN_CONFIG[type];

  const decoded = jwt.verify(token, config.secret, {
    algorithms: [JWT_ALGORITHM],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });

  return validateTokenPayload(decoded);
};

export const generateAccessToken = (payload: TokenPayload): string =>
  generateToken(payload, "access");

export const verifyAccessToken = (token: string): TokenPayload =>
  verifyToken(token, "access");

export const generateRefreshToken = (payload: TokenPayload): string =>
  generateToken(payload, "refresh");

export const verifyRefreshToken = (token: string): TokenPayload =>
  verifyToken(token, "refresh");

export const hashPassword = (password: string): Promise<string> =>
  argon2.hash(password, ARGON2_OPTIONS);

export const verifyPassword = (
  hashedPassword: string,
  password: string,
): Promise<boolean> => argon2.verify(hashedPassword, password);

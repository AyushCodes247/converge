import type { RequestHandler } from "express";
import { and, eq, isNull } from "drizzle-orm";

import db from "@/index.js";
import { usersTable } from "@schemas/users/users.schema";

import { AppError, asyncHandler } from "@utils/general.util.js";
import { verifyAccessToken } from "@utils/authentication.util.js";

import { verifyToken } from "@services/users/session-cache.service.js";

import {
  cacheProfile,
  getCacheProfile,
} from "@services/users/profile-cache.service.js";

interface CachedProfile {
  publicId: string;
  username: string;
  email: string;
  userHandle: string;
  accountStatus: string;
  sessionId: string;
  profileUrl: string | null;
  avatarUrl: string | null;
  createdAt: Date;
}

const isCachedProfile = (value: unknown): value is CachedProfile => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const profile = value as Record<string, unknown>;

  return (
    typeof profile["publicId"] === "string" &&
    typeof profile["username"] === "string" &&
    typeof profile["email"] === "string" &&
    typeof profile["userHandle"] === "string" &&
    typeof profile["accountStatus"] === "string" &&
    typeof profile["sessionId"] === "string" &&
    (typeof profile["profileUrl"] === "string" ||
      profile["profileUrl"] === null) &&
    (typeof profile["avatarUrl"] === "string" ||
      profile["avatarUrl"] === null) &&
    (profile["createdAt"] instanceof Date ||
      (typeof profile["createdAt"] === "string" &&
        !Number.isNaN(Date.parse(profile["createdAt"]))))
  );
};

const auth: RequestHandler = asyncHandler(
  async (req, _res, next): Promise<void> => {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
      throw new AppError("Unauthorized.", 401);
    }

    const accessToken = authHeader.slice(7).trim();

    if (!accessToken) {
      throw new AppError("Unauthorized.", 401);
    }

    let payload: ReturnType<typeof verifyAccessToken>;

    try {
      payload = verifyAccessToken(accessToken);
    } catch {
      throw new AppError("Unauthorized.", 401);
    }

    const isValidSession = await verifyToken(
      payload.publicId,
      payload.sessionId,
      accessToken,
      "access",
    );

    if (!isValidSession) {
      throw new AppError("Unauthorized.", 401);
    }

    const cachedProfile : unknown = await getCacheProfile(payload.publicId);

    if (
      isCachedProfile(cachedProfile) &&
      cachedProfile.publicId === payload.publicId
    ) {
      const [currentUser] = await db
        .select({
          accountStatus: usersTable.accountStatus,
        })
        .from(usersTable)
        .where(
          and(
            eq(usersTable.publicId, payload.publicId),
            isNull(usersTable.deletedAt),
          ),
        )
        .limit(1);

      if (!currentUser) {
        throw new AppError("Unauthorized.", 401);
      }

      req.user = {
        publicId: cachedProfile.publicId,
        username: cachedProfile.username,
        email: cachedProfile.email,
        userHandle: cachedProfile.userHandle,
        accountStatus: currentUser.accountStatus,
        sessionId: payload.sessionId,
        profileUrl: cachedProfile.profileUrl,
        avatarUrl: cachedProfile.avatarUrl,
        createdAt:
          cachedProfile.createdAt instanceof Date
            ? cachedProfile.createdAt
            : new Date(cachedProfile.createdAt),
      };

      next();
      return;
    }

    const [user] = await db
      .select({
        publicId: usersTable.publicId,
        username: usersTable.username,
        email: usersTable.email,
        userHandle: usersTable.userHandle,
        accountStatus: usersTable.accountStatus,
        profileUrl: usersTable.profilePicUrl,
        avatarUrl: usersTable.avatarUrl,
        createdAt: usersTable.createdAt,
      })
      .from(usersTable)
      .where(
        and(
          eq(usersTable.publicId, payload.publicId),
          isNull(usersTable.deletedAt),
        ),
      )
      .limit(1);

    if (!user) {
      throw new AppError("Unauthorized.", 401);
    }

    await cacheProfile(payload.publicId, {
      ...user,
      sessionId: payload.sessionId,
    });

    req.user = {
      ...user,
      sessionId: payload.sessionId,
    };

    next();
  },
);

export default auth;

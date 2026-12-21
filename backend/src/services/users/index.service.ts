import crypto from "node:crypto";
import db from "@/index.js";
import { eq, or, sql } from "drizzle-orm";

import { usersTable } from "@schemas/users/users.schema";
import { AppError } from "@utils/general.util.js";

import {
  generateAccessToken,
  generateRefreshToken,
  hashPassword,
  verifyPassword,
  verifyRefreshToken,
} from "@utils/authentication.util.js";

import {
  storeSessionTokens,
  deleteSession,
  rotateTokens,
} from "./session-cache.service.js";

import { deleteProfileCache } from "./profile-cache.service.js";

interface RegisterPayload {
  username: string;
  email: string;
  password: string;
  userHandle: string;
}

interface LoginPayload {
  email: string;
  password: string;
}

export interface GlobalPayload {
  user: {
    publicId: string;
    username: string;
    email: string;
    userHandle: string;
    accountStatus: string;
    profileUrl: string | null;
    avatarUrl: string | null;
    createdAt?: Date;
  };
  accessToken?: string;
  refreshToken?: string;
}

const isDuplicateUserError = (error: unknown): boolean => {
  let current = error;

  while (current instanceof Error) {
    const databaseError = current as Error & {
      code?: string;
      constraint?: string;
    };

    if (
      databaseError.code === "23505" &&
      (!databaseError.constraint ||
        databaseError.constraint.includes("email") ||
        databaseError.constraint.includes("user_handle") ||
        databaseError.constraint.includes("userhandle"))
    ) {
      return true;
    }

    current = databaseError.cause;
  }

  return false;
};

class UserService {
  async register(registerPayload: RegisterPayload): Promise<GlobalPayload> {
    const email = registerPayload.email.trim().toLowerCase();

    const userHandle = registerPayload.userHandle
      .trim()
      .replace(/^@/, "")
      .toLowerCase();

    const existingUser = await db
      .select({ publicId: usersTable.publicId })
      .from(usersTable)
      .where(
        or(
          sql`LOWER(${usersTable.email}) = ${email}`,
          eq(usersTable.userHandle, userHandle),
        ),
      )
      .limit(1);

    if (existingUser.length > 0) {
      throw new AppError("Email or user handle already exists.", 409);
    }

    const passwordHash = await hashPassword(registerPayload.password);

    let user;

    try {
      [user] = await db
        .insert(usersTable)
        .values({
          username: registerPayload.username.trim(),
          email,
          passwordHash,
          userHandle,
          accountStatus: "pending_verification",
        })
        .returning({
          publicId: usersTable.publicId,
          username: usersTable.username,
          email: usersTable.email,
          userHandle: usersTable.userHandle,
          profileUrl: usersTable.profilePicUrl,
          avatarUrl: usersTable.avatarUrl,
          createdAt: usersTable.createdAt,
          accountStatus: usersTable.accountStatus,
        });
    } catch (error) {
      if (isDuplicateUserError(error)) {
        throw new AppError("Email or user handle already exists.", 409);
      }

      throw error;
    }

    if (!user) {
      throw new AppError("Failed to register user.", 500);
    }

    const sessionId = crypto.randomUUID();

    const tokenPayload = {
      publicId: user.publicId,
      username: user.username,
      sessionId,
    };

    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    await storeSessionTokens(
      user.publicId,
      sessionId,
      accessToken,
      refreshToken,
    );

    return {
      user,
      accessToken,
      refreshToken,
    };
  }

  async login(loginPayload: LoginPayload): Promise<GlobalPayload> {
    const email = loginPayload.email.trim().toLowerCase();

    const user = await db.query.usersTable.findFirst({
      where: sql`LOWER(${usersTable.email}) = ${email}`,
    });

    if (
      !user ||
      user.deletedAt !== null ||
      !["active", "pending_verification"].includes(user.accountStatus) ||
      !user.passwordHash
    ) {
      throw new AppError("Invalid email or password.", 401);
    }

    const isValidPassword = await verifyPassword(
      user.passwordHash,
      loginPayload.password,
    );

    if (!isValidPassword) {
      throw new AppError("Invalid email or password.", 401);
    }

    await db
      .update(usersTable)
      .set({
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(usersTable.publicId, user.publicId));

    const sessionId = crypto.randomUUID();

    const tokenPayload = {
      publicId: user.publicId,
      username: user.username,
      sessionId,
    };

    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    await storeSessionTokens(
      user.publicId,
      sessionId,
      accessToken,
      refreshToken,
    );

    return {
      user: {
        publicId: user.publicId,
        username: user.username,
        email: user.email,
        userHandle: user.userHandle,
        profileUrl: user.profilePicUrl,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt,
        accountStatus: user.accountStatus,
      },
      accessToken,
      refreshToken,
    };
  }

  async updateProfile(
    publicId: string,
    username: string,
  ): Promise<GlobalPayload> {
    const [user] = await db
      .update(usersTable)
      .set({
        username: username.trim(),
        updatedAt: new Date(),
      })
      .where(eq(usersTable.publicId, publicId))
      .returning({
        publicId: usersTable.publicId,
        username: usersTable.username,
        email: usersTable.email,
        userHandle: usersTable.userHandle,
        accountStatus: usersTable.accountStatus,
        profileUrl: usersTable.profilePicUrl,
        avatarUrl: usersTable.avatarUrl,
      });

    if (!user) {
      throw new AppError("User not found.", 404);
    }

    await deleteProfileCache(publicId);

    return { user };
  }

  async updateHandle(
    publicId: string,
    userHandle: string,
  ): Promise<GlobalPayload> {
    const normalizedHandle = userHandle.trim().replace(/^@/, "").toLowerCase();

    const [existingHandle] = await db
      .select({
        publicId: usersTable.publicId,
      })
      .from(usersTable)
      .where(eq(usersTable.userHandle, normalizedHandle))
      .limit(1);

    if (existingHandle && existingHandle.publicId !== publicId) {
      throw new AppError("User handle is already taken.", 409);
    }

    if (existingHandle?.publicId === publicId) {
      const [user] = await db
        .select({
          publicId: usersTable.publicId,
          username: usersTable.username,
          email: usersTable.email,
          userHandle: usersTable.userHandle,
          accountStatus: usersTable.accountStatus,
          profileUrl: usersTable.profilePicUrl,
          avatarUrl: usersTable.avatarUrl,
        })
        .from(usersTable)
        .where(eq(usersTable.publicId, publicId))
        .limit(1);

      if (!user) {
        throw new AppError("User not found.", 404);
      }

      return { user };
    }

    let user;

    try {
      [user] = await db
        .update(usersTable)
        .set({
          userHandle: normalizedHandle,
          userHandleChangedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(usersTable.publicId, publicId))
        .returning({
          publicId: usersTable.publicId,
          username: usersTable.username,
          email: usersTable.email,
          userHandle: usersTable.userHandle,
          accountStatus: usersTable.accountStatus,
          profileUrl: usersTable.profilePicUrl,
          avatarUrl: usersTable.avatarUrl,
        });
    } catch (error) {
      if (isDuplicateUserError(error)) {
        throw new AppError("User handle is already taken.", 409);
      }

      throw error;
    }

    if (!user) {
      throw new AppError("User not found.", 404);
    }

    await deleteProfileCache(publicId);

    return { user };
  }

  async refresh(refreshToken: string): Promise<GlobalPayload> {
    if (!refreshToken) {
      throw new AppError("Refresh token is required.", 401);
    }

    let decoded;

    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError("Invalid or expired refresh token.", 401);
    }

    const user = await db.query.usersTable.findFirst({
      where: eq(usersTable.publicId, decoded.publicId),
      columns: {
        publicId: true,
        username: true,
        email: true,
        userHandle: true,
        createdAt: true,
        deletedAt: true,
        accountStatus: true,
        profilePicUrl: true,
        avatarUrl: true,
      },
    });

    if (!user || user.deletedAt !== null || user.accountStatus !== "active") {
      await deleteSession(decoded.publicId, decoded.sessionId);

      throw new AppError("User no longer exists or is inactive.", 401);
    }

    const tokenPayload = {
      publicId: user.publicId,
      username: user.username,
      sessionId: decoded.sessionId,
    };

    const newAccessToken = generateAccessToken(tokenPayload);
    const newRefreshToken = generateRefreshToken(tokenPayload);

    const rotationResult = await rotateTokens(
      user.publicId,
      decoded.sessionId,
      refreshToken,
      newRefreshToken,
      newAccessToken,
    );

    if (rotationResult !== "rotated") {
      throw new AppError("Refresh session expired or revoked.", 401);
    }

    return {
      user: {
        publicId: user.publicId,
        username: user.username,
        email: user.email,
        userHandle: user.userHandle,
        createdAt: user.createdAt,
        accountStatus: user.accountStatus,
        profileUrl: user.profilePicUrl,
        avatarUrl: user.avatarUrl,
      },
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }

  async logout(publicId: string, sessionId: string): Promise<void> {
    await deleteSession(publicId, sessionId);
  }
}

export default new UserService();

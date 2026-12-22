import { beforeEach, describe, expect, it, jest } from "@jest/globals";

// ---------------------------------------------
// Database Mock
// ---------------------------------------------

const mockDb = {
  select: jest.fn(),
  insert: jest.fn(),
  update: jest.fn(),
  transaction: jest.fn(),

  query: {
    usersTable: {
      findFirst: jest.fn(),
    },
  },
};

jest.unstable_mockModule("../../index.js", () => ({
  default: mockDb,
}));

// ---------------------------------------------
// Authentication Utilities Mock
// ---------------------------------------------

const mockAuth = {
  generateAccessToken: jest.fn(),
  generateRefreshToken: jest.fn(),
  hashPassword: jest.fn(),
  verifyPassword: jest.fn(),
  verifyRefreshToken: jest.fn(),
};

jest.unstable_mockModule("../../utils/authentication.util.js", () => ({
  ...mockAuth,
}));

// ---------------------------------------------
// Session Cache Mock
// ---------------------------------------------

const mockSessionCache = {
  storeSessionTokens: jest.fn(),
  deleteSession: jest.fn(),
  rotateTokens: jest.fn(),
};

jest.unstable_mockModule(
  "../../services/users/session-cache.service.js",
  () => ({
    ...mockSessionCache,
  }),
);

// ---------------------------------------------
// Profile Cache Mock
// ---------------------------------------------

const mockProfileCache = {
  deleteProfileCache: jest.fn(),
};

jest.unstable_mockModule(
  "../../services/users/profile-cache.service.js",
  () => ({
    ...mockProfileCache,
  }),
);

// ---------------------------------------------
// Dynamic Import
// ---------------------------------------------

const { default: userService } =
  await import("../../services/users/index.service.js");

// ---------------------------------------------
// Test Constants
// ---------------------------------------------

const PUBLIC_ID = "550e8400-e29b-41d4-a716-446655440000";
const SESSION_ID = "550e8400-e29b-41d4-a716-446655440001";

const ACCESS_TOKEN = "mock-access-token";
const REFRESH_TOKEN = "mock-refresh-token";
const PASSWORD_HASH = "mock-password-hash";

const mockUser = {
  publicId: PUBLIC_ID,
  username: "testuser",
  email: "test@example.com",
  userHandle: "testuser",
  accountStatus: "pending_verification",
  profileUrl: null,
  avatarUrl: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

// ---------------------------------------------
// Test Setup
// ---------------------------------------------

beforeEach(() => {
  jest.clearAllMocks();

  mockAuth.generateAccessToken.mockReturnValue(ACCESS_TOKEN);
  mockAuth.generateRefreshToken.mockReturnValue(REFRESH_TOKEN);
  mockAuth.hashPassword.mockResolvedValue(PASSWORD_HASH as never);
  mockAuth.verifyPassword.mockResolvedValue(true as never);

  mockSessionCache.storeSessionTokens.mockResolvedValue(true as never);
  mockSessionCache.deleteSession.mockResolvedValue(undefined as never);
  mockSessionCache.rotateTokens.mockResolvedValue("rotated" as never);

  mockProfileCache.deleteProfileCache.mockResolvedValue(undefined as never);
});

// ---------------------------------------------
// Database Query Helpers
// ---------------------------------------------

const mockSelectChain = (result: unknown[]) => {
  const chain = {
    from: jest.fn(),
    where: jest.fn(),
    limit: jest.fn(),
  };

  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.limit.mockResolvedValue(result as never);

  mockDb.select.mockReturnValue(chain);

  return chain;
};

const mockInsertChain = (result: unknown[]) => {
  const chain = {
    values: jest.fn(),
    returning: jest.fn(),
  };

  chain.values.mockReturnValue(chain);
  chain.returning.mockResolvedValue(result as never);

  mockDb.insert.mockReturnValue(chain);

  return chain;
};

const mockUpdateChain = (result: unknown[]) => {
  const chain = {
    set: jest.fn(),
    where: jest.fn(),
    returning: jest.fn(),
  };

  chain.set.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.returning.mockResolvedValue(result as never);

  mockDb.update.mockReturnValue(chain);

  return chain;
};

// ---------------------------------------------
// Registration Tests
// ---------------------------------------------

describe("UserService - register()", () => {
  const registerPayload = {
    username: "  Test User  ",
    email: "  TEST@EXAMPLE.COM  ",
    password: "StrongPassword123!",
    userHandle: "  @TestUser  ",
  };

  it("should register a user successfully", async () => {
    mockSelectChain([]);

    mockInsertChain([mockUser]);

    const result = await userService.register(registerPayload);

    expect(result.user).toEqual(mockUser);
    expect(result.accessToken).toBe(ACCESS_TOKEN);
    expect(result.refreshToken).toBe(REFRESH_TOKEN);

    expect(mockAuth.hashPassword).toHaveBeenCalledWith(
      registerPayload.password,
    );

    expect(mockSessionCache.storeSessionTokens).toHaveBeenCalledWith(
      PUBLIC_ID,
      expect.any(String),
      ACCESS_TOKEN,
      REFRESH_TOKEN,
    );
  });

  it("should normalize email and user handle", async () => {
    const selectChain = mockSelectChain([]);
    const insertChain = mockInsertChain([mockUser]);

    await userService.register(registerPayload);

    expect(selectChain.where).toHaveBeenCalled();

    expect(insertChain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "Test User",
        email: "test@example.com",
        userHandle: "testuser",
        passwordHash: PASSWORD_HASH,
        accountStatus: "pending_verification",
      }),
    );
  });

  it("should reject registration when an existing user is found", async () => {
    mockSelectChain([{ publicId: PUBLIC_ID }]);

    await expect(userService.register(registerPayload)).rejects.toMatchObject({
      message: "Email or user handle already exists.",
      statusCode: 409,
    });

    expect(mockAuth.hashPassword).not.toHaveBeenCalled();
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should not insert a user when password hashing fails", async () => {
    mockSelectChain([]);

    mockAuth.hashPassword.mockRejectedValue(
      new Error("Password hashing failed") as never,
    );

    await expect(userService.register(registerPayload)).rejects.toThrow(
      "Password hashing failed",
    );

    expect(mockDb.insert).not.toHaveBeenCalled();
  });

  it("should convert duplicate email database errors into a 409 error", async () => {
    mockSelectChain([]);

    const duplicateError = Object.assign(new Error("Duplicate email"), {
      code: "23505",
      constraint: "users_email_unique",
    });

    const insertChain = mockInsertChain([]);
    insertChain.returning.mockRejectedValue(duplicateError as never);

    await expect(userService.register(registerPayload)).rejects.toMatchObject({
      message: "Email or user handle already exists.",
      statusCode: 409,
    });

    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should convert duplicate user handle database errors into a 409 error", async () => {
    mockSelectChain([]);

    const duplicateError = Object.assign(new Error("Duplicate handle"), {
      code: "23505",
      constraint: "users_user_handle_unique",
    });

    const insertChain = mockInsertChain([]);
    insertChain.returning.mockRejectedValue(duplicateError as never);

    await expect(userService.register(registerPayload)).rejects.toMatchObject({
      message: "Email or user handle already exists.",
      statusCode: 409,
    });
  });

  it("should propagate unrelated database errors", async () => {
    mockSelectChain([]);

    const insertChain = mockInsertChain([]);

    insertChain.returning.mockRejectedValue(
      new Error("Database connection failed") as never,
    );

    await expect(userService.register(registerPayload)).rejects.toThrow(
      "Database connection failed",
    );
  });

  it("should throw when the database does not return a created user", async () => {
    mockSelectChain([]);
    mockInsertChain([]);

    await expect(userService.register(registerPayload)).rejects.toMatchObject({
      message: "Failed to register user.",
      statusCode: 500,
    });

    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should propagate session storage failures", async () => {
    mockSelectChain([]);
    mockInsertChain([mockUser]);

    mockSessionCache.storeSessionTokens.mockRejectedValue(
      new Error("Redis unavailable") as never,
    );

    await expect(userService.register(registerPayload)).rejects.toThrow(
      "Redis unavailable",
    );
  });

  it("should generate access and refresh tokens using the created user's details", async () => {
    mockSelectChain([]);
    mockInsertChain([mockUser]);

    await userService.register(registerPayload);

    expect(mockAuth.generateAccessToken).toHaveBeenCalledWith({
      publicId: PUBLIC_ID,
      username: mockUser.username,
      sessionId: expect.any(String),
    });

    expect(mockAuth.generateRefreshToken).toHaveBeenCalledWith({
      publicId: PUBLIC_ID,
      username: mockUser.username,
      sessionId: expect.any(String),
    });
  });
});

describe("UserService - login()", () => {
  const loginPayload = {
    email: "  TEST@EXAMPLE.COM  ",
    password: "StrongPassword123!",
  };

  const activeUser = {
    publicId: PUBLIC_ID,
    username: "testuser",
    email: "test@example.com",
    userHandle: "testuser",
    accountStatus: "active",
    profilePicUrl: null,
    avatarUrl: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    passwordHash: PASSWORD_HASH,
    deletedAt: null,
  };

  const mockFindFirst = (user: unknown) => {
    mockDb.query.usersTable.findFirst.mockResolvedValue(user as never);
  };

  it("should log in an active user successfully", async () => {
    mockFindFirst(activeUser);

    const updateChain = mockUpdateChain([]);

    const result = await userService.login(loginPayload);

    expect(result).toEqual({
      user: {
        publicId: activeUser.publicId,
        username: activeUser.username,
        email: activeUser.email,
        userHandle: activeUser.userHandle,
        profileUrl: activeUser.profilePicUrl,
        avatarUrl: activeUser.avatarUrl,
        createdAt: activeUser.createdAt,
        accountStatus: activeUser.accountStatus,
      },
      accessToken: ACCESS_TOKEN,
      refreshToken: REFRESH_TOKEN,
    });

    expect(mockAuth.verifyPassword).toHaveBeenCalledWith(
      PASSWORD_HASH,
      loginPayload.password,
    );

    expect(updateChain.set).toHaveBeenCalledWith(
      expect.objectContaining({
        lastLoginAt: expect.any(Date),
        updatedAt: expect.any(Date),
      }),
    );

    expect(mockSessionCache.storeSessionTokens).toHaveBeenCalledWith(
      PUBLIC_ID,
      expect.any(String),
      ACCESS_TOKEN,
      REFRESH_TOKEN,
    );
  });

  it("should reject login when the user does not exist", async () => {
    mockFindFirst(undefined);

    await expect(userService.login(loginPayload)).rejects.toMatchObject({
      message: "Invalid email or password.",
      statusCode: 401,
    });

    expect(mockAuth.verifyPassword).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should reject login when the account is deleted", async () => {
    mockFindFirst({
      ...activeUser,
      deletedAt: new Date(),
    });

    await expect(userService.login(loginPayload)).rejects.toMatchObject({
      message: "Invalid email or password.",
      statusCode: 401,
    });

    expect(mockAuth.verifyPassword).not.toHaveBeenCalled();
  });

  it("should reject login when the account is suspended", async () => {
    mockFindFirst({
      ...activeUser,
      accountStatus: "suspended",
    });

    await expect(userService.login(loginPayload)).rejects.toMatchObject({
      message: "Invalid email or password.",
      statusCode: 401,
    });

    expect(mockAuth.verifyPassword).not.toHaveBeenCalled();
  });

  it("should reject login when the password hash is null", async () => {
    mockFindFirst({
      ...activeUser,
      passwordHash: null,
    });

    await expect(userService.login(loginPayload)).rejects.toMatchObject({
      message: "Invalid email or password.",
      statusCode: 401,
    });

    expect(mockAuth.verifyPassword).not.toHaveBeenCalled();
  });

  it("should reject login when the password is incorrect", async () => {
    mockFindFirst(activeUser);
    mockAuth.verifyPassword.mockResolvedValue(false as never);

    await expect(userService.login(loginPayload)).rejects.toMatchObject({
      message: "Invalid email or password.",
      statusCode: 401,
    });

    expect(mockDb.update).not.toHaveBeenCalled();
    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should allow pending verification accounts to log in", async () => {
    mockFindFirst({
      ...activeUser,
      accountStatus: "pending_verification",
    });

    mockUpdateChain([]);

    const result = await userService.login(loginPayload);

    expect(result.user.accountStatus).toBe("pending_verification");
    expect(mockSessionCache.storeSessionTokens).toHaveBeenCalled();
  });

  it("should normalize the email before querying the database", async () => {
    mockFindFirst(activeUser);
    mockUpdateChain([]);

    await userService.login(loginPayload);

    expect(mockDb.query.usersTable.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.anything(),
      }),
    );
  });

  it("should propagate password verification errors", async () => {
    mockFindFirst(activeUser);

    mockAuth.verifyPassword.mockRejectedValue(
      new Error("Password verification failed") as never,
    );

    await expect(userService.login(loginPayload)).rejects.toThrow(
      "Password verification failed",
    );

    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("should propagate database update errors", async () => {
    mockFindFirst(activeUser);

    const updateChain = mockUpdateChain([]);
    updateChain.where.mockRejectedValue(
      new Error("Database update failed") as never,
    );

    await expect(userService.login(loginPayload)).rejects.toThrow(
      "Database update failed",
    );

    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should propagate session storage errors", async () => {
    mockFindFirst(activeUser);
    mockUpdateChain([]);

    mockSessionCache.storeSessionTokens.mockRejectedValue(
      new Error("Redis unavailable") as never,
    );

    await expect(userService.login(loginPayload)).rejects.toThrow(
      "Redis unavailable",
    );
  });
});

describe("UserService - updateProfile()", () => {
  const username = "  Updated User  ";

  const updatedUser = {
    publicId: PUBLIC_ID,
    username: "Updated User",
    email: "test@example.com",
    userHandle: "testuser",
    accountStatus: "active",
    profileUrl: null,
    avatarUrl: null,
  };

  it("should update the user's profile successfully", async () => {
    mockUpdateChain([updatedUser]);

    const result = await userService.updateProfile(PUBLIC_ID, username);

    expect(result).toEqual({
      user: updatedUser,
    });

    expect(mockProfileCache.deleteProfileCache).toHaveBeenCalledWith(PUBLIC_ID);
  });

  it("should trim whitespace from the username", async () => {
    const updateChain = mockUpdateChain([updatedUser]);

    await userService.updateProfile(PUBLIC_ID, username);

    expect(updateChain.set).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "Updated User",
        updatedAt: expect.any(Date),
      }),
    );
  });

  it("should update the correct user", async () => {
    const updateChain = mockUpdateChain([updatedUser]);

    await userService.updateProfile(PUBLIC_ID, username);

    expect(updateChain.where).toHaveBeenCalled();
  });

  it("should invalidate the profile cache after a successful update", async () => {
    mockUpdateChain([updatedUser]);

    await userService.updateProfile(PUBLIC_ID, username);

    expect(mockProfileCache.deleteProfileCache).toHaveBeenCalledTimes(1);
    expect(mockProfileCache.deleteProfileCache).toHaveBeenCalledWith(PUBLIC_ID);
  });

  it("should throw a 404 error when the user does not exist", async () => {
    mockUpdateChain([]);

    await expect(
      userService.updateProfile(PUBLIC_ID, username),
    ).rejects.toMatchObject({
      message: "User not found.",
      statusCode: 404,
    });

    expect(mockProfileCache.deleteProfileCache).not.toHaveBeenCalled();
  });

  it("should propagate database update errors", async () => {
    const updateChain = mockUpdateChain([]);

    updateChain.returning.mockRejectedValue(
      new Error("Database update failed") as never,
    );

    await expect(
      userService.updateProfile(PUBLIC_ID, username),
    ).rejects.toThrow("Database update failed");

    expect(mockProfileCache.deleteProfileCache).not.toHaveBeenCalled();
  });

  it("should propagate profile cache deletion errors", async () => {
    mockUpdateChain([updatedUser]);

    mockProfileCache.deleteProfileCache.mockRejectedValue(
      new Error("Redis unavailable") as never,
    );

    await expect(
      userService.updateProfile(PUBLIC_ID, username),
    ).rejects.toThrow("Redis unavailable");
  });

  it("should not invalidate the cache when the database update fails", async () => {
    const updateChain = mockUpdateChain([]);

    updateChain.returning.mockRejectedValue(
      new Error("Database unavailable") as never,
    );

    await expect(
      userService.updateProfile(PUBLIC_ID, username),
    ).rejects.toThrow("Database unavailable");

    expect(mockProfileCache.deleteProfileCache).not.toHaveBeenCalled();
  });
});

describe("UserService - logout()", () => {
  it("should log out a user successfully", async () => {
    await expect(
      userService.logout(PUBLIC_ID, SESSION_ID),
    ).resolves.toBeUndefined();

    expect(mockSessionCache.deleteSession).toHaveBeenCalledWith(
      PUBLIC_ID,
      SESSION_ID,
    );
  });

  it("should delete the correct user's session", async () => {
    await userService.logout(PUBLIC_ID, SESSION_ID);

    expect(mockSessionCache.deleteSession).toHaveBeenCalledTimes(1);

    expect(mockSessionCache.deleteSession).toHaveBeenCalledWith(
      PUBLIC_ID,
      SESSION_ID,
    );
  });

  it("should propagate Redis session deletion errors", async () => {
    mockSessionCache.deleteSession.mockRejectedValue(
      new Error("Redis unavailable") as never,
    );

    await expect(userService.logout(PUBLIC_ID, SESSION_ID)).rejects.toThrow(
      "Redis unavailable",
    );
  });

  it("should not interact with the database during logout", async () => {
    await userService.logout(PUBLIC_ID, SESSION_ID);

    expect(mockDb.select).not.toHaveBeenCalled();
    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(mockDb.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------
// Refresh Tests
// ---------------------------------------------

describe("refresh", () => {
  const decodedToken = {
    publicId: PUBLIC_ID,
    username: "testuser",
    sessionId: SESSION_ID,
  };

  const activeUser = {
    ...mockUser,
    accountStatus: "active",
    deletedAt: null,
  };

  beforeEach(() => {
    mockAuth.verifyRefreshToken.mockReturnValue(decodedToken);

    mockDb.query.usersTable.findFirst.mockResolvedValue(activeUser as never);

    mockSessionCache.rotateTokens.mockResolvedValue("rotated" as never);
  });

  it("should reject when refresh token is missing", async () => {
    await expect(userService.refresh("")).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(mockAuth.verifyRefreshToken).not.toHaveBeenCalled();
    expect(mockDb.query.usersTable.findFirst).not.toHaveBeenCalled();
  });

  it("should reject an invalid refresh token", async () => {
    mockAuth.verifyRefreshToken.mockImplementation(() => {
      throw new Error("Invalid token");
    });

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(mockDb.query.usersTable.findFirst).not.toHaveBeenCalled();
  });

  it("should reject when the user does not exist", async () => {
    mockDb.query.usersTable.findFirst.mockResolvedValue(null as never);

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(mockSessionCache.deleteSession).toHaveBeenCalledWith(
      PUBLIC_ID,
      SESSION_ID,
    );

    expect(mockSessionCache.rotateTokens).not.toHaveBeenCalled();
  });

  it("should reject when the user account is deleted", async () => {
    mockDb.query.usersTable.findFirst.mockResolvedValue({
      ...activeUser,
      deletedAt: new Date(),
    } as never);

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(mockSessionCache.deleteSession).toHaveBeenCalledWith(
      PUBLIC_ID,
      SESSION_ID,
    );

    expect(mockSessionCache.rotateTokens).not.toHaveBeenCalled();
  });

  it("should reject when the user account is pending verification", async () => {
    mockDb.query.usersTable.findFirst.mockResolvedValue({
      ...activeUser,
      accountStatus: "pending_verification",
    } as never);

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(mockSessionCache.deleteSession).toHaveBeenCalledWith(
      PUBLIC_ID,
      SESSION_ID,
    );

    expect(mockSessionCache.rotateTokens).not.toHaveBeenCalled();
  });

  it("should reject when the user account is suspended", async () => {
    mockDb.query.usersTable.findFirst.mockResolvedValue({
      ...activeUser,
      accountStatus: "suspended",
    } as never);

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toMatchObject({
      statusCode: 401,
    });

    expect(mockSessionCache.deleteSession).toHaveBeenCalledWith(
      PUBLIC_ID,
      SESSION_ID,
    );

    expect(mockSessionCache.rotateTokens).not.toHaveBeenCalled();
  });

  it("should successfully rotate refresh and access tokens", async () => {
    const result = await userService.refresh(REFRESH_TOKEN);

    expect(mockAuth.verifyRefreshToken).toHaveBeenCalledWith(REFRESH_TOKEN);

    expect(mockDb.query.usersTable.findFirst).toHaveBeenCalled();

    expect(mockAuth.generateAccessToken).toHaveBeenCalled();
    expect(mockAuth.generateRefreshToken).toHaveBeenCalled();

    expect(mockSessionCache.rotateTokens).toHaveBeenCalledWith(
      PUBLIC_ID,
      SESSION_ID,
      REFRESH_TOKEN,
      REFRESH_TOKEN,
      ACCESS_TOKEN,
    );

    expect(result).toEqual({
      user: expect.objectContaining({
        publicId: PUBLIC_ID,
      }),
      accessToken: ACCESS_TOKEN,
      refreshToken: REFRESH_TOKEN,
    });

    expect(mockSessionCache.deleteSession).not.toHaveBeenCalled();
  });

  it("should preserve the existing session ID during token rotation", async () => {
    await userService.refresh(REFRESH_TOKEN);

    expect(mockAuth.generateAccessToken).toHaveBeenCalledWith(
      expect.objectContaining({
        publicId: PUBLIC_ID,
        sessionId: SESSION_ID,
      }),
    );

    expect(mockAuth.generateRefreshToken).toHaveBeenCalledWith(
      expect.objectContaining({
        publicId: PUBLIC_ID,
        sessionId: SESSION_ID,
      }),
    );
  });

  it("should reject when token rotation does not succeed", async () => {
    mockSessionCache.rotateTokens.mockResolvedValue("invalid" as never);

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("should propagate errors when token rotation fails", async () => {
    const error = new Error("Redis connection failed");

    mockSessionCache.rotateTokens.mockRejectedValue(error as never);

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toThrow(
      "Redis connection failed",
    );
  });

  it("should propagate database errors", async () => {
    mockDb.query.usersTable.findFirst.mockRejectedValue(
      new Error("Database connection failed") as never,
    );

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toThrow(
      "Database connection failed",
    );

    expect(mockSessionCache.rotateTokens).not.toHaveBeenCalled();
  });

  it("should propagate errors when deleting an invalid user's session fails", async () => {
    mockDb.query.usersTable.findFirst.mockResolvedValue(null as never);

    mockSessionCache.deleteSession.mockRejectedValue(
      new Error("Redis deletion failed") as never,
    );

    await expect(userService.refresh(REFRESH_TOKEN)).rejects.toThrow(
      "Redis deletion failed",
    );

    expect(mockSessionCache.rotateTokens).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------
// Update Handle Tests
// ---------------------------------------------

describe("updateHandle", () => {
  const updatedUser = {
    ...mockUser,
    userHandle: "newhandle",
  };

  it("should successfully update and normalize the user handle", async () => {
    const chain = mockUpdateChain([updatedUser]);

    const result = await userService.updateHandle(PUBLIC_ID, "@NewHandle");

    expect(chain.set).toHaveBeenCalledWith(
      expect.objectContaining({
        userHandle: "newhandle",
        userHandleChangedAt: expect.any(Date),
        updatedAt: expect.any(Date),
      }),
    );

    expect(mockProfileCache.deleteProfileCache).toHaveBeenCalledWith(PUBLIC_ID);

    expect(result).toEqual({ user: updatedUser });
  });

  it("should normalize whitespace and uppercase characters", async () => {
    const chain = mockUpdateChain([updatedUser]);

    await userService.updateHandle(PUBLIC_ID, "  @NewHandle  ");

    expect(chain.set).toHaveBeenCalledWith(
      expect.objectContaining({
        userHandle: "newhandle",
      }),
    );
  });

  it("should reject when the handle belongs to another user", async () => {
    mockSelectChain([
      {
        publicId: "another-user-id",
        userHandle: "newhandle",
      },
    ]);

    await expect(
      userService.updateHandle(PUBLIC_ID, "newhandle"),
    ).rejects.toMatchObject({
      statusCode: 409,
    });

    expect(mockDb.update).not.toHaveBeenCalled();
    expect(mockProfileCache.deleteProfileCache).not.toHaveBeenCalled();
  });

  it("should return the existing user when the handle is unchanged", async () => {
    const firstChain = {
      from: jest.fn(),
      where: jest.fn(),
      limit: jest.fn(),
    };

    firstChain.from.mockReturnValue(firstChain);
    firstChain.where.mockReturnValue(firstChain);
    firstChain.limit.mockResolvedValue([
      {
        publicId: PUBLIC_ID,
        userHandle: "testuser",
      },
    ] as never);

    const secondChain = {
      from: jest.fn(),
      where: jest.fn(),
      limit: jest.fn(),
    };

    secondChain.from.mockReturnValue(secondChain);
    secondChain.where.mockReturnValue(secondChain);
    secondChain.limit.mockResolvedValue([mockUser] as never);

    mockDb.select
      .mockReturnValueOnce(firstChain)
      .mockReturnValueOnce(secondChain);

    const result = await userService.updateHandle(PUBLIC_ID, "@TestUser");

    expect(result).toEqual({ user: mockUser });
    expect(mockDb.update).not.toHaveBeenCalled();
    expect(mockProfileCache.deleteProfileCache).not.toHaveBeenCalled();
  });

  it("should return 404 when the unchanged handle's user does not exist", async () => {
    const firstChain = {
      from: jest.fn(),
      where: jest.fn(),
      limit: jest.fn(),
    };

    firstChain.from.mockReturnValue(firstChain);
    firstChain.where.mockReturnValue(firstChain);
    firstChain.limit.mockResolvedValue([
      {
        publicId: PUBLIC_ID,
        userHandle: "testuser",
      },
    ] as never);

    const secondChain = {
      from: jest.fn(),
      where: jest.fn(),
      limit: jest.fn(),
    };

    secondChain.from.mockReturnValue(secondChain);
    secondChain.where.mockReturnValue(secondChain);
    secondChain.limit.mockResolvedValue([] as never);

    mockDb.select
      .mockReturnValueOnce(firstChain)
      .mockReturnValueOnce(secondChain);

    await expect(
      userService.updateHandle(PUBLIC_ID, "testuser"),
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("should reject when the update returns no user", async () => {
    mockSelectChain([]);

    mockUpdateChain([]);

    await expect(
      userService.updateHandle(PUBLIC_ID, "newhandle"),
    ).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(mockProfileCache.deleteProfileCache).not.toHaveBeenCalled();
  });

  it("should convert duplicate handle database errors into a 409 error", async () => {
    mockSelectChain([]);

    const chain = mockUpdateChain([]);

    chain.returning.mockRejectedValue({
      code: "23505",
      constraint: "users_user_handle_unique",
    } as never);

    await expect(
      userService.updateHandle(PUBLIC_ID, "newhandle"),
    ).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("should propagate unrelated database errors", async () => {
    mockSelectChain([]);

    const chain = mockUpdateChain([]);

    chain.returning.mockRejectedValue(
      new Error("Database connection failed") as never,
    );

    await expect(
      userService.updateHandle(PUBLIC_ID, "newhandle"),
    ).rejects.toThrow("Database connection failed");
  });

  it("should propagate profile cache deletion errors", async () => {
    mockSelectChain([]);

    mockUpdateChain([updatedUser]);

    mockProfileCache.deleteProfileCache.mockRejectedValue(
      new Error("Redis connection failed") as never,
    );

    await expect(
      userService.updateHandle(PUBLIC_ID, "newhandle"),
    ).rejects.toThrow("Redis connection failed");
  });

  it("should invalidate the profile cache only after a successful update", async () => {
    mockSelectChain([]);

    mockUpdateChain([updatedUser]);

    await userService.updateHandle(PUBLIC_ID, "newhandle");

    expect(mockProfileCache.deleteProfileCache).toHaveBeenCalledTimes(1);
    expect(mockProfileCache.deleteProfileCache).toHaveBeenCalledWith(PUBLIC_ID);
  });
});

// ---------------------------------------------
// OAuth Authentication Tests
// ---------------------------------------------

describe("UserService - authenticateOAuth()", () => {
  const oauthPayload = {
    provider: "google" as const,
    providerUserId: "google-user-123",
    email: "  OAUTH@EXAMPLE.COM  ",
    emailVerified: true,
    username: "OAuth User",
    providerUsername: "OAuthUser",
    profilePicUrl: "https://example.com/avatar.png",
  };

  const existingOAuthUser = {
    ...mockUser,
    accountStatus: "active",
    deletedAt: null,
  };

  const newOAuthUser = {
    ...mockUser,
    username: "OAuth User",
    email: "oauth@example.com",
    userHandle: "oauthuser",
    accountStatus: "active",
    profileUrl: "https://example.com/avatar.png",
    avatarUrl: null,
  };

  // ---------------------------------------------
  // Query Helpers
  // ---------------------------------------------

  const createSelectChain = (result: unknown[]) => {
    const chain = {
      from: jest.fn(),
      where: jest.fn(),
      limit: jest.fn(),
    };

    chain.from.mockReturnValue(chain);
    chain.where.mockReturnValue(chain);
    chain.limit.mockResolvedValue(result as never);

    return chain;
  };

  const createTransactionInsertChain = (result?: unknown[]) => {
    const chain = {
      values: jest.fn(),
      returning: jest.fn(),
    };

    chain.values.mockReturnValue(chain);
    chain.returning.mockResolvedValue((result ?? []) as never);

    return chain;
  };

  const configureTransaction = (
    selectResults: unknown[][],
    insertedUser: unknown[] = [newOAuthUser],
  ) => {
    const tx = {
      select: jest.fn(),
      insert: jest.fn(),
    };

    selectResults.forEach((result) => {
      tx.select.mockReturnValueOnce(createSelectChain(result));
    });

    const userInsertChain = createTransactionInsertChain(insertedUser);
    const identityInsertChain = createTransactionInsertChain();

    tx.insert
      .mockReturnValueOnce(userInsertChain)
      .mockReturnValueOnce(identityInsertChain);

    mockDb.transaction.mockImplementation(async (callback: unknown) => {
      return await (
        callback as (transaction: {
          select: typeof tx.select;
          insert: typeof tx.insert;
        }) => Promise<unknown>
      )(tx);
    });

    return {
      tx,
      userInsertChain,
      identityInsertChain,
    };
  };

  const configureExistingIdentity = (...args: [user?: unknown]) => {
    const user = args.length === 0 ? existingOAuthUser : args[0];

    const identityChain = createSelectChain([{ userPublicId: PUBLIC_ID }]);

    const userChain = createSelectChain(user ? [user] : []);

    mockDb.select
      .mockReturnValueOnce(identityChain)
      .mockReturnValueOnce(userChain);

    return {
      identityChain,
      userChain,
    };
  };

  // ---------------------------------------------
  // Existing OAuth Identity
  // ---------------------------------------------

  it("should authenticate an existing OAuth identity successfully", async () => {
    configureExistingIdentity();

    const updateChain = mockUpdateChain([existingOAuthUser]);

    const result = await userService.authenticateOAuth(oauthPayload);

    expect(result).toEqual({
      user: existingOAuthUser,
      accessToken: ACCESS_TOKEN,
      refreshToken: REFRESH_TOKEN,
    });

    expect(mockDb.select).toHaveBeenCalledTimes(2);
    expect(mockDb.update).toHaveBeenCalledTimes(1);

    expect(updateChain.set).toHaveBeenCalledWith(
      expect.objectContaining({
        lastLoginAt: expect.any(Date),
        updatedAt: expect.any(Date),
      }),
    );

    expect(mockSessionCache.storeSessionTokens).toHaveBeenCalledWith(
      PUBLIC_ID,
      expect.any(String),
      ACCESS_TOKEN,
      REFRESH_TOKEN,
    );

    expect(mockDb.transaction).not.toHaveBeenCalled();
  });

  it("should reject when the existing OAuth identity has no associated user", async () => {
    configureExistingIdentity(undefined);

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      message: "This Converge account is unavailable.",
      statusCode: 401,
    });

    expect(mockDb.update).not.toHaveBeenCalled();
    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should reject when the existing user is deleted", async () => {
    configureExistingIdentity({
      ...existingOAuthUser,
      deletedAt: new Date(),
    });

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      message: "This Converge account is unavailable.",
      statusCode: 401,
    });

    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("should reject when the existing user is suspended", async () => {
    configureExistingIdentity({
      ...existingOAuthUser,
      accountStatus: "suspended",
    });

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      message: "This Converge account is unavailable.",
      statusCode: 401,
    });

    expect(mockDb.update).not.toHaveBeenCalled();
  });

  it("should allow an existing pending-verification account", async () => {
    const pendingUser = {
      ...existingOAuthUser,
      accountStatus: "pending_verification",
    };

    configureExistingIdentity(pendingUser);
    mockUpdateChain([pendingUser]);

    const result = await userService.authenticateOAuth(oauthPayload);

    expect(result.user.accountStatus).toBe("pending_verification");
    expect(mockSessionCache.storeSessionTokens).toHaveBeenCalled();
  });

  it("should reject when updating the existing user returns no result", async () => {
    configureExistingIdentity();
    mockUpdateChain([]);

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      message: "OAuth authentication failed.",
      statusCode: 500,
    });

    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should propagate existing identity lookup errors", async () => {
    const chain = createSelectChain([]);
    chain.limit.mockRejectedValue(new Error("Identity lookup failed") as never);

    mockDb.select.mockReturnValueOnce(chain);

    await expect(userService.authenticateOAuth(oauthPayload)).rejects.toThrow(
      "Identity lookup failed",
    );

    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  // ---------------------------------------------
  // OAuth Payload Validation
  // ---------------------------------------------

  it("should reject an empty provider user ID", async () => {
    await expect(
      userService.authenticateOAuth({
        ...oauthPayload,
        providerUserId: "   ",
      }),
    ).rejects.toMatchObject({
      message: "Invalid OAuth provider identity.",
      statusCode: 400,
    });

    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it("should reject a new OAuth identity without an email", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    await expect(
      userService.authenticateOAuth({
        ...oauthPayload,
        email: "",
      }),
    ).rejects.toMatchObject({
      message:
        "A valid email address is required to create your Converge account.",
      statusCode: 400,
    });

    expect(mockDb.transaction).not.toHaveBeenCalled();
  });

  it("should reject an existing email rather than automatically linking accounts", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    configureTransaction([[{ publicId: "another-user-id" }]]);

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      message:
        "An account with this email already exists. Sign in using your existing account.",
      statusCode: 409,
    });

    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  // ---------------------------------------------
  // New OAuth User Creation
  // ---------------------------------------------

  it("should create a new OAuth user and provider identity successfully", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    const { tx, userInsertChain, identityInsertChain } = configureTransaction([
      [], // Existing email
      [], // Existing handle
    ]);

    const result = await userService.authenticateOAuth(oauthPayload);

    expect(result.user).toEqual(newOAuthUser);
    expect(result.accessToken).toBe(ACCESS_TOKEN);
    expect(result.refreshToken).toBe(REFRESH_TOKEN);

    expect(mockDb.transaction).toHaveBeenCalledTimes(1);
    expect(tx.select).toHaveBeenCalledTimes(2);

    expect(userInsertChain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "OAuth User",
        email: "oauth@example.com",
        passwordHash: null,
        userHandle: "oauthuser",
        accountStatus: "active",
        emailVerifiedAt: expect.any(Date),
        profilePicUrl: oauthPayload.profilePicUrl,
        lastLoginAt: expect.any(Date),
      }),
    );

    expect(identityInsertChain.values).toHaveBeenCalledWith({
      userPublicId: PUBLIC_ID,
      provider: "google",
      providerUserId: "google-user-123",
    });

    expect(mockSessionCache.storeSessionTokens).toHaveBeenCalledWith(
      PUBLIC_ID,
      expect.any(String),
      ACCESS_TOKEN,
      REFRESH_TOKEN,
    );
  });

  it("should create a pending-verification user when provider email is unverified", async () => {
    const pendingOAuthUser = {
      ...newOAuthUser,
      accountStatus: "pending_verification",
    };

    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    const { userInsertChain } = configureTransaction(
      [[], []],
      [pendingOAuthUser],
    );

    const result = await userService.authenticateOAuth({
      ...oauthPayload,
      emailVerified: false,
    });

    expect(result.user.accountStatus).toBe("pending_verification");

    expect(userInsertChain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        accountStatus: "pending_verification",
        emailVerifiedAt: null,
      }),
    );
  });

  it("should normalize the email before storing the new user", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    const { userInsertChain } = configureTransaction([[], []]);

    await userService.authenticateOAuth(oauthPayload);

    expect(userInsertChain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "oauth@example.com",
      }),
    );
  });

  it("should use the email prefix when provider username is unavailable", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    const { userInsertChain } = configureTransaction([[], []]);

    await userService.authenticateOAuth({
      ...oauthPayload,
      username: "",
      providerUsername: "",
    });

    expect(userInsertChain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        username: "oauth",
        userHandle: "oauth",
      }),
    );
  });

  it("should fall back to convergeuser when the generated handle is empty", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    const { userInsertChain } = configureTransaction([[], []]);

    await userService.authenticateOAuth({
      ...oauthPayload,
      providerUsername: "!!!",
    });

    expect(userInsertChain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        userHandle: "convergeuser",
      }),
    );
  });

  it("should generate a unique handle when the base handle already exists", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    const { tx, userInsertChain } = configureTransaction([
      [],
      [{ publicId: "another-user-id" }],
      [],
    ]);

    await userService.authenticateOAuth(oauthPayload);

    expect(tx.select).toHaveBeenCalledTimes(3);

    expect(userInsertChain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        userHandle: "oauthuser1",
      }),
    );
  });

  it("should reject when the transaction does not return a created user", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    configureTransaction([[], []], []);

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      message: "Failed to create OAuth account.",
      statusCode: 500,
    });

    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should propagate transaction errors", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    mockDb.transaction.mockRejectedValue(
      new Error("Transaction failed") as never,
    );

    await expect(userService.authenticateOAuth(oauthPayload)).rejects.toThrow(
      "Transaction failed",
    );

    expect(mockSessionCache.storeSessionTokens).not.toHaveBeenCalled();
  });

  it("should convert duplicate provider identity errors into a 409 error", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    const duplicateError = Object.assign(
      new Error("Duplicate OAuth identity"),
      {
        code: "23505",
        constraint: "uq_provider_identity",
      },
    );

    mockDb.transaction.mockRejectedValue(duplicateError as never);

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      statusCode: 409,
      message:
        "This OAuth identity has already been registered. Please try signing in again.",
    });
  });

  it("should convert duplicate user errors into a 409 error", async () => {
    mockDb.select.mockReturnValueOnce(createSelectChain([]));

    const duplicateError = Object.assign(new Error("Duplicate user"), {
      code: "23505",
      constraint: "users_email_unique",
    });

    mockDb.transaction.mockRejectedValue(duplicateError as never);

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "Email or user handle already exists. Please try again.",
    });
  });

  // ---------------------------------------------
  // Session Creation
  // ---------------------------------------------

  it("should generate tokens using the OAuth user's details", async () => {
    configureExistingIdentity();
    mockUpdateChain([existingOAuthUser]);

    await userService.authenticateOAuth(oauthPayload);

    expect(mockAuth.generateAccessToken).toHaveBeenCalledWith({
      publicId: PUBLIC_ID,
      username: existingOAuthUser.username,
      sessionId: expect.any(String),
    });

    expect(mockAuth.generateRefreshToken).toHaveBeenCalledWith({
      publicId: PUBLIC_ID,
      username: existingOAuthUser.username,
      sessionId: expect.any(String),
    });
  });

  it("should reject when Redis does not store the OAuth session", async () => {
    configureExistingIdentity();
    mockUpdateChain([existingOAuthUser]);

    mockSessionCache.storeSessionTokens.mockResolvedValue(false as never);

    await expect(
      userService.authenticateOAuth(oauthPayload),
    ).rejects.toMatchObject({
      message: "Unable to establish an authentication session.",
      statusCode: 500,
    });
  });

  it("should propagate Redis session storage errors", async () => {
    configureExistingIdentity();
    mockUpdateChain([existingOAuthUser]);

    mockSessionCache.storeSessionTokens.mockRejectedValue(
      new Error("Redis unavailable") as never,
    );

    await expect(userService.authenticateOAuth(oauthPayload)).rejects.toThrow(
      "Redis unavailable",
    );
  });

  it("should support GitHub OAuth identities", async () => {
    const githubUser = {
      ...existingOAuthUser,
    };

    configureExistingIdentity(githubUser);
    mockUpdateChain([githubUser]);

    const result = await userService.authenticateOAuth({
      ...oauthPayload,
      provider: "github",
      providerUserId: "github-user-456",
    });

    expect(result.user).toEqual(githubUser);
    expect(mockSessionCache.storeSessionTokens).toHaveBeenCalled();
  });
});

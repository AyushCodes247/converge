import { beforeEach, describe, expect, it, jest } from "@jest/globals";

// --------------------------------------------------
// Service mocks
// --------------------------------------------------

const mockUserService = {
  register: jest.fn(),
  login: jest.fn(),
  updateProfile: jest.fn(),
  updateHandle: jest.fn(),
  logout: jest.fn(),
  refresh: jest.fn(),
};

jest.unstable_mockModule("../../services/users/index.service.js", () => ({
  default: mockUserService,
}));

const mockOtpService = {
  sendVerificationOtp: jest.fn(),
  verifyEmailOtp: jest.fn(),
};

jest.unstable_mockModule("../../services/users/otp.service.js", () => ({
  default: mockOtpService,
}));

// --------------------------------------------------
// Environment mock
// --------------------------------------------------

const mockEnv = {
  NODE_ENV: "development",
};

jest.unstable_mockModule("../../configs/env.config.js", () => ({
  default: mockEnv,
}));

// --------------------------------------------------
// Imports after ESM mocks
// --------------------------------------------------

const { default: userController } =
  await import("../../controllers/users/index.controller.js");

const { AppError } = await import("../../utils/general.util.js");

// --------------------------------------------------
// Constants and mock data
// --------------------------------------------------

const PUBLIC_ID = "550e8400-e29b-41d4-a716-446655440000";
const SESSION_ID = "550e8400-e29b-41d4-a716-446655440001";

const ACCESS_TOKEN = "mock-access-token";
const REFRESH_TOKEN = "mock-refresh-token";
const NEW_REFRESH_TOKEN = "new-refresh-token";

const mockUser = {
  publicId: PUBLIC_ID,
  username: "testuser",
  email: "test@example.com",
  userHandle: "testuser",
  accountStatus: "active",
  profileUrl: null,
  avatarUrl: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

const mockAuthenticatedUser = {
  ...mockUser,
  sessionId: SESSION_ID,
};

// --------------------------------------------------
// Request / Response / Next mocks
// --------------------------------------------------

const createMocks = (options?: {
  body?: Record<string, unknown>;
  cookies?: Record<string, unknown>;
  user?: typeof mockAuthenticatedUser;
}) => {
  const req = {
    body: options?.body ?? {},
    cookies: options?.cookies ?? {},
    user: options?.user,
  };

  const res = {
    status: jest.fn(),
    json: jest.fn(),
    cookie: jest.fn(),
    clearCookie: jest.fn(),
  };

  const next = jest.fn();

  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);

  return {
    req: req as never,
    res: res as never,
    next,
    response: res,
  };
};

const invoke = async (
  handler: typeof userController.register,
  options?: {
    body?: Record<string, unknown>;
    cookies?: Record<string, unknown>;
    user?: typeof mockAuthenticatedUser;
  },
) => {
  const mocks = createMocks(options);

  await handler(mocks.req, mocks.res, mocks.next);

  return mocks;
};

const expectDevelopmentCookie = (cookie: jest.Mock, token: string) => {
  expect(cookie).toHaveBeenCalledWith("converge_cookie", token, {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
};

const expectProductionCookie = (cookie: jest.Mock, token: string) => {
  expect(cookie).toHaveBeenCalledWith("converge_cookie", token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
};

const expectDevelopmentCookieCleared = (clearCookie: jest.Mock) => {
  expect(clearCookie).toHaveBeenCalledWith("converge_cookie", {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    path: "/",
  });
};

const expectProductionCookieCleared = (clearCookie: jest.Mock) => {
  expect(clearCookie).toHaveBeenCalledWith("converge_cookie", {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
  });
};

// --------------------------------------------------
// Test suite
// --------------------------------------------------

describe("UserController", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockEnv.NODE_ENV = "development";

    mockUserService.register.mockResolvedValue({
      user: mockUser,
      accessToken: ACCESS_TOKEN,
      refreshToken: REFRESH_TOKEN,
    } as never);

    mockUserService.login.mockResolvedValue({
      user: mockUser,
      accessToken: ACCESS_TOKEN,
      refreshToken: REFRESH_TOKEN,
    } as never);

    mockUserService.updateProfile.mockResolvedValue(mockUser as never);
    mockUserService.updateHandle.mockResolvedValue(mockUser as never);
    mockUserService.logout.mockResolvedValue(undefined as never);

    mockUserService.refresh.mockResolvedValue({
      user: mockUser,
      accessToken: ACCESS_TOKEN,
      refreshToken: NEW_REFRESH_TOKEN,
    } as never);

    mockOtpService.sendVerificationOtp.mockResolvedValue({
      accepted: ["test@example.com"],
    } as never);

    mockOtpService.verifyEmailOtp.mockResolvedValue({
      accountStatus: "active",
    } as never);
  });

  // ==================================================
  // REGISTER
  // ==================================================

  describe("register()", () => {
    const body = {
      username: "testuser",
      email: "test@example.com",
      password: "Password123!",
      userHandle: "testuser",
    };

    it("should register a user successfully", async () => {
      const { response } = await invoke(userController.register, {
        body,
      });

      expect(mockUserService.register).toHaveBeenCalledWith(body);

      expect(response.cookie).toHaveBeenCalledTimes(1);
      expectDevelopmentCookie(response.cookie, REFRESH_TOKEN);

      expect(response.status).toHaveBeenCalledWith(201);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message:
          "User registered successfully. Please verify your email to activate your account.",
        user: mockUser,
        accessToken: ACCESS_TOKEN,
      });
    });

    it("should not expose the refresh token in the response body", async () => {
      const { response } = await invoke(userController.register, {
        body,
      });

      const responseBody = response.json.mock.calls[0][0] as Record<
        string,
        unknown
      >;

      expect(responseBody).not.toHaveProperty("refreshToken");
    });

    it("should set secure cookie options in production", async () => {
      mockEnv.NODE_ENV = "production";

      const { response } = await invoke(userController.register, {
        body,
      });

      expectProductionCookie(response.cookie, REFRESH_TOKEN);
    });

    it("should reject when the access token is missing", async () => {
      mockUserService.register.mockResolvedValue({
        user: mockUser,
        accessToken: "",
        refreshToken: REFRESH_TOKEN,
      } as never);

      const { response, next } = await invoke(userController.register, {
        body,
      });

      expect(response.cookie).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Unable to establish user session.",
          statusCode: 500,
        }),
      );
    });

    it("should reject when the refresh token is missing", async () => {
      mockUserService.register.mockResolvedValue({
        user: mockUser,
        accessToken: ACCESS_TOKEN,
        refreshToken: "",
      } as never);

      const { response, next } = await invoke(userController.register, {
        body,
      });

      expect(response.cookie).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 500,
        }),
      );
    });

    it("should forward service errors to next()", async () => {
      const error = new Error("Registration failed");

      mockUserService.register.mockRejectedValue(error as never);

      const { next } = await invoke(userController.register, {
        body,
      });

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ==================================================
  // LOGIN
  // ==================================================

  describe("login()", () => {
    const body = {
      email: "test@example.com",
      password: "Password123!",
    };

    it("should log in successfully", async () => {
      const { response } = await invoke(userController.login, {
        body,
      });

      expect(mockUserService.login).toHaveBeenCalledWith(body);

      expect(response.status).toHaveBeenCalledWith(200);
      expectDevelopmentCookie(response.cookie, REFRESH_TOKEN);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "User logged in successfully.",
        user: mockUser,
        accessToken: ACCESS_TOKEN,
      });
    });

    it("should not expose the refresh token in the response body", async () => {
      const { response } = await invoke(userController.login, {
        body,
      });

      const responseBody = response.json.mock.calls[0][0] as Record<
        string,
        unknown
      >;

      expect(responseBody).not.toHaveProperty("refreshToken");
    });

    it("should use production cookie settings", async () => {
      mockEnv.NODE_ENV = "production";

      const { response } = await invoke(userController.login, {
        body,
      });

      expectProductionCookie(response.cookie, REFRESH_TOKEN);
    });

    it("should reject when tokens are missing", async () => {
      mockUserService.login.mockResolvedValue({
        user: mockUser,
        accessToken: ACCESS_TOKEN,
        refreshToken: null,
      } as never);

      const { response, next } = await invoke(userController.login, {
        body,
      });

      expect(response.cookie).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 500,
        }),
      );
    });

    it("should forward login service errors", async () => {
      const error = new AppError("Invalid credentials.", 401);

      mockUserService.login.mockRejectedValue(error as never);

      const { next } = await invoke(userController.login, {
        body,
      });

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ==================================================
  // UPDATE PROFILE
  // ==================================================

  describe("updateProfile()", () => {
    it("should update the authenticated user's profile", async () => {
      const { response } = await invoke(userController.updateProfile, {
        user: mockAuthenticatedUser,
        body: {
          username: "updateduser",
        },
      });

      expect(mockUserService.updateProfile).toHaveBeenCalledWith(
        PUBLIC_ID,
        "updateduser",
      );

      expect(response.status).toHaveBeenCalledWith(200);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "Profile updated successfully.",
        user: mockUser,
      });
    });

    it("should reject unauthenticated requests", async () => {
      const { next } = await invoke(userController.updateProfile, {
        body: {
          username: "updateduser",
        },
      });

      expect(mockUserService.updateProfile).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Unauthorized.",
          statusCode: 401,
        }),
      );
    });

    it("should forward service errors", async () => {
      const error = new AppError("Profile update failed.", 400);

      mockUserService.updateProfile.mockRejectedValue(error as never);

      const { next } = await invoke(userController.updateProfile, {
        user: mockAuthenticatedUser,
        body: {
          username: "updateduser",
        },
      });

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ==================================================
  // UPDATE HANDLE
  // ==================================================

  describe("updateHandle()", () => {
    it("should update the authenticated user's handle", async () => {
      const { response } = await invoke(userController.updateHandle, {
        user: mockAuthenticatedUser,
        body: {
          userHandle: "newhandle",
        },
      });

      expect(mockUserService.updateHandle).toHaveBeenCalledWith(
        PUBLIC_ID,
        "newhandle",
      );

      expect(response.status).toHaveBeenCalledWith(200);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "User handle updated successfully.",
        user: mockUser,
      });
    });

    it("should reject unauthenticated requests", async () => {
      const { next } = await invoke(userController.updateHandle, {
        body: {
          userHandle: "newhandle",
        },
      });

      expect(mockUserService.updateHandle).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should forward service errors", async () => {
      const error = new AppError("Handle unavailable.", 409);

      mockUserService.updateHandle.mockRejectedValue(error as never);

      const { next } = await invoke(userController.updateHandle, {
        user: mockAuthenticatedUser,
        body: {
          userHandle: "newhandle",
        },
      });

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ==================================================
  // SEND OTP
  // ==================================================

  describe("otp()", () => {
    it("should send a verification OTP successfully", async () => {
      const { response } = await invoke(userController.otp, {
        user: mockAuthenticatedUser,
      });

      expect(mockOtpService.sendVerificationOtp).toHaveBeenCalledWith({
        publicId: PUBLIC_ID,
        username: mockUser.username,
        email: mockUser.email,
      });

      expect(response.status).toHaveBeenCalledWith(200);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "Verification OTP sent successfully.",
        user: {
          publicId: PUBLIC_ID,
          username: mockUser.username,
          email: mockUser.email,
        },
        mail: {
          accepted: ["test@example.com"],
        },
      });
    });

    it("should reject unauthenticated requests", async () => {
      const { next } = await invoke(userController.otp);

      expect(mockOtpService.sendVerificationOtp).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should forward OTP service errors", async () => {
      const error = new AppError("Unable to send OTP.", 500);

      mockOtpService.sendVerificationOtp.mockRejectedValue(error as never);

      const { next } = await invoke(userController.otp, {
        user: mockAuthenticatedUser,
      });

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ==================================================
  // VERIFY OTP
  // ==================================================

  describe("verifyOtp()", () => {
    it("should verify the authenticated user's email", async () => {
      const { response } = await invoke(userController.verifyOtp, {
        user: mockAuthenticatedUser,
        body: {
          otp: "123456",
        },
      });

      expect(mockOtpService.verifyEmailOtp).toHaveBeenCalledWith({
        publicId: PUBLIC_ID,
        otp: "123456",
      });

      expect(response.status).toHaveBeenCalledWith(200);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "Email verified successfully.",
        data: {
          accountStatus: "active",
        },
      });
    });

    it("should reject unauthenticated requests", async () => {
      const { next } = await invoke(userController.verifyOtp, {
        body: {
          otp: "123456",
        },
      });

      expect(mockOtpService.verifyEmailOtp).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should forward OTP verification errors", async () => {
      const error = new AppError("Invalid OTP.", 400);

      mockOtpService.verifyEmailOtp.mockRejectedValue(error as never);

      const { next } = await invoke(userController.verifyOtp, {
        user: mockAuthenticatedUser,
        body: {
          otp: "123456",
        },
      });

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ==================================================
  // PROFILE
  // ==================================================

  describe("profile()", () => {
    it("should return the authenticated user's profile", async () => {
      const { response } = await invoke(userController.profile, {
        user: mockAuthenticatedUser,
      });

      expect(response.status).toHaveBeenCalledWith(200);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "Profile fetched successfully.",
        user: {
          publicId: PUBLIC_ID,
          username: mockUser.username,
          email: mockUser.email,
          userHandle: mockUser.userHandle,
          createdAt: mockUser.createdAt,
          accountStatus: mockUser.accountStatus,
        },
      });
    });

    it("should not expose internal or sensitive user fields", async () => {
      const { response } = await invoke(userController.profile, {
        user: mockAuthenticatedUser,
      });

      const responseBody = response.json.mock.calls[0][0] as {
        user: Record<string, unknown>;
      };

      expect(responseBody.user).not.toHaveProperty("passwordHash");
      expect(responseBody.user).not.toHaveProperty("sessionId");
      expect(responseBody.user).not.toHaveProperty("profileUrl");
      expect(responseBody.user).not.toHaveProperty("avatarUrl");
    });

    it("should reject unauthenticated requests", async () => {
      const { next } = await invoke(userController.profile);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Unauthorized.",
          statusCode: 401,
        }),
      );
    });
  });

  // ==================================================
  // LOGOUT
  // ==================================================

  describe("logout()", () => {
    it("should log out the authenticated user successfully", async () => {
      const { response } = await invoke(userController.logout, {
        user: mockAuthenticatedUser,
      });

      expect(mockUserService.logout).toHaveBeenCalledWith(
        PUBLIC_ID,
        SESSION_ID,
      );

      expectDevelopmentCookieCleared(response.clearCookie);

      expect(response.status).toHaveBeenCalledWith(200);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "Logged out successfully.",
      });
    });

    it("should clear the production refresh cookie correctly", async () => {
      mockEnv.NODE_ENV = "production";

      const { response } = await invoke(userController.logout, {
        user: mockAuthenticatedUser,
      });

      expectProductionCookieCleared(response.clearCookie);
    });

    it("should not clear the cookie if logout service fails", async () => {
      const error = new AppError("Logout failed.", 500);

      mockUserService.logout.mockRejectedValue(error as never);

      const { response, next } = await invoke(userController.logout, {
        user: mockAuthenticatedUser,
      });

      expect(response.clearCookie).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(error);
    });

    it("should reject unauthenticated requests", async () => {
      const { response, next } = await invoke(userController.logout);

      expect(mockUserService.logout).not.toHaveBeenCalled();
      expect(response.clearCookie).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });
  });

  // ==================================================
  // REFRESH
  // ==================================================

  describe("refresh()", () => {
    it("should refresh the session successfully", async () => {
      const { response } = await invoke(userController.refresh, {
        cookies: {
          converge_cookie: REFRESH_TOKEN,
        },
      });

      expect(mockUserService.refresh).toHaveBeenCalledWith(REFRESH_TOKEN);

      expectDevelopmentCookie(response.cookie, NEW_REFRESH_TOKEN);

      expect(response.status).toHaveBeenCalledWith(200);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "Session refreshed successfully.",
        user: mockUser,
        accessToken: ACCESS_TOKEN,
      });
    });

    it("should not expose the new refresh token in the response body", async () => {
      const { response } = await invoke(userController.refresh, {
        cookies: {
          converge_cookie: REFRESH_TOKEN,
        },
      });

      const responseBody = response.json.mock.calls[0][0] as Record<
        string,
        unknown
      >;

      expect(responseBody).not.toHaveProperty("refreshToken");
    });

    it("should use production cookie settings", async () => {
      mockEnv.NODE_ENV = "production";

      const { response } = await invoke(userController.refresh, {
        cookies: {
          converge_cookie: REFRESH_TOKEN,
        },
      });

      expectProductionCookie(response.cookie, NEW_REFRESH_TOKEN);
    });

    it("should reject when the refresh cookie is missing", async () => {
      const { response, next } = await invoke(userController.refresh);

      expect(mockUserService.refresh).not.toHaveBeenCalled();

      expectDevelopmentCookieCleared(response.clearCookie);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Refresh token is required.",
          statusCode: 401,
        }),
      );
    });

    it("should reject when the refresh cookie is empty", async () => {
      const { response, next } = await invoke(userController.refresh, {
        cookies: {
          converge_cookie: "",
        },
      });

      expect(mockUserService.refresh).not.toHaveBeenCalled();

      expectDevelopmentCookieCleared(response.clearCookie);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should reject when the refresh cookie is not a string", async () => {
      const { response, next } = await invoke(userController.refresh, {
        cookies: {
          converge_cookie: 12345,
        },
      });

      expect(mockUserService.refresh).not.toHaveBeenCalled();

      expectDevelopmentCookieCleared(response.clearCookie);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should clear the production cookie when the refresh token is missing", async () => {
      mockEnv.NODE_ENV = "production";

      const { response } = await invoke(userController.refresh);

      expectProductionCookieCleared(response.clearCookie);
    });

    it("should clear the cookie when refreshed tokens are missing", async () => {
      mockUserService.refresh.mockResolvedValue({
        user: mockUser,
        accessToken: ACCESS_TOKEN,
        refreshToken: "",
      } as never);

      const { response, next } = await invoke(userController.refresh, {
        cookies: {
          converge_cookie: REFRESH_TOKEN,
        },
      });

      expect(response.clearCookie).toHaveBeenCalledTimes(1);
      expect(response.cookie).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Unable to refresh user session.",
          statusCode: 500,
        }),
      );
    });

    it("should clear the cookie when the refresh service returns no access token", async () => {
      mockUserService.refresh.mockResolvedValue({
        user: mockUser,
        accessToken: "",
        refreshToken: NEW_REFRESH_TOKEN,
      } as never);

      const { response, next } = await invoke(userController.refresh, {
        cookies: {
          converge_cookie: REFRESH_TOKEN,
        },
      });

      expect(response.clearCookie).toHaveBeenCalledTimes(1);
      expect(response.cookie).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 500,
        }),
      );
    });

    it("should forward refresh service errors", async () => {
      const error = new AppError("Invalid refresh token.", 401);

      mockUserService.refresh.mockRejectedValue(error as never);

      const { response, next } = await invoke(userController.refresh, {
        cookies: {
          converge_cookie: REFRESH_TOKEN,
        },
      });

      expect(response.cookie).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(error);
    });
  });
});

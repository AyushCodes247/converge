import { beforeEach, describe, expect, it, jest } from "@jest/globals";

// --------------------------------------------------
// Passport mock
// --------------------------------------------------

const mockPassport = {
  authenticate: jest.fn(),
};

jest.unstable_mockModule("passport", () => ({
  default: mockPassport,
}));

// --------------------------------------------------
// OAuth code service mock
// --------------------------------------------------

const mockOAuthCodeService = {
  createAuthorizationCode: jest.fn(),
  consumeAuthorizationCode: jest.fn(),
};

jest.unstable_mockModule("../../services/users/oauth-code.service.js", () => ({
  default: mockOAuthCodeService,
}));

// --------------------------------------------------
// Environment mock
// --------------------------------------------------

const mockEnv = {
  NODE_ENV: "development",
  CORS_ORIGIN: "http://localhost:5173",
};

jest.unstable_mockModule("../../configs/env.config.js", () => ({
  default: mockEnv,
}));

// --------------------------------------------------
// Imports after ESM mocks
// --------------------------------------------------

const { default: oauthController } =
  await import("../../controllers/users/oauth.controller.js");

const { AppError } = await import("../../utils/general.util.js");

// --------------------------------------------------
// Constants and mock data
// --------------------------------------------------

const PUBLIC_ID = "550e8400-e29b-41d4-a716-446655440000";

const ACCESS_TOKEN = "mock-access-token";
const REFRESH_TOKEN = "mock-refresh-token";
const AUTHORIZATION_CODE = "mock-authorization-code";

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

const mockOAuthResult = {
  user: mockUser,
  accessToken: ACCESS_TOKEN,
  refreshToken: REFRESH_TOKEN,
};

// --------------------------------------------------
// Request / Response / Next mocks
// --------------------------------------------------

const createMocks = (options?: {
  body?: Record<string, unknown>;
  cookies?: Record<string, unknown>;
  query?: Record<string, unknown>;
  user?: unknown;
  origin?: string;
}) => {
  const req = {
    body: options?.body ?? {},
    cookies: options?.cookies ?? {},
    query: options?.query ?? {},
    user: options?.user,
    get: jest.fn((header: string) => {
      return header.toLowerCase() === "origin" ? options?.origin : undefined;
    }),
  };

  const res = {
    status: jest.fn(),
    json: jest.fn(),
    cookie: jest.fn(),
    clearCookie: jest.fn(),
    redirect: jest.fn(),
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
  handler: typeof oauthController.googleCallback,
  options?: Parameters<typeof createMocks>[0],
) => {
  const mocks = createMocks(options);

  await handler(mocks.req, mocks.res, mocks.next);

  return mocks;
};

const expectRefreshCookie = (
  cookie: jest.Mock,
  token: string,
  production = false,
) => {
  expect(cookie).toHaveBeenCalledWith("converge_cookie", token, {
    httpOnly: true,
    secure: production,
    sameSite: production ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
};

const expectOAuthStateCookie = (
  cookie: jest.Mock,
  state: string,
  production = false,
) => {
  expect(cookie).toHaveBeenCalledWith("converge_oauth_state", state, {
    httpOnly: true,
    secure: production,
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
    path: "/api/v1/users/auth",
  });
};

const expectOAuthStateCookieCleared = (
  clearCookie: jest.Mock,
  production = false,
) => {
  expect(clearCookie).toHaveBeenCalledWith("converge_oauth_state", {
    httpOnly: true,
    secure: production,
    sameSite: "lax",
    path: "/api/v1/users/auth",
  });
};

// --------------------------------------------------
// Test suite
// --------------------------------------------------

describe("OAuthController", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockEnv.NODE_ENV = "development";
    mockEnv.CORS_ORIGIN = "http://localhost:5173";

    mockPassport.authenticate.mockReturnValue(jest.fn() as never);

    mockOAuthCodeService.createAuthorizationCode.mockResolvedValue(
      AUTHORIZATION_CODE as never,
    );

    mockOAuthCodeService.consumeAuthorizationCode.mockResolvedValue({
      user: mockUser,
      accessToken: ACCESS_TOKEN,
    } as never);
  });

  // ==================================================
  // GOOGLE
  // ==================================================

  describe("google()", () => {
    it("should generate OAuth state and initiate Google authentication", () => {
      const { req, res, next, response } = createMocks();

      oauthController.google(req, res, next);

      expect(response.cookie).toHaveBeenCalledTimes(1);

      const state = response.cookie.mock.calls[0][1] as string;

      expect(typeof state).toBe("string");
      expect(state.length).toBeGreaterThan(0);

      expectOAuthStateCookie(response.cookie, state);

      expect(mockPassport.authenticate).toHaveBeenCalledWith("google", {
        scope: ["profile", "email"],
        state,
        session: false,
      });
    });

    it("should use secure OAuth state cookie settings in production", () => {
      mockEnv.NODE_ENV = "production";

      const { req, res, next, response } = createMocks();

      oauthController.google(req, res, next);

      const state = response.cookie.mock.calls[0][1] as string;

      expectOAuthStateCookie(response.cookie, state, true);
    });

    it("should invoke the Passport authentication middleware", () => {
      const passportMiddleware = jest.fn();

      mockPassport.authenticate.mockReturnValue(passportMiddleware as never);

      const { req, res, next } = createMocks();

      oauthController.google(req, res, next);

      expect(passportMiddleware).toHaveBeenCalledWith(req, res, next);
    });

    it("should generate a different state for separate requests", () => {
      const first = createMocks();
      const second = createMocks();

      oauthController.google(first.req, first.res, first.next);
      oauthController.google(second.req, second.res, second.next);

      const firstState = first.response.cookie.mock.calls[0][1];
      const secondState = second.response.cookie.mock.calls[0][1];

      expect(firstState).not.toBe(secondState);
    });
  });

  // ==================================================
  // GOOGLE CALLBACK
  // ==================================================

  describe("googleCallback()", () => {
    it("should complete Google OAuth successfully", async () => {
      const { response } = await invoke(oauthController.googleCallback, {
        user: mockOAuthResult,
      });

      expect(mockOAuthCodeService.createAuthorizationCode).toHaveBeenCalledWith(
        {
          user: mockUser,
          accessToken: ACCESS_TOKEN,
        },
      );

      expectRefreshCookie(response.cookie, REFRESH_TOKEN);

      expect(response.redirect).toHaveBeenCalledTimes(1);

      const redirectUrl = new URL(response.redirect.mock.calls[0][0] as string);

      expect(redirectUrl.origin).toBe("http://localhost:5173");
      expect(redirectUrl.pathname).toBe("/dashboard");

      expect(redirectUrl.searchParams.get("code")).toBe(AUTHORIZATION_CODE);

      expect(redirectUrl.searchParams.has("accessToken")).toBe(false);
      expect(redirectUrl.searchParams.has("refreshToken")).toBe(false);
    });

    it("should use production refresh cookie settings", async () => {
      mockEnv.NODE_ENV = "production";

      const { response } = await invoke(oauthController.googleCallback, {
        user: mockOAuthResult,
      });

      expectRefreshCookie(response.cookie, REFRESH_TOKEN, true);
    });

    it("should reject when OAuth result is missing", async () => {
      const { response, next } = await invoke(oauthController.googleCallback);

      expect(
        mockOAuthCodeService.createAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(response.cookie).not.toHaveBeenCalled();
      expect(response.redirect).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "OAuth authentication result is invalid.",
          statusCode: 401,
        }),
      );
    });

    it("should reject when the OAuth user has no public ID", async () => {
      const { next } = await invoke(oauthController.googleCallback, {
        user: {
          ...mockOAuthResult,
          user: {
            ...mockUser,
            publicId: "",
          },
        },
      });

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should reject when the access token is missing", async () => {
      const { next, response } = await invoke(oauthController.googleCallback, {
        user: {
          ...mockOAuthResult,
          accessToken: "",
        },
      });

      expect(
        mockOAuthCodeService.createAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(response.cookie).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should reject when the refresh token is missing", async () => {
      const { next, response } = await invoke(oauthController.googleCallback, {
        user: {
          ...mockOAuthResult,
          refreshToken: "",
        },
      });

      expect(
        mockOAuthCodeService.createAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(response.cookie).not.toHaveBeenCalled();
      expect(response.redirect).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "OAuth authentication result is invalid.",
          statusCode: 401,
        }),
      );
    });

    it("should forward authorization-code service errors", async () => {
      const error = new AppError("Unable to create authorization code.", 500);

      mockOAuthCodeService.createAuthorizationCode.mockRejectedValue(
        error as never,
      );

      const { next, response } = await invoke(oauthController.googleCallback, {
        user: mockOAuthResult,
      });

      expect(response.cookie).not.toHaveBeenCalled();
      expect(response.redirect).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ==================================================
  // GITHUB
  // ==================================================

  describe("github()", () => {
    it("should generate OAuth state and initiate GitHub authentication", () => {
      const { req, res, next, response } = createMocks();

      oauthController.github(req, res, next);

      expect(response.cookie).toHaveBeenCalledTimes(1);

      const state = response.cookie.mock.calls[0][1] as string;

      expect(typeof state).toBe("string");
      expect(state.length).toBeGreaterThan(0);

      expectOAuthStateCookie(response.cookie, state);

      expect(mockPassport.authenticate).toHaveBeenCalledWith("github", {
        scope: ["user:email"],
        state,
        session: false,
      });
    });

    it("should use secure OAuth state cookie settings in production", () => {
      mockEnv.NODE_ENV = "production";

      const { req, res, next, response } = createMocks();

      oauthController.github(req, res, next);

      const state = response.cookie.mock.calls[0][1] as string;

      expectOAuthStateCookie(response.cookie, state, true);
    });

    it("should invoke the Passport authentication middleware", () => {
      const passportMiddleware = jest.fn();

      mockPassport.authenticate.mockReturnValue(passportMiddleware as never);

      const { req, res, next } = createMocks();

      oauthController.github(req, res, next);

      expect(passportMiddleware).toHaveBeenCalledWith(req, res, next);
    });
  });

  // ==================================================
  // GITHUB CALLBACK
  // ==================================================

  describe("githubCallback()", () => {
    it("should complete GitHub OAuth successfully", async () => {
      const { response } = await invoke(oauthController.githubCallback, {
        user: mockOAuthResult,
      });

      expect(mockOAuthCodeService.createAuthorizationCode).toHaveBeenCalledWith(
        {
          user: mockUser,
          accessToken: ACCESS_TOKEN,
        },
      );

      expectRefreshCookie(response.cookie, REFRESH_TOKEN);

      expect(response.redirect).toHaveBeenCalledTimes(1);

      const redirectUrl = new URL(response.redirect.mock.calls[0][0] as string);

      expect(redirectUrl.origin).toBe("http://localhost:5173");
      expect(redirectUrl.pathname).toBe("/dashboard");
      expect(redirectUrl.searchParams.get("code")).toBe(AUTHORIZATION_CODE);

      expect(redirectUrl.searchParams.has("accessToken")).toBe(false);
      expect(redirectUrl.searchParams.has("refreshToken")).toBe(false);
    });

    it("should reject an invalid OAuth result", async () => {
      const { next, response } = await invoke(oauthController.githubCallback);

      expect(
        mockOAuthCodeService.createAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(response.cookie).not.toHaveBeenCalled();
      expect(response.redirect).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should use production refresh cookie settings", async () => {
      mockEnv.NODE_ENV = "production";

      const { response } = await invoke(oauthController.githubCallback, {
        user: mockOAuthResult,
      });

      expectRefreshCookie(response.cookie, REFRESH_TOKEN, true);
    });

    it("should forward authorization-code service errors", async () => {
      const error = new Error("Authorization code creation failed.");

      mockOAuthCodeService.createAuthorizationCode.mockRejectedValue(
        error as never,
      );

      const { next, response } = await invoke(oauthController.githubCallback, {
        user: mockOAuthResult,
      });

      expect(response.cookie).not.toHaveBeenCalled();
      expect(response.redirect).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  // ==================================================
  // OAUTH STATE VALIDATION
  // ==================================================

  describe("validateState()", () => {
    const getGeneratedState = () => {
      const { req, res, next, response } = createMocks();

      oauthController.google(req, res, next);

      return response.cookie.mock.calls[0][1] as string;
    };

    it("should accept a valid OAuth state", () => {
      const state = getGeneratedState();

      const { req, res, next, response } = createMocks({
        query: {
          state,
        },
        cookies: {
          converge_oauth_state: state,
        },
      });

      oauthController.validateState(req, res, next);

      expectOAuthStateCookieCleared(response.clearCookie);
      expect(next).toHaveBeenCalledWith();
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("should reject a mismatched OAuth state", () => {
      const state = getGeneratedState();

      const { req, res, next, response } = createMocks({
        query: {
          state: `${state}tampered`,
        },
        cookies: {
          converge_oauth_state: state,
        },
      });

      oauthController.validateState(req, res, next);

      expectOAuthStateCookieCleared(response.clearCookie);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Invalid or expired OAuth state.",
          statusCode: 401,
        }),
      );
    });

    it("should reject when the received state is missing", () => {
      const state = getGeneratedState();

      const { req, res, next } = createMocks({
        cookies: {
          converge_oauth_state: state,
        },
      });

      oauthController.validateState(req, res, next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should reject when the stored state cookie is missing", () => {
      const state = getGeneratedState();

      const { req, res, next } = createMocks({
        query: {
          state,
        },
      });

      oauthController.validateState(req, res, next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should reject an empty received state", () => {
      const state = getGeneratedState();

      const { req, res, next } = createMocks({
        query: {
          state: "",
        },
        cookies: {
          converge_oauth_state: state,
        },
      });

      oauthController.validateState(req, res, next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should reject an empty stored state", () => {
      const state = getGeneratedState();

      const { req, res, next } = createMocks({
        query: {
          state,
        },
        cookies: {
          converge_oauth_state: "",
        },
      });

      oauthController.validateState(req, res, next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should reject non-string state values", () => {
      const state = getGeneratedState();

      const { req, res, next } = createMocks({
        query: {
          state: ["invalid-state"],
        },
        cookies: {
          converge_oauth_state: state,
        },
      });

      oauthController.validateState(req, res, next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });

    it("should clear the state cookie using production settings", () => {
      mockEnv.NODE_ENV = "production";

      const state = getGeneratedState();

      const { req, res, next, response } = createMocks({
        query: {
          state,
        },
        cookies: {
          converge_oauth_state: state,
        },
      });

      oauthController.validateState(req, res, next);

      expectOAuthStateCookieCleared(response.clearCookie, true);
    });

    it("should clear the state cookie even when validation fails", () => {
      const { req, res, next, response } = createMocks({
        query: {
          state: "received",
        },
        cookies: {
          converge_oauth_state: "different",
        },
      });

      oauthController.validateState(req, res, next);

      expect(response.clearCookie).toHaveBeenCalledTimes(1);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 401,
        }),
      );
    });
  });

  // ==================================================
  // AUTHORIZATION CODE EXCHANGE
  // ==================================================

  describe("exchange()", () => {
    const validOptions = {
      origin: "http://localhost:5173",
      body: {
        code: AUTHORIZATION_CODE,
      },
    };

    it("should exchange an authorization code successfully", async () => {
      const { response } = await invoke(oauthController.exchange, validOptions);

      expect(
        mockOAuthCodeService.consumeAuthorizationCode,
      ).toHaveBeenCalledWith(AUTHORIZATION_CODE);

      expect(response.status).toHaveBeenCalledWith(200);

      expect(response.json).toHaveBeenCalledWith({
        success: true,
        message: "OAuth authentication successful.",
        user: mockUser,
        accessToken: ACCESS_TOKEN,
      });
    });

    it("should reject requests without an origin", async () => {
      const { response, next } = await invoke(oauthController.exchange, {
        body: {
          code: AUTHORIZATION_CODE,
        },
      });

      expect(
        mockOAuthCodeService.consumeAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(response.json).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Untrusted request origin.",
          statusCode: 403,
        }),
      );
    });

    it("should reject an untrusted origin", async () => {
      const { next } = await invoke(oauthController.exchange, {
        origin: "https://attacker.example",
        body: {
          code: AUTHORIZATION_CODE,
        },
      });

      expect(
        mockOAuthCodeService.consumeAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
        }),
      );
    });

    it("should reject an origin with a different port", async () => {
      const { next } = await invoke(oauthController.exchange, {
        origin: "http://localhost:5174",
        body: {
          code: AUTHORIZATION_CODE,
        },
      });

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
        }),
      );
    });

    it("should reject when the authorization code is missing", async () => {
      const { next } = await invoke(oauthController.exchange, {
        origin: "http://localhost:5173",
      });

      expect(
        mockOAuthCodeService.consumeAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Authorization code is required.",
          statusCode: 400,
        }),
      );
    });

    it("should reject an empty authorization code", async () => {
      const { next } = await invoke(oauthController.exchange, {
        origin: "http://localhost:5173",
        body: {
          code: "",
        },
      });

      expect(
        mockOAuthCodeService.consumeAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
        }),
      );
    });

    it("should reject a whitespace-only authorization code", async () => {
      const { next } = await invoke(oauthController.exchange, {
        origin: "http://localhost:5173",
        body: {
          code: "   ",
        },
      });

      expect(
        mockOAuthCodeService.consumeAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
        }),
      );
    });

    it("should reject a non-string authorization code", async () => {
      const { next } = await invoke(oauthController.exchange, {
        origin: "http://localhost:5173",
        body: {
          code: 12345,
        },
      });

      expect(
        mockOAuthCodeService.consumeAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 400,
        }),
      );
    });

    it("should forward authorization-code consumption errors", async () => {
      const error = new AppError("Invalid or expired authorization code.", 401);

      mockOAuthCodeService.consumeAuthorizationCode.mockRejectedValue(
        error as never,
      );

      const { response, next } = await invoke(
        oauthController.exchange,
        validOptions,
      );

      expect(response.json).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(error);
    });

    it("should not expose the refresh token in the exchange response", async () => {
      const { response } = await invoke(oauthController.exchange, validOptions);

      const responseBody = response.json.mock.calls[0][0] as Record<
        string,
        unknown
      >;

      expect(responseBody).not.toHaveProperty("refreshToken");
    });

    it("should not consume an authorization code from an untrusted origin", async () => {
      const { next } = await invoke(oauthController.exchange, {
        origin: "https://untrusted.example",
        body: {
          code: AUTHORIZATION_CODE,
        },
      });

      expect(
        mockOAuthCodeService.consumeAuthorizationCode,
      ).not.toHaveBeenCalled();

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
        }),
      );
    });
  });
});

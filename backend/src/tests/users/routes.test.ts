import { beforeAll, describe, expect, it, jest } from "@jest/globals";
import type { RequestHandler } from "express";

// =============================================
// Controller mocks
// =============================================

const mockUserController = {
  register: jest.fn(),
  login: jest.fn(),
  profile: jest.fn(),
  updateProfile: jest.fn(),
  updateHandle: jest.fn(),
  otp: jest.fn(),
  verifyOtp: jest.fn(),
  refresh: jest.fn(),
  logout: jest.fn(),
};

const mockOAuthController = {
  google: jest.fn(),
  googleCallback: jest.fn(),
  github: jest.fn(),
  githubCallback: jest.fn(),
  validateState: jest.fn(),
  exchange: jest.fn(),
};

// =============================================
// Middleware mocks
// =============================================

const mockAuthentication = jest.fn();

const mockRegisterSchema = {};
const mockLoginSchema = {};
const mockUpdateProfileSchema = {};
const mockConfirmEmailVerificationSchema = {};

const mockRegisterValidation = jest.fn();
const mockLoginValidation = jest.fn();
const mockUpdateProfileValidation = jest.fn();
const mockEmailVerificationValidation = jest.fn();

const mockValidate = jest.fn((schema: unknown) => {
  if (schema === mockRegisterSchema) {
    return mockRegisterValidation;
  }

  if (schema === mockLoginSchema) {
    return mockLoginValidation;
  }

  if (schema === mockUpdateProfileSchema) {
    return mockUpdateProfileValidation;
  }

  if (schema === mockConfirmEmailVerificationSchema) {
    return mockEmailVerificationValidation;
  }

  throw new Error("Unexpected validation schema.");
});

// =============================================
// Passport mocks
// =============================================

const mockGooglePassportHandler = jest.fn();
const mockGithubPassportHandler = jest.fn();

const passportConfigurations: Array<{
  provider: string;
  options?: { session: boolean };
}> = [];

const mockPassportAuthenticate = jest.fn(
  (provider: string, options?: { session: boolean }) => {
    passportConfigurations.push({
      provider,
      options,
    });

    if (provider === "google") {
      return mockGooglePassportHandler;
    }

    if (provider === "github") {
      return mockGithubPassportHandler;
    }

    throw new Error(`Unexpected OAuth provider: ${provider}`);
  },
);

// =============================================
// ESM mocks
// =============================================

jest.unstable_mockModule("@controllers/users/index.controller.js", () => ({
  default: mockUserController,
}));

jest.unstable_mockModule("@controllers/users/oauth.controller.js", () => ({
  default: mockOAuthController,
}));

jest.unstable_mockModule("@middlewares/users.middleware.js", () => ({
  default: mockAuthentication,
}));

jest.unstable_mockModule("@middlewares/validate.middleware.js", () => ({
  default: mockValidate,
}));

jest.unstable_mockModule("@validators/user.validator.js", () => ({
  registerSchema: mockRegisterSchema,
  loginSchema: mockLoginSchema,
  updateProfileSchema: mockUpdateProfileSchema,
}));

jest.unstable_mockModule("@validators/authentication.validator.js", () => ({
  confirmEmailVerificationSchema: mockConfirmEmailVerificationSchema,
}));

jest.unstable_mockModule("passport", () => ({
  default: {
    authenticate: mockPassportAuthenticate,
  },
}));

// =============================================
// Router imports
// =============================================

let userRouter: (typeof import("../../routes/users/index.route.js"))["router"];

let oauthRouter: (typeof import("../../routes/users/auth/index.route.js"))["router"];

beforeAll(async () => {
  const userModule = await import("../../routes/users/index.route.js");

  const oauthModule = await import("../../routes/users/auth/index.route.js");

  userRouter = userModule.router;
  oauthRouter = oauthModule.router;
});

// =============================================
// Helpers
// =============================================

const getRoute = (router: typeof userRouter, method: string, path: string) => {
  return router.stack.find((layer) => {
    const route = layer.route;

    if (!route || route.path !== path) {
      return false;
    }

    return route.stack.some((handler) => handler.method === method);
  })?.route;
};

const getHandlers = (
  router: typeof userRouter,
  method: string,
  path: string,
): RequestHandler[] => {
  const route = getRoute(router, method, path);

  if (!route) {
    throw new Error(`Route not found: ${method.toUpperCase()} ${path}`);
  }

  return route.stack.map((layer) => layer.handle);
};

// =============================================
// User Router
// =============================================

describe("User Routes", () => {
  describe("Router exports", () => {
    it("should export an Express router", () => {
      expect(userRouter).toBeDefined();
      expect(typeof userRouter.use).toBe("function");
    });

    it("should mount the OAuth router", () => {
      const mountedLayer = userRouter.stack.find(
        (layer) => layer.handle === oauthRouter,
      );

      expect(mountedLayer).toBeDefined();
    });
  });

  // ---------------------------------------------
  // Registration routes
  // ---------------------------------------------

  describe("Registration routes", () => {
    it("should register POST /register with validation before the controller", () => {
      const handlers = getHandlers(userRouter, "post", "/register");

      expect(handlers).toEqual([
        mockRegisterValidation,
        mockUserController.register,
      ]);
    });

    it("should register POST /login with validation before the controller", () => {
      const handlers = getHandlers(userRouter, "post", "/login");

      expect(handlers).toEqual([mockLoginValidation, mockUserController.login]);
    });
  });

  // ---------------------------------------------
  // Authenticated user routes
  // ---------------------------------------------

  describe("Authenticated user routes", () => {
    it("should register GET /me with authentication", () => {
      const handlers = getHandlers(userRouter, "get", "/me");

      expect(handlers).toEqual([
        mockAuthentication,
        mockUserController.profile,
      ]);
    });

    it("should register PATCH /me with authentication and validation", () => {
      const handlers = getHandlers(userRouter, "patch", "/me");

      expect(handlers).toEqual([
        mockAuthentication,
        mockUpdateProfileValidation,
        mockUserController.updateProfile,
      ]);
    });

    it("should register PUT /handle with authentication", () => {
      const handlers = getHandlers(userRouter, "put", "/handle");

      expect(handlers).toEqual([
        mockAuthentication,
        mockUserController.updateHandle,
      ]);
    });
  });

  // ---------------------------------------------
  // Email verification routes
  // ---------------------------------------------

  describe("Email verification routes", () => {
    it("should register POST /email/verification/send with authentication", () => {
      const handlers = getHandlers(
        userRouter,
        "post",
        "/email/verification/send",
      );

      expect(handlers).toEqual([mockAuthentication, mockUserController.otp]);
    });

    it("should register POST /email/verification/confirm with authentication and validation", () => {
      const handlers = getHandlers(
        userRouter,
        "post",
        "/email/verification/confirm",
      );

      expect(handlers).toEqual([
        mockAuthentication,
        mockEmailVerificationValidation,
        mockUserController.verifyOtp,
      ]);
    });
  });

  // ---------------------------------------------
  // Session management routes
  // ---------------------------------------------

  describe("Session management routes", () => {
    it("should register POST /refresh as a public route", () => {
      const handlers = getHandlers(userRouter, "post", "/refresh");

      expect(handlers).toEqual([mockUserController.refresh]);
    });

    it("should register POST /logout with authentication", () => {
      const handlers = getHandlers(userRouter, "post", "/logout");

      expect(handlers).toEqual([mockAuthentication, mockUserController.logout]);
    });
  });

  // ---------------------------------------------
  // Invalid routes
  // ---------------------------------------------

  describe("Invalid routes", () => {
    it("should not register GET /register", () => {
      expect(getRoute(userRouter, "get", "/register")).toBeUndefined();
    });

    it("should not register POST /me", () => {
      expect(getRoute(userRouter, "post", "/me")).toBeUndefined();
    });

    it("should not register DELETE /me", () => {
      expect(getRoute(userRouter, "delete", "/me")).toBeUndefined();
    });
  });
});

// =============================================
// OAuth Router
// =============================================

describe("OAuth Routes", () => {
  // ---------------------------------------------
  // Google OAuth
  // ---------------------------------------------

  describe("Google OAuth", () => {
    it("should register GET /google with the Google controller", () => {
      const handlers = getHandlers(oauthRouter, "get", "/google");

      expect(handlers).toEqual([mockOAuthController.google]);
    });

    it("should register the Google callback in the correct middleware order", () => {
      const handlers = getHandlers(oauthRouter, "get", "/google/callback");

      expect(handlers).toEqual([
        mockOAuthController.validateState,
        mockGooglePassportHandler,
        mockOAuthController.googleCallback,
      ]);
    });

    it("should configure Google Passport authentication without sessions", () => {
      expect(passportConfigurations).toContainEqual({
        provider: "google",
        options: { session: false },
      });
    });
  });

  // ---------------------------------------------
  // GitHub OAuth
  // ---------------------------------------------

  describe("GitHub OAuth", () => {
    it("should register GET /github with the GitHub controller", () => {
      const handlers = getHandlers(oauthRouter, "get", "/github");

      expect(handlers).toEqual([mockOAuthController.github]);
    });

    it("should register the GitHub callback in the correct middleware order", () => {
      const handlers = getHandlers(oauthRouter, "get", "/github/callback");

      expect(handlers).toEqual([
        mockOAuthController.validateState,
        mockGithubPassportHandler,
        mockOAuthController.githubCallback,
      ]);
    });

    it("should configure GitHub Passport authentication without sessions", () => {
      expect(passportConfigurations).toContainEqual({
        provider: "github",
        options: { session: false },
      });
    });
  });

  // ---------------------------------------------
  // Authorization code exchange
  // ---------------------------------------------

  describe("Authorization code exchange", () => {
    it("should register POST /exchange with the exchange controller", () => {
      const handlers = getHandlers(oauthRouter, "post", "/exchange");

      expect(handlers).toEqual([mockOAuthController.exchange]);
    });
  });

  // ---------------------------------------------
  // Invalid routes
  // ---------------------------------------------

  describe("Invalid routes", () => {
    it("should not register POST /google", () => {
      expect(getRoute(oauthRouter, "post", "/google")).toBeUndefined();
    });

    it("should not register POST /github", () => {
      expect(getRoute(oauthRouter, "post", "/github")).toBeUndefined();
    });

    it("should not register GET /exchange", () => {
      expect(getRoute(oauthRouter, "get", "/exchange")).toBeUndefined();
    });
  });
});

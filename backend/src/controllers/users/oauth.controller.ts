import crypto from "node:crypto";
import type { Request, RequestHandler } from "express";
import passport from "passport";

import env from "@configs/env.config.js";
import OAuthCodeService from "@services/users/oauth-code.service.js";
import type { GlobalPayload } from "@services/users/index.service.js";
import { asyncHandler, AppError } from "@utils/general.util.js";

// Cookie configuration
const REFRESH_COOKIE = "converge_cookie";
const OAUTH_STATE_COOKIE = "converge_oauth_state";

const getRefreshCookieOptions = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: (env.NODE_ENV === "production" ? "none" : "lax") as "none" | "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: "/",
});

const setRefreshCookie = (
  res: Parameters<RequestHandler>[1],
  token: string,
) => {
  res.cookie(REFRESH_COOKIE, token, getRefreshCookieOptions());
};

const getOAuthStateCookieOptions = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 10 * 60 * 1000,
  path: "/api/v1/users/auth",
});

const clearOAuthStateCookie = (res: Parameters<RequestHandler>[1]) => {
  res.clearCookie(OAUTH_STATE_COOKIE, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/v1/users/auth",
  });
};

// OAuth helpers
const generateOAuthState = (): string =>
  crypto.randomBytes(32).toString("base64url");

const isValidOAuthState = (
  receivedState: unknown,
  storedState: unknown,
): boolean => {
  if (
    typeof receivedState !== "string" ||
    typeof storedState !== "string" ||
    !receivedState ||
    !storedState
  ) {
    return false;
  }

  const receivedBuffer = Buffer.from(receivedState);
  const storedBuffer = Buffer.from(storedState);

  return (
    receivedBuffer.length === storedBuffer.length &&
    crypto.timingSafeEqual(receivedBuffer, storedBuffer)
  );
};

const getFrontendRedirectUrl = (path: string): URL =>
  new URL(path, env.CORS_ORIGIN);

const getAuthenticatedOAuthResult = (req: Request): GlobalPayload => {
  const result = req.user as unknown as GlobalPayload | undefined;

  if (
    !result ||
    !result.user?.publicId ||
    !result.accessToken ||
    !result.refreshToken
  ) {
    throw new AppError("OAuth authentication result is invalid.", 401);
  }

  return result;
};

class OAuthController {
  // GOOGLE OAUTH
  google: RequestHandler = (req, res, next) => {
    const state = generateOAuthState();

    res.cookie(OAUTH_STATE_COOKIE, state, getOAuthStateCookieOptions());

    passport.authenticate("google", {
      scope: ["profile", "email"],
      state,
      session: false,
    })(req, res, next);
  };

  googleCallback: RequestHandler = asyncHandler(async (req, res) => {
    const result = getAuthenticatedOAuthResult(req);

    const authorizationCode = await OAuthCodeService.createAuthorizationCode({
      user: result.user,
      accessToken: result.accessToken!,
    });

    setRefreshCookie(res, result.refreshToken!);

    const redirectUrl = getFrontendRedirectUrl("/dashboard");
    redirectUrl.searchParams.set("code", authorizationCode);

    res.redirect(redirectUrl.toString());
  });

  // GITHUB OAUTH
  github: RequestHandler = (req, res, next) => {
    const state = generateOAuthState();

    res.cookie(OAUTH_STATE_COOKIE, state, getOAuthStateCookieOptions());

    passport.authenticate("github", {
      scope: ["user:email"],
      state,
      session: false,
    })(req, res, next);
  };

  githubCallback: RequestHandler = asyncHandler(async (req, res) => {
    const result = getAuthenticatedOAuthResult(req);

    const authorizationCode = await OAuthCodeService.createAuthorizationCode({
      user: result.user,
      accessToken: result.accessToken!,
    });

    setRefreshCookie(res, result.refreshToken!);

    const redirectUrl = getFrontendRedirectUrl("/dashboard");
    redirectUrl.searchParams.set("code", authorizationCode);

    res.redirect(redirectUrl.toString());
  });

  // OAUTH STATE VALIDATION
  validateState: RequestHandler = (req, res, next) => {
    const receivedState = req.query["state"];
    const storedState = req.cookies?.[OAUTH_STATE_COOKIE];

    clearOAuthStateCookie(res);

    if (!isValidOAuthState(receivedState, storedState)) {
      return next(new AppError("Invalid or expired OAuth state.", 401));
    }

    next();
  };

  // AUTHORIZATION CODE EXCHANGE
  exchange: RequestHandler = asyncHandler(async (req, res) => {
    const requestOrigin = req.get("origin");
    const trustedOrigin = new URL(env.CORS_ORIGIN).origin;

    if (!requestOrigin || requestOrigin !== trustedOrigin) {
      throw new AppError("Untrusted request origin.", 403);
    }

    const { code } = req.body as { code?: unknown };

    if (typeof code !== "string" || !code.trim()) {
      throw new AppError("Authorization code is required.", 400);
    }

    const result = await OAuthCodeService.consumeAuthorizationCode(code);

    res.status(200).json({
      success: true,
      message: "OAuth authentication successful.",
      user: result.user,
      accessToken: result.accessToken,
    });
  });
}

export default new OAuthController();

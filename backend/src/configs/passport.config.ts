import passport from "passport";
import type { VerifyCallback } from "passport-google-oauth20";

import {
  Strategy as GoogleStrategy,
  type StrategyOptions as GoogleStrategyOptions,
  type Profile as GoogleProfile,
} from "passport-google-oauth20";

import {
  Strategy as GithubStrategy,
  type StrategyOptions as GithubStrategyOptions,
  type Profile as GithubProfile,
} from "passport-github2";

import env from "./env.config.js";

import UserService, {
  type OAuthPayload,
} from "@services/users/index.service.js";

// GOOGLE OAUTH OPTIONS
const googleOptions: GoogleStrategyOptions = {
  clientID: env.GOOGLE_CLIENT_ID,
  clientSecret: env.GOOGLE_CLIENT_SECRET,
  callbackURL: env.GOOGLE_CALLBACK_URL,
  passReqToCallback: false,
};

// GITHUB OAUTH OPTIONS
const githubOptions: GithubStrategyOptions = {
  clientID: env.GITHUB_CLIENT_ID,
  clientSecret: env.GITHUB_CLIENT_SECRET,
  callbackURL: env.GITHUB_CALLBACK_URL,
  passReqToCallback: false,
  scope: ["user:email"],
};

// GITHUB EMAIL RESPONSE
interface GithubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
  visibility: string | null;
}

// GOOGLE OAUTH STRATEGY
passport.use(
  new GoogleStrategy(
    googleOptions,
    async (
      _accessToken: string,
      _refreshToken: string,
      profile: GoogleProfile,
      done: VerifyCallback,
    ) => {
      try {
        if (!profile?.id) {
          return done(new Error("Invalid Google OAuth profile."));
        }

        const googleData = profile._json as Record<string, unknown>;

        const emailVerified = googleData["email_verified"] === true;

        const email = profile.emails?.find((item) => item.value)?.value ?? null;

        const oauthPayload: OAuthPayload = {
          provider: "google",
          providerUserId: profile.id,
          email,
          emailVerified,
          username: profile.displayName || null,
          providerUsername: null,
          profilePicUrl: profile.photos?.[0]?.value ?? null,
        };

        const result = await UserService.authenticateOAuth(oauthPayload);

        return done(null, result as unknown as Express.User);
      } catch (error) {
        return done(
          error instanceof Error
            ? error
            : new Error("Google authentication failed."),
        );
      }
    },
  ),
);

// GITHUB OAUTH STRATEGY
passport.use(
  new GithubStrategy(
    githubOptions,
    async (
      accessToken: string,
      _refreshToken: string,
      profile: GithubProfile,
      done: VerifyCallback,
    ) => {
      try {
        if (!profile?.id) {
          return done(new Error("Invalid GitHub OAuth profile."));
        }

        const response = await fetch("https://api.github.com/user/emails", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
          },
        });

        if (!response.ok) {
          throw new Error(
            "Unable to retrieve verified GitHub email information.",
          );
        }

        const githubEmails = (await response.json()) as GithubEmail[];

        const primaryEmail = githubEmails.find(
          (item) => item.primary && item.verified,
        );

        const email = primaryEmail?.email ?? null;

        const oauthPayload: OAuthPayload = {
          provider: "github",
          providerUserId: profile.id,
          email,
          emailVerified: Boolean(primaryEmail),
          username: profile.displayName || profile.username || null,
          providerUsername: profile.username || null,
          profilePicUrl: profile.photos?.[0]?.value ?? null,
        };

        const result = await UserService.authenticateOAuth(oauthPayload);

        return done(null, result as unknown as Express.User);
      } catch (error) {
        return done(
          error instanceof Error
            ? error
            : new Error("GitHub authentication failed."),
        );
      }
    },
  ),
);

export default passport;

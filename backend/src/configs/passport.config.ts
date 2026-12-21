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

// GOOGLE OAUTH STRATEGY
passport.use(
  new GoogleStrategy(
    googleOptions,
    (
      _accessToken: string,
      _refreshToken: string,
      profile: GoogleProfile,
      done: VerifyCallback,
    ) => {
      try {
        if (!profile) {
          return done(new Error("Invalid Google OAuth profile."));
        }

        return done(null, profile as unknown as Express.User);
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
    (
      _accessToken: string,
      _refreshToken: string,
      profile: GithubProfile,
      done: VerifyCallback,
    ) => {
      try {
        if (!profile) {
          return done(new Error("Invalid GitHub OAuth profile."));
        }

        return done(null, profile as unknown as Express.User);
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

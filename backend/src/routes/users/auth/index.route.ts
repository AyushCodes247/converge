import { Router } from "express";
import passport from "passport";
import OAuthController from "@controllers/users/oauth.controller.js";

export const router: Router = Router();

// ==========================================
// Gmail Authentication Routes
// ==========================================
router.get("/google", OAuthController.google);

router.get(
  "/google/callback",
  OAuthController.validateState,
  passport.authenticate("google", { session: false }),
  OAuthController.googleCallback,
);

// ==========================================
// Github Authentication Routes
// ==========================================
router.get("/github", OAuthController.github);

router.get(
  "/github/callback",
  OAuthController.validateState,
  passport.authenticate("github", { session: false }),
  OAuthController.githubCallback,
);

// Authorization code exchange
router.post("/exchange", OAuthController.exchange);

import { Router } from "express";

import UserController from "@controllers/users/index.controller.js";

import authentication from "@middlewares/users.middleware.js";
import validate from "@middlewares/validate.middleware.js";

import {
  registerSchema,
  loginSchema,
  updateProfileSchema,
} from "@validators/user.validator.js";

import { confirmEmailVerificationSchema } from "@validators/authentication.validator.js";

import { router as oauthRouter } from "./auth/index.route.js";

export const router: Router = Router();

// ==========================================
// Public Authentication Routes
// ==========================================

router.post("/register", validate(registerSchema), UserController.register);

router.post("/login", validate(loginSchema), UserController.login);

// ==========================================
// Authenticated User Routes
// ==========================================

router.get("/me", authentication, UserController.profile);

router.patch(
  "/me",
  authentication,
  validate(updateProfileSchema),
  UserController.updateProfile,
);

router.put("/handle", authentication, UserController.updateHandle);

// ==========================================
// Email Verification Routes
// ==========================================

router.post("/email/verification/send", authentication, UserController.otp);

router.post(
  "/email/verification/confirm",
  authentication,
  validate(confirmEmailVerificationSchema),
  UserController.verifyOtp,
);

// ==========================================
// Session Management Routes
// ==========================================

router.post("/refresh", UserController.refresh);

router.post("/logout", authentication, UserController.logout);


// ==========================================
// OAUTH (GMAIL + GITHUB) Management Routes
// ==========================================
router.use("/auth", oauthRouter);
export default router;

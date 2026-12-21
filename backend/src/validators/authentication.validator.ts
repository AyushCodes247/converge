import { z } from "zod";

const emailValidator = z
  .string()
  .trim()
  .email("Please provide a valid email address")
  .max(254, "Email cannot exceed 254 characters")
  .transform((value) => value.toLowerCase());

const passwordValidator = z
  .string()
  .min(8, "Password must contain at least 8 characters")
  .max(128, "Password cannot exceed 128 characters")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(
    /[^A-Za-z0-9\s]/,
    "Password must contain at least one special character",
  )
  .regex(/^\S+$/, "Password cannot contain whitespace");

const tokenValidator = z
  .string()
  .trim()
  .min(1, "Token is required");

const refreshTokenValidator = z
  .string()
  .min(1, "Refresh token is required");

const passwordConfirmationValidator = z
  .string()
  .min(1, "Password confirmation is required");

export const refreshTokenSchema = z.object({
  body: z
    .object({
      refreshToken: refreshTokenValidator,
    })
    .strict(),
});

export const logoutSchema = z.object({
  body: z
    .object({
      refreshToken: refreshTokenValidator.optional(),
    })
    .strict(),
});

export const sendEmailVerificationSchema = z.object({
  body: z
    .object({
      email: emailValidator.optional(),
    })
    .strict(),
});

export const confirmEmailVerificationSchema = z.object({
  body: z
    .object({
      otp : z.string().min(1)
    })
    .strict(),
});

export const forgotPasswordSchema = z.object({
  body: z
    .object({
      email: emailValidator,
    })
    .strict(),
});

export const resetPasswordSchema = z.object({
  body: z
    .object({
      token: tokenValidator,
      newPassword: passwordValidator,
      confirmPassword: passwordConfirmationValidator,
    })
    .strict()
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: "Passwords do not match",
      path: ["confirmPassword"],
    }),
});

export const changePasswordSchema = z.object({
  body: z
    .object({
      currentPassword: z
        .string()
        .min(1, "Current password is required")
        .max(128, "Current password cannot exceed 128 characters"),
      newPassword: passwordValidator,
      confirmPassword: passwordConfirmationValidator,
    })
    .strict()
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: "Passwords do not match",
      path: ["confirmPassword"],
    })
    .refine((data) => data.currentPassword !== data.newPassword, {
      message: "New password must be different from current password",
      path: ["newPassword"],
    }),
});

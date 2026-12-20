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

const usernameValidator = z
  .string()
  .trim()
  .min(3, "Username must contain at least 3 characters")
  .max(30, "Username cannot exceed 30 characters");

const userHandleValidator = z
  .string()
  .trim()
  .transform((value) => value.replace(/^@/, "").toLowerCase())
  .pipe(
    z
      .string()
      .min(3, "User handle must contain at least 3 characters")
      .max(30, "User handle cannot exceed 30 characters")
      .regex(
        /^[a-z0-9]+(?:_[a-z0-9]+)*$/,
        "User handle can contain only lowercase letters, numbers, and single underscores.",
      ),
  );

const loginPasswordValidator = z
  .string()
  .min(1, "Password is required")
  .max(128, "Password cannot exceed 128 characters");

export const registerSchema = z.object({
  body: z
    .object({
      email: emailValidator,
      password: passwordValidator,
      username: usernameValidator,
      userHandle: userHandleValidator,
    })
    .strict(),
});

export const loginSchema = z.object({
  body: z
    .object({
      email: emailValidator,
      password: loginPasswordValidator,
    })
    .strict(),
});

export const updateProfileSchema = z.object({
  body: z
    .object({
      username: usernameValidator.optional(),
      userHandle: userHandleValidator.optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one profile field must be provided.",
    }),
});

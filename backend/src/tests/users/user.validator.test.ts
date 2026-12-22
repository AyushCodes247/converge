import { describe, expect, it } from "@jest/globals";

import {
  registerSchema,
  loginSchema,
  updateProfileSchema,
} from "../../validators/user.validator";

const validRegistration = {
  email: "user@example.com",
  password: "StrongPass1!",
  username: "John Doe",
  userHandle: "john_doe",
};

describe("User Validators", () => {
  // ---------------------------------------------
  // Registration Schema
  // ---------------------------------------------

  describe("registerSchema", () => {
    it("should accept valid registration data", () => {
      const result = registerSchema.safeParse({
        body: validRegistration,
      });

      expect(result.success).toBe(true);
    });

    it("should trim and lowercase the email", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          email: "  USER@EXAMPLE.COM  ",
        },
      });

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data.body.email).toBe("user@example.com");
      }
    });

    it("should trim the username", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          username: "  John Doe  ",
        },
      });

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data.body.username).toBe("John Doe");
      }
    });

    it("should trim, remove the leading @, and lowercase the user handle", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: "  @John_Doe  ",
        },
      });

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data.body.userHandle).toBe("john_doe");
      }
    });

    // Email validation

    it("should reject an invalid email address", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          email: "invalid-email",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject an empty email", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          email: "",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject an email exceeding 254 characters", () => {
      const email = `${"a".repeat(246)}@example.com`;

      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          email,
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a non-string email", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          email: 123,
        },
      });

      expect(result.success).toBe(false);
    });

    // Password validation

    it("should accept a password satisfying all requirements", () => {
      const result = registerSchema.safeParse({
        body: validRegistration,
      });

      expect(result.success).toBe(true);
    });

    it("should reject a password shorter than 8 characters", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: "Ab1!",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a password longer than 128 characters", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: `Aa1!${"a".repeat(125)}`,
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a password without a lowercase letter", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: "STRONGPASS1!",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a password without an uppercase letter", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: "strongpass1!",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a password without a number", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: "StrongPass!",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a password without a special character", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: "StrongPass123",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a password containing whitespace", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: "Strong Pass1!",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a password containing only whitespace", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: "        ",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a non-string password", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          password: 12345678,
        },
      });

      expect(result.success).toBe(false);
    });

    // Username validation

    it("should reject a username shorter than 3 characters", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          username: "ab",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a username longer than 30 characters", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          username: "a".repeat(31),
        },
      });

      expect(result.success).toBe(false);
    });

    it("should accept a username with exactly 3 characters", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          username: "abc",
        },
      });

      expect(result.success).toBe(true);
    });

    it("should accept a username with exactly 30 characters", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          username: "a".repeat(30),
        },
      });

      expect(result.success).toBe(true);
    });

    it("should reject a non-string username", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          username: 123,
        },
      });

      expect(result.success).toBe(false);
    });

    // User handle validation

    it("should reject a user handle shorter than 3 characters", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: "ab",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a user handle longer than 30 characters", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: "a".repeat(31),
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject consecutive underscores", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: "john__doe",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject leading underscores", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: "_johndoe",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject trailing underscores", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: "johndoe_",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject special characters in the user handle", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: "john-doe",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject spaces in the user handle", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: "john doe",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a non-string user handle", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          userHandle: 123,
        },
      });

      expect(result.success).toBe(false);
    });

    // Object validation

    it("should reject registration data with missing fields", () => {
      const result = registerSchema.safeParse({
        body: {
          email: "user@example.com",
          password: "StrongPass1!",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject unknown registration fields", () => {
      const result = registerSchema.safeParse({
        body: {
          ...validRegistration,
          role: "admin",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a missing body", () => {
      const result = registerSchema.safeParse({});

      expect(result.success).toBe(false);
    });

    it("should reject a non-object body", () => {
      const result = registerSchema.safeParse({
        body: "invalid",
      });

      expect(result.success).toBe(false);
    });
  });

  // ---------------------------------------------
  // Login Schema
  // ---------------------------------------------

  describe("loginSchema", () => {
    it("should accept valid login data", () => {
      const result = loginSchema.safeParse({
        body: {
          email: "user@example.com",
          password: "anything",
        },
      });

      expect(result.success).toBe(true);
    });

    it("should normalize the login email", () => {
      const result = loginSchema.safeParse({
        body: {
          email: "  USER@EXAMPLE.COM  ",
          password: "anything",
        },
      });

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data.body.email).toBe("user@example.com");
      }
    });

    it("should reject an invalid login email", () => {
      const result = loginSchema.safeParse({
        body: {
          email: "invalid-email",
          password: "anything",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject an empty login password", () => {
      const result = loginSchema.safeParse({
        body: {
          email: "user@example.com",
          password: "",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a login password longer than 128 characters", () => {
      const result = loginSchema.safeParse({
        body: {
          email: "user@example.com",
          password: "a".repeat(129),
        },
      });

      expect(result.success).toBe(false);
    });

    it("should accept a login password without registration complexity requirements", () => {
      const result = loginSchema.safeParse({
        body: {
          email: "user@example.com",
          password: "simple",
        },
      });

      expect(result.success).toBe(true);
    });

    it("should reject a missing login password", () => {
      const result = loginSchema.safeParse({
        body: {
          email: "user@example.com",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject unknown login fields", () => {
      const result = loginSchema.safeParse({
        body: {
          email: "user@example.com",
          password: "anything",
          role: "admin",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a missing login body", () => {
      const result = loginSchema.safeParse({});

      expect(result.success).toBe(false);
    });
  });

  // ---------------------------------------------
  // Update Profile Schema
  // ---------------------------------------------

  describe("updateProfileSchema", () => {
    it("should accept a valid username update", () => {
      const result = updateProfileSchema.safeParse({
        body: {
          username: "Updated Name",
        },
      });

      expect(result.success).toBe(true);
    });

    it("should accept a valid user handle update", () => {
      const result = updateProfileSchema.safeParse({
        body: {
          userHandle: "@updated_handle",
        },
      });

      expect(result.success).toBe(true);

      if (result.success) {
        expect(result.data.body.userHandle).toBe("updated_handle");
      }
    });

    it("should accept both profile fields together", () => {
      const result = updateProfileSchema.safeParse({
        body: {
          username: "Updated Name",
          userHandle: "updated_handle",
        },
      });

      expect(result.success).toBe(true);
    });

    it("should reject an empty profile update", () => {
      const result = updateProfileSchema.safeParse({
        body: {},
      });

      expect(result.success).toBe(false);
    });

    it("should reject a username shorter than 3 characters", () => {
      const result = updateProfileSchema.safeParse({
        body: {
          username: "ab",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a username longer than 30 characters", () => {
      const result = updateProfileSchema.safeParse({
        body: {
          username: "a".repeat(31),
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject an invalid user handle", () => {
      const result = updateProfileSchema.safeParse({
        body: {
          userHandle: "invalid__handle",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject unknown profile fields", () => {
      const result = updateProfileSchema.safeParse({
        body: {
          username: "Updated Name",
          email: "new@example.com",
        },
      });

      expect(result.success).toBe(false);
    });

    it("should reject a missing profile body", () => {
      const result = updateProfileSchema.safeParse({});

      expect(result.success).toBe(false);
    });

    it("should reject a non-object profile body", () => {
      const result = updateProfileSchema.safeParse({
        body: "invalid",
      });

      expect(result.success).toBe(false);
    });
  });
});

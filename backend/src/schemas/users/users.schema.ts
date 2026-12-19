import {
  pgTable,
  bigint,
  uuid,
  varchar,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const usersTable = pgTable("users", {
  id: bigint("id", { mode: "bigint" }).generatedAlwaysAsIdentity().primaryKey(),

  publicId: uuid("public_id").notNull().defaultRandom().unique(),

  username: varchar("username", { length: 255 }).notNull(),

  email: varchar("email", { length: 255 }).notNull().unique(),

  passwordHash: text("password_hash"),

  userHandle: varchar("user_handle", { length: 255 }).notNull().unique(),

  profilePicUrl: text("profile_pic_url"),

  avatarUrl: text("avatar_url"),

  emailVerifiedAt: timestamp("email_verified_at", {
    withTimezone: true,
    mode: "date",
  }),

  lastLoginAt: timestamp("last_login_at", {
    withTimezone: true,
    mode: "date",
  }),

  passwordUpdatedAt: timestamp("password_updated_at", {
    withTimezone: true,
    mode: "date",
  }),

  userHandleChangedAt: timestamp("user_handle_changed_at", {
    withTimezone: true,
    mode: "date",
  }),

  createdAt: timestamp("created_at", {
    withTimezone: true,
    mode: "date",
  })
    .notNull()
    .defaultNow(),

  updatedAt: timestamp("updated_at", {
    withTimezone: true,
    mode: "date",
  })
    .notNull()
    .defaultNow(),

  deletedAt: timestamp("deleted_at", {
    withTimezone: true,
    mode: "date",
  }),
});

import {
  pgTable,
  bigint,
  uuid,
  varchar,
  timestamp,
  unique,
  index,
  check,
} from "drizzle-orm/pg-core";

import { sql } from "drizzle-orm";

import { usersTable } from "./users.schema.js";

export const userAuthIdentitiesTable = pgTable(
  "user_auth_identities",
  {
    id: bigint("id", { mode: "bigint" })
      .generatedAlwaysAsIdentity()
      .primaryKey(),

    userPublicId: uuid("user_public_id")
      .notNull()
      .references(() => usersTable.publicId, {
        onDelete: "restrict",
      }),

    provider: varchar("provider", { length: 50 }).notNull(),

    providerUserId: varchar("provider_user_id", {
      length: 255,
    }).notNull(),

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
  },
  (table) => [
    unique("uq_provider_identity").on(table.provider, table.providerUserId),

    check("chk_auth_provider", sql`${table.provider} IN ('google', 'github')`),

    index("idx_user_auth_identities_user_created").on(
      table.userPublicId,
      table.createdAt.desc(),
    ),
  ],
);

import { defineConfig } from "drizzle-kit";
import env from "./src/configs/env.config";

export default defineConfig({
  dialect: "postgresql",
  out: "./drizzle",
  schema: "./src/schemas/*",
  dbCredentials: {
    url: env.DATABASE_URI,
  },
});

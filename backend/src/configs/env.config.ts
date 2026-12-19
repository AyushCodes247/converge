import dotenv from "dotenv";
import { z } from "zod/v4";

dotenv.config();

const envSchema = z.object({
  // APPLICATION PORT
  PORT: z.coerce.number().int().positive().default(3000),

  // ALLOWED CORS ORIGIN
  CORS_ORIGIN: z.string().min(1),

  // Postgresql
  DATABASE_URI: z.string().min(1),

  // Application Environment
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  // JSONWEBTOKEN (JWT) Authentication
  JWT_ACCESS: z.string().min(1),
  JWT_REFRESH: z.string().min(1),

  // Redis
  REDIS_HOST: z.string().min(1).default("127.0.0.1"),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().default(""),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Invalid environment variables:");
  console.error(z.treeifyError(parsedEnv.error));
  process.exit(1);
}

export type ENV = z.infer<typeof envSchema>;

const env: ENV = parsedEnv.data;

export default env;

import dotenv from "dotenv";
import { z } from "zod/v4";

dotenv.config();

const envSchema = z.object({
  // APPLICATION PORT
  PORT: z.coerce.number().int().positive().default(3000),

  // ALLOWED CORS ORIGIN
  CORS_ORIGIN: z.string().min(1),

  // POSTGRESQL
  DATABASE_URI: z.string().min(1),

  // APPLICATION ENVIRONMENT
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  // JSONWEBTOKEN (JWT) AUTHENTICATION
  JWT_ACCESS: z.string().min(1),
  JWT_REFRESH: z.string().min(1),

  // REDIS
  REDIS_HOST: z.string().min(1).default("127.0.0.1"),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().default(""),

  // SMTP CONFIGURATION
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_SECURE: z.enum(["true", "false"]).transform((value) => value === "true"),
  SMTP_USER: z.string().min(1),
  SMTP_PASSWORD: z.string().min(1),

  // MAIL CONFIGURATION
  MAIL_USER: z.string().email(),

  // GOOGLE OAUTH CREDENTIALS
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_CALLBACK_URL: z.string().url(),

  // GITHUB OAUTH CREDENTIALS
  GITHUB_CLIENT_ID: z.string().min(1),
  GITHUB_CLIENT_SECRET: z.string().min(1),
  GITHUB_CALLBACK_URL: z.string().url(),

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

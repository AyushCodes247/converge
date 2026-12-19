import { Redis } from "ioredis";
import env from "./env.config.js";

const redis = new Redis({
  host: env.REDIS_HOST,
  password: env.REDIS_PASSWORD,
  port: env.REDIS_PORT,

  lazyConnect: true,

  maxRetriesPerRequest: 3,

  enableReadyCheck: true,

  maxLoadingRetryTime: 1_000,

  retryStrategy(times: number): number | null {
    const delay = Math.min(times * 500, 5_000);

    console.warn(`Redis reconnect attempt #${times}. Retrying in ${delay}ms.`);

    return delay;
  },
});

redis.on("connect", (): void => {
  console.info("Redis connected successfully.");
});

redis.on("ready", (): void => {
  console.info("Redis is ready.");
});

redis.on("reconnecting", (delay: number): void => {
  console.warn(`Redis reconnecting in ${delay}ms.`);
});

redis.on("end", (): void => {
  console.warn("Redis connection closed.");
});

redis.on("error", (error: Error): void => {
  console.error(`Redis error: ${error.message}`);
});

export default redis;

import app from "@/app.js";
import http from "http";
import env from "@configs/env.config.js";
import redis from "@configs/redis.config.js";

const server = http.createServer(app);

async function startServer() {
  try {
    try {
      await redis.connect();
      console.info("Redis connected successfully.");
    } catch (error) {
      console.error("Redis unavailable. Starting server without Redis.");
    }

    server.listen(env.PORT, () => {
      console.info(`Server is running on PORT NO.: ${env.PORT}`);
    });
  } catch (error) {
    console.error("Critical database connection failed.");
    process.exit(1);
  }
}

startServer();

import app from "@/app.js";
import http from "node:http";
import process from "node:process";
import env from "@configs/env.config.js";
import redis from "@configs/redis.config.js";
import initializeSocket from "@ws/index.js";
import {
  startLoadShedding,
  stopLoadShedding,
} from "@/load-shedding/runtime.js";

const server = http.createServer(app);

const io = initializeSocket(server);

let isShuttingDown = false;

async function startServer(): Promise<void> {
  try {
    try {
      await redis.connect();
      console.info("Redis connected successfully.");
    } catch (error) {
      console.error("Redis unavailable. Starting server without Redis.", error);
    }

    startLoadShedding();

    server.listen(env.PORT, () => {
      console.info(`Server is running on PORT NO.: ${env.PORT}`);
      console.info("Resource-based load shedding initialized.");
      console.info("Socket.IO server initialized.");
    });
  } catch (error) {
    console.error("Critical server initialization failed.", error);

    stopLoadShedding();
    io.close();
    process.exit(1);
  }
}

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.info(`${signal} received. Starting graceful shutdown...`);

  stopLoadShedding();

  await new Promise<void>((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }

    server.close((error) => {
      if (error) {
        console.error("Error while closing HTTP server:", error);
      }

      resolve();
    });
  });

  if (redis.status === "ready") {
    try {
      await redis.quit();
      console.info("Redis disconnected successfully.");
    } catch (error) {
      console.error("Error while disconnecting Redis:", error);
    }
  }

  console.info("Graceful shutdown completed.");
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

void startServer();

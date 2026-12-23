import { Server } from "socket.io";
import type { Server as HttpServer } from "node:http";
import env from "@configs/env.config.js";

const allowedOrigins = env.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const initializeSocket = (httpServer: HttpServer): Server => {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin)) {
          cb(null, true);
          return;
        }

        cb(new Error("Not allowed by CORS"));
      },

      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  return io;
};

export default initializeSocket;

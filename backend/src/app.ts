import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import env from "@configs/env.config.js";
import globalErrorHandler from "@middlewares/error.middleware.js";
import router from "@routes/index.route.js";
import {
  loadSheddingConfig,
  loadSheddingMiddleware,
} from "@/load-shedding/index.js";
import {
  loadSheddingController,
  resourceMonitor,
} from "@/load-shedding/runtime.js";
import passport from "@configs/passport.config.js";

const app: Express = express();

const allowedOrigins = env.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error("Not allowed by CORS"));
    },

    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true,
  }),
);

app.use(helmet());

app.use(
  helmet.hsts({
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  }),
);

app.use(
  loadSheddingMiddleware({
    monitor: resourceMonitor,
    controller: loadSheddingController,
    config: loadSheddingConfig,
  }),
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use(passport.initialize());

app.use("/api/v1", router);

app.use(globalErrorHandler);

export default app;

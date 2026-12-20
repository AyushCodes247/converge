import type { NextFunction, Request, Response } from "express";

import type { ResourceMonitor } from "./resource-monitor.js";
import type { LoadSheddingController } from "./load-shedding.controller.js";
import type { LoadSheddingConfig } from "./load-shedding.types.js";

export interface LoadSheddingMiddlewareOptions {
  monitor: ResourceMonitor;
  controller: LoadSheddingController;
  config: LoadSheddingConfig;
}

const HEALTH_PATHS = new Set([
  "/health",
  "/live",
  "/health/live",
  "/api/v1/health",
  "/api/v1/live",
  "/api/v1/health/live",
]);

export function loadSheddingMiddleware({
  monitor,
  controller,
  config,
}: LoadSheddingMiddlewareOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (HEALTH_PATHS.has(req.path)) {
      next();
      return;
    }

    const snapshot = monitor.getLatestSnapshot();

    if (!snapshot) {
      res.status(503).json({
        success: false,
        message: "Service temporarily unavailable.",
        error: {
          code: "RESOURCE_MONITOR_UNAVAILABLE",
          details: "Resource monitoring data is unavailable.",
        },
      });
      return;
    }

    const snapshotAge = Date.now() - snapshot.sampledAt;

    if (snapshotAge < 0 || snapshotAge > config.maxSnapshotAgeMs) {
      res.status(503).json({
        success: false,
        message: "Service temporarily unavailable.",
        error: {
          code: "RESOURCE_SNAPSHOT_STALE",
          details: "Resource monitoring data is outdated.",
        },
      });
      return;
    }

    const status = controller.getStatus(snapshot);

    if (status.state === "OVERLOADED") {
      res.status(503).json({
        success: false,
        message: "Server is temporarily overloaded. Please try again later.",
        error: {
          code: "SERVER_OVERLOADED",
          details: status.reasons,
        },
      });
      return;
    }

    if (status.state === "DEGRADED") {
      res.status(503).json({
        success: false,
        message: "Service is experiencing high load. Please try again later.",
        error: {
          code: "SERVER_DEGRADED",
          details: status.reasons,
        },
      });
      return;
    }

    next();
  };
}

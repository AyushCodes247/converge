import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { NextFunction, Request, Response } from "express";

import { loadSheddingMiddleware } from "../../load-shedding/load-shedding.middleware.js";
import type { ResourceMonitor } from "../../load-shedding/resource-monitor.js";
import type { LoadSheddingController } from "../../load-shedding/load-shedding.controller.js";
import type {
  LoadSheddingConfig,
  LoadSheddingStatus,
  ResourceSnapshot,
} from "../../load-shedding/load-shedding.types.js";

const testConfig: LoadSheddingConfig = {
  samplingIntervalMs: 1_000,
  degradationSamples: 3,
  overloadSamples: 2,
  recoverySamples: 5,
  maxSnapshotAgeMs: 5_000,
  rssMemoryBudgetBytes: 512 * 1024 * 1024,
  thresholds: {
    cpuUsagePercent: { degraded: 75, overloaded: 90, recovery: 60 },
    rssUsagePercent: { degraded: 75, overloaded: 90, recovery: 60 },
    heapUsagePercent: { degraded: 75, overloaded: 90, recovery: 60 },
    eventLoopDelayP95Ms: { degraded: 100, overloaded: 250, recovery: 50 },
  },
};

const createSnapshot = (): ResourceSnapshot => ({
  cpuUsagePercent: 30,
  rssBytes: 100 * 1024 * 1024,
  rssUsagePercent: 20,
  heapUsedBytes: 50 * 1024 * 1024,
  heapLimitBytes: 256 * 1024 * 1024,
  heapUsagePercent: 20,
  eventLoopDelayP95Ms: 10,
  sampledAt: Date.now(),
});

const createStatus = (
  state: LoadSheddingStatus["state"],
): LoadSheddingStatus => ({
  state,
  snapshot: createSnapshot(),
  reasons: state === "NORMAL" ? [] : [`${state}: Resource pressure detected.`],
  stateChangedAt: Date.now(),
});

describe("loadSheddingMiddleware", () => {
  let monitor: {
    getLatestSnapshot: ReturnType<typeof jest.fn>;
  };

  let controller: {
    getStatus: ReturnType<typeof jest.fn>;
  };

  let response: {
    status: ReturnType<typeof jest.fn>;
    json: ReturnType<typeof jest.fn>;
  };

  let next: ReturnType<typeof jest.fn>;

  beforeEach(() => {
    monitor = {
      getLatestSnapshot: jest.fn(),
    };

    controller = {
      getStatus: jest.fn(),
    };

    response = {
      status: jest.fn(),
      json: jest.fn(),
    };

    response.status.mockReturnValue(response);
    response.json.mockReturnValue(response);

    next = jest.fn();
  });

  const executeMiddleware = (path = "/api/v1/users"): void => {
    const req = { path } as Request;

    const middleware = loadSheddingMiddleware({
      monitor: monitor as unknown as ResourceMonitor,
      controller: controller as unknown as LoadSheddingController,
      config: testConfig,
    });

    middleware(req, response as unknown as Response, next as NextFunction);
  };

  it("should allow requests when the server is NORMAL", () => {
    monitor.getLatestSnapshot.mockReturnValue(createSnapshot());
    controller.getStatus.mockReturnValue(createStatus("NORMAL"));

    executeMiddleware();

    expect(next).toHaveBeenCalledTimes(1);
    expect(response.status).not.toHaveBeenCalled();
  });

  it("should reject requests when the server is DEGRADED", () => {
    monitor.getLatestSnapshot.mockReturnValue(createSnapshot());
    controller.getStatus.mockReturnValue(createStatus("DEGRADED"));

    executeMiddleware();

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({ code: "SERVER_DEGRADED" }),
      }),
    );
    expect(next).not.toHaveBeenCalled();
  });

  it("should reject requests when the server is OVERLOADED", () => {
    monitor.getLatestSnapshot.mockReturnValue(createSnapshot());
    controller.getStatus.mockReturnValue(createStatus("OVERLOADED"));

    executeMiddleware();

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({ code: "SERVER_OVERLOADED" }),
      }),
    );
    expect(next).not.toHaveBeenCalled();
  });

  it("should reject requests when the resource snapshot is unavailable", () => {
    monitor.getLatestSnapshot.mockReturnValue(null);

    executeMiddleware();

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: "RESOURCE_MONITOR_UNAVAILABLE",
        }),
      }),
    );
    expect(controller.getStatus).not.toHaveBeenCalled();
  });

  it("should reject requests when the resource snapshot is stale", () => {
    const snapshot = createSnapshot();
    snapshot.sampledAt = Date.now() - testConfig.maxSnapshotAgeMs - 1;

    monitor.getLatestSnapshot.mockReturnValue(snapshot);

    executeMiddleware();

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: "RESOURCE_SNAPSHOT_STALE",
        }),
      }),
    );
    expect(controller.getStatus).not.toHaveBeenCalled();
  });

  it("should reject snapshots with a future timestamp", () => {
    const snapshot = createSnapshot();
    snapshot.sampledAt = Date.now() + 1_000;

    monitor.getLatestSnapshot.mockReturnValue(snapshot);

    executeMiddleware();

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({
          code: "RESOURCE_SNAPSHOT_STALE",
        }),
      }),
    );
  });

  const healthPaths = [
    "/health",
    "/live",
    "/health/live",
    "/api/v1/health",
    "/api/v1/live",
    "/api/v1/health/live",
  ];

  for (const path of healthPaths) {
    it(`should bypass load shedding for ${path}`, () => {
      executeMiddleware(path);

      expect(next).toHaveBeenCalledTimes(1);
      expect(monitor.getLatestSnapshot).not.toHaveBeenCalled();
      expect(controller.getStatus).not.toHaveBeenCalled();
    });
  }
});

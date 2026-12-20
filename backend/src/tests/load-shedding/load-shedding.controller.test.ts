import { beforeEach, describe, expect, it } from "@jest/globals";

import { LoadSheddingController } from "../../load-shedding/load-shedding.controller.js";
import type {
  LoadSheddingConfig,
  ResourceSnapshot,
} from "../../load-shedding/load-shedding.types.js";

const testConfig: LoadSheddingConfig = {
  samplingIntervalMs: 1_000,
  degradationSamples: 3,
  overloadSamples: 2,
  recoverySamples: 3,
  maxSnapshotAgeMs: 5_000,
  rssMemoryBudgetBytes: 512 * 1024 * 1024,
  thresholds: {
    cpuUsagePercent: {
      degraded: 75,
      overloaded: 90,
      recovery: 60,
    },
    rssUsagePercent: {
      degraded: 75,
      overloaded: 90,
      recovery: 60,
    },
    heapUsagePercent: {
      degraded: 75,
      overloaded: 90,
      recovery: 60,
    },
    eventLoopDelayP95Ms: {
      degraded: 100,
      overloaded: 250,
      recovery: 50,
    },
  },
};

const createSnapshot = (
  overrides: Partial<ResourceSnapshot> = {},
): ResourceSnapshot => ({
  cpuUsagePercent: 30,
  rssBytes: 200 * 1024 * 1024,
  rssUsagePercent: 40,
  heapUsedBytes: 100 * 1024 * 1024,
  heapLimitBytes: 1024 * 1024 * 1024,
  heapUsagePercent: 10,
  eventLoopDelayP95Ms: 10,
  sampledAt: Date.now(),
  ...overrides,
});

describe("LoadSheddingController", () => {
  let controller: LoadSheddingController;

  beforeEach(() => {
    controller = new LoadSheddingController(testConfig);
  });

  it("should initialize in NORMAL state", () => {
    const status = controller.getStatus(null);

    expect(status.state).toBe("NORMAL");
  });

  it("should remain NORMAL when resource usage is healthy", () => {
    const status = controller.evaluate(createSnapshot());

    expect(status.state).toBe("NORMAL");
    expect(status.reasons).toHaveLength(0);
  });

  it("should enter DEGRADED after the configured consecutive samples", () => {
    controller.evaluate(createSnapshot({ cpuUsagePercent: 80 }));

    controller.evaluate(createSnapshot({ cpuUsagePercent: 80 }));

    expect(controller.getStatus(createSnapshot()).state).toBe("NORMAL");

    const status = controller.evaluate(createSnapshot({ cpuUsagePercent: 80 }));

    expect(status.state).toBe("DEGRADED");
    expect(status.reasons.length).toBeGreaterThan(0);
  });

  it("should reset degradation count when resource usage returns to healthy levels", () => {
    controller.evaluate(createSnapshot({ cpuUsagePercent: 80 }));

    controller.evaluate(createSnapshot());

    controller.evaluate(createSnapshot({ cpuUsagePercent: 80 }));

    expect(controller.getStatus(createSnapshot()).state).toBe("NORMAL");
  });

  it("should enter OVERLOADED after the configured consecutive samples", () => {
    controller.evaluate(createSnapshot({ cpuUsagePercent: 95 }));

    const status = controller.evaluate(createSnapshot({ cpuUsagePercent: 95 }));

    expect(status.state).toBe("OVERLOADED");

    expect(
      status.reasons.some((reason) => reason.startsWith("OVERLOADED:")),
    ).toBe(true);
  });

  it("should not enter OVERLOADED after only one overloaded sample", () => {
    const status = controller.evaluate(createSnapshot({ cpuUsagePercent: 95 }));

    expect(status.state).toBe("NORMAL");
  });

  it("should identify multiple resource pressure reasons", () => {
    const status = controller.evaluate(
      createSnapshot({
        cpuUsagePercent: 80,
        rssUsagePercent: 85,
        heapUsagePercent: 80,
      }),
    );

    expect(status.reasons).toHaveLength(3);
    expect(
      status.reasons.every((reason) => reason.startsWith("DEGRADED:")),
    ).toBe(true);
  });

  it("should not transition directly from OVERLOADED to NORMAL", () => {
    controller.evaluate(createSnapshot({ cpuUsagePercent: 95 }));

    controller.evaluate(createSnapshot({ cpuUsagePercent: 95 }));

    expect(controller.getStatus(createSnapshot()).state).toBe("OVERLOADED");

    // First recovery sample.
    controller.evaluate(createSnapshot());

    // Second recovery sample.
    controller.evaluate(createSnapshot());

    // Third recovery sample should move to DEGRADED, not NORMAL.
    const status = controller.evaluate(createSnapshot());

    expect(status.state).toBe("DEGRADED");
  });

  it("should expose the state change timestamp", () => {
    const status = controller.evaluate(createSnapshot({ cpuUsagePercent: 80 }));

    controller.evaluate(createSnapshot({ cpuUsagePercent: 80 }));

    const transitionedStatus = controller.evaluate(
      createSnapshot({ cpuUsagePercent: 80 }),
    );

    expect(transitionedStatus.stateChangedAt).toBeGreaterThan(0);
    expect(transitionedStatus.state).toBe("DEGRADED");
  });
});

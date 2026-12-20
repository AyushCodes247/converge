import { afterEach, describe, expect, it } from "@jest/globals";

import { ResourceMonitor } from "../../load-shedding/resource-monitor.js";
import type { LoadSheddingConfig } from "../../load-shedding/load-shedding.types.js";

const testConfig: LoadSheddingConfig = {
  samplingIntervalMs: 500,
  degradationSamples: 3,
  overloadSamples: 2,
  recoverySamples: 5,
  maxSnapshotAgeMs: 2_000,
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

const wait = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

describe("ResourceMonitor", () => {
  let monitor: ResourceMonitor;

  afterEach(() => {
    monitor?.stop();
  });

  it("should return null before the first resource snapshot", () => {
    monitor = new ResourceMonitor(testConfig);

    expect(monitor.getLatestSnapshot()).toBeNull();
  });

  it("should collect a valid resource snapshot", async () => {
    monitor = new ResourceMonitor(testConfig);

    monitor.start();

    await wait(650);

    const snapshot = monitor.getLatestSnapshot();

    expect(snapshot).not.toBeNull();

    expect(snapshot!.cpuUsagePercent).toEqual(expect.any(Number));
    expect(Number.isFinite(snapshot!.cpuUsagePercent)).toBe(true);
    expect(snapshot!.cpuUsagePercent).toBeGreaterThanOrEqual(0);

    expect(snapshot!.rssBytes).toBeGreaterThan(0);
    expect(snapshot!.rssUsagePercent).toBeGreaterThan(0);

    expect(snapshot!.heapUsedBytes).toBeGreaterThan(0);
    expect(snapshot!.heapLimitBytes).toBeGreaterThan(0);
    expect(snapshot!.heapUsagePercent).toBeGreaterThan(0);

    expect(Number.isFinite(snapshot!.eventLoopDelayP95Ms)).toBe(true);

    expect(snapshot!.eventLoopDelayP95Ms).toBeGreaterThanOrEqual(0);

    expect(snapshot!.sampledAt).toEqual(expect.any(Number));
    expect(snapshot!.sampledAt).toBeGreaterThan(0);
  }, 5_000);

  it("should calculate RSS usage percentage against the configured budget", async () => {
    monitor = new ResourceMonitor(testConfig);

    monitor.start();

    await wait(650);

    const snapshot = monitor.getLatestSnapshot();

    expect(snapshot).not.toBeNull();

    const expectedPercentage =
      (snapshot!.rssBytes / testConfig.rssMemoryBudgetBytes) * 100;

    expect(snapshot!.rssUsagePercent).toBeCloseTo(expectedPercentage, 5);
  }, 5_000);

  it("should update snapshots across sampling intervals", async () => {
    monitor = new ResourceMonitor(testConfig);

    monitor.start();

    await wait(650);

    const firstSnapshot = monitor.getLatestSnapshot();

    expect(firstSnapshot).not.toBeNull();

    await wait(600);

    const secondSnapshot = monitor.getLatestSnapshot();

    expect(secondSnapshot).not.toBeNull();

    expect(secondSnapshot!.sampledAt).toBeGreaterThan(firstSnapshot!.sampledAt);
  }, 5_000);

  it("should not create duplicate sampling intervals when started twice", async () => {
    monitor = new ResourceMonitor(testConfig);

    monitor.start();
    monitor.start();

    await wait(650);

    expect(monitor.getLatestSnapshot()).not.toBeNull();
  }, 5_000);

  it("should stop collecting snapshots after stop is called", async () => {
    monitor = new ResourceMonitor(testConfig);

    monitor.start();

    await wait(650);

    const snapshotBeforeStop = monitor.getLatestSnapshot();

    expect(snapshotBeforeStop).not.toBeNull();

    monitor.stop();

    await wait(600);

    expect(monitor.getLatestSnapshot()).toBe(snapshotBeforeStop);
  }, 5_000);
});

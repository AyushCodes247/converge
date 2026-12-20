import { availableParallelism } from "node:os";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { cpuUsage, memoryUsage, hrtime } from "node:process";
import { getHeapStatistics } from "node:v8";

import type {
  LoadSheddingConfig,
  ResourceSnapshot,
} from "./load-shedding.types.js";

export class ResourceMonitor {
  private interval: NodeJS.Timeout | null = null;

  private latestSnapshot: ResourceSnapshot | null = null;

  private eventLoopHistogram: ReturnType<typeof monitorEventLoopDelay> | null =
    null;

  private previousCpuUsage = cpuUsage();

  private previousSampleTime = hrtime.bigint();

  private readonly cpuCoreCount = availableParallelism();

  private onSnapshot: ((snapshot: ResourceSnapshot) => void) | undefined;

  constructor(private readonly config: LoadSheddingConfig) {}

  start(onSnapshot?: (snapshot: ResourceSnapshot) => void): void {
    this.onSnapshot = onSnapshot;

    if (this.interval) {
      return;
    }

    this.previousCpuUsage = cpuUsage();
    this.previousSampleTime = hrtime.bigint();

    this.eventLoopHistogram = monitorEventLoopDelay({
      resolution: 20,
    });

    this.eventLoopHistogram.enable();

    this.interval = setInterval(
      () => this.collectSnapshot(),
      this.config.samplingIntervalMs,
    );

    this.interval.unref();
  }

  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }

    this.eventLoopHistogram?.disable();
    this.eventLoopHistogram = null;
    this.onSnapshot = undefined;
  }

  getLatestSnapshot(): ResourceSnapshot | null {
    return this.latestSnapshot;
  }

  private collectSnapshot(): void {
    const currentTime = hrtime.bigint();
    const elapsedNs = currentTime - this.previousSampleTime;

    if (elapsedNs <= 0n) {
      return;
    }

    const currentCpuUsage = cpuUsage();

    const cpuUserDelta = currentCpuUsage.user - this.previousCpuUsage.user;

    const cpuSystemDelta =
      currentCpuUsage.system - this.previousCpuUsage.system;

    const cpuTimeMicros = cpuUserDelta + cpuSystemDelta;
    const elapsedMicros = Number(elapsedNs) / 1_000;

    const cpuUsagePercent =
      (cpuTimeMicros / elapsedMicros / this.cpuCoreCount) * 100;

    this.previousCpuUsage = currentCpuUsage;
    this.previousSampleTime = currentTime;

    const memory = memoryUsage();
    const heapStatistics = getHeapStatistics();

    const heapLimitBytes = heapStatistics.heap_size_limit;

    const rssUsagePercent =
      (memory.rss / this.config.rssMemoryBudgetBytes) * 100;

    const heapUsagePercent =
      heapLimitBytes > 0 ? (memory.heapUsed / heapLimitBytes) * 100 : 0;

    const eventLoopDelayNs = this.eventLoopHistogram?.percentile(95) ?? 0;

    const eventLoopDelayP95Ms = Number.isFinite(eventLoopDelayNs)
      ? eventLoopDelayNs / 1_000_000
      : 0;

    this.eventLoopHistogram?.reset();

    const snapshot: ResourceSnapshot = {
      cpuUsagePercent: Math.min(100, Math.max(0, cpuUsagePercent)),
      rssBytes: memory.rss,
      rssUsagePercent: Math.max(0, rssUsagePercent),
      heapUsedBytes: memory.heapUsed,
      heapLimitBytes,
      heapUsagePercent: Math.max(0, heapUsagePercent),
      eventLoopDelayP95Ms: Math.max(0, eventLoopDelayP95Ms),
      sampledAt: Date.now(),
    };

    this.latestSnapshot = snapshot;

    this.onSnapshot?.(snapshot);
  }
}

export type LoadSheddingState = "NORMAL" | "DEGRADED" | "OVERLOADED";

export interface ResourceSnapshot {
  cpuUsagePercent: number;
  rssBytes: number;
  rssUsagePercent: number;
  heapUsedBytes: number;
  heapLimitBytes: number;
  heapUsagePercent: number;
  eventLoopDelayP95Ms: number;
  sampledAt: number;
}

export interface ResourceThresholds {
  cpuUsagePercent: {
    degraded: number;
    overloaded: number;
    recovery: number;
  };

  rssUsagePercent: {
    degraded: number;
    overloaded: number;
    recovery: number;
  };

  heapUsagePercent: {
    degraded: number;
    overloaded: number;
    recovery: number;
  };

  eventLoopDelayP95Ms: {
    degraded: number;
    overloaded: number;
    recovery: number;
  };
}

export interface LoadSheddingConfig {
  samplingIntervalMs: number;
  degradationSamples: number;
  overloadSamples: number;
  recoverySamples: number;
  maxSnapshotAgeMs: number;
  rssMemoryBudgetBytes: number;
  thresholds: ResourceThresholds;
}

export interface LoadSheddingStatus {
  state: LoadSheddingState;
  snapshot: ResourceSnapshot | null;
  reasons: string[];
  stateChangedAt: number;
}

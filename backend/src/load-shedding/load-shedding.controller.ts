import type {
  LoadSheddingConfig,
  LoadSheddingState,
  LoadSheddingStatus,
  ResourceSnapshot,
} from "./load-shedding.types.js";

export class LoadSheddingController {
  private state: LoadSheddingState = "NORMAL";

  private degradationCount = 0;
  private overloadCount = 0;
  private recoveryCount = 0;

  private stateChangedAt = Date.now();

  constructor(private readonly config: LoadSheddingConfig) {}

  evaluate(snapshot: ResourceSnapshot): LoadSheddingStatus {
    const reasons = this.getResourcePressureReasons(snapshot);

    const isOverloaded = reasons.some((reason) =>
      reason.startsWith("OVERLOADED:"),
    );

    const isDegraded = reasons.length > 0;

    if (isOverloaded) {
      this.overloadCount++;
      this.degradationCount++;
      this.recoveryCount = 0;

      if (this.overloadCount >= this.config.overloadSamples) {
        this.transitionTo("OVERLOADED");
      }
    } else if (isDegraded) {
      this.degradationCount++;
      this.overloadCount = 0;
      this.recoveryCount = 0;

      if (
        this.degradationCount >= this.config.degradationSamples &&
        this.state === "NORMAL"
      ) {
        this.transitionTo("DEGRADED");
      }
    } else {
      this.degradationCount = 0;
      this.overloadCount = 0;

      if (this.state !== "NORMAL" && this.isBelowRecoveryThreshold(snapshot)) {
        this.recoveryCount++;

        if (this.recoveryCount >= this.config.recoverySamples) {
          if (this.state === "OVERLOADED") {
            this.transitionTo("DEGRADED");
          } else if (this.state === "DEGRADED") {
            this.transitionTo("NORMAL");
          }

          this.recoveryCount = 0;
        }
      } else {
        this.recoveryCount = 0;
      }
    }

    return {
      state: this.state,
      snapshot,
      reasons,
      stateChangedAt: this.stateChangedAt,
    };
  }

  getStatus(snapshot: ResourceSnapshot | null): LoadSheddingStatus {
    return {
      state: this.state,
      snapshot,
      reasons: snapshot
        ? this.getResourcePressureReasons(snapshot)
        : ["Resource snapshot unavailable."],
      stateChangedAt: this.stateChangedAt,
    };
  }

  private getResourcePressureReasons(snapshot: ResourceSnapshot): string[] {
    const { thresholds } = this.config;
    const reasons: string[] = [];

    this.addThresholdReason(
      reasons,
      "CPU usage",
      snapshot.cpuUsagePercent,
      thresholds.cpuUsagePercent,
    );

    this.addThresholdReason(
      reasons,
      "RSS memory usage",
      snapshot.rssUsagePercent,
      thresholds.rssUsagePercent,
    );

    this.addThresholdReason(
      reasons,
      "Heap usage",
      snapshot.heapUsagePercent,
      thresholds.heapUsagePercent,
    );

    this.addThresholdReason(
      reasons,
      "Event loop delay p95",
      snapshot.eventLoopDelayP95Ms,
      thresholds.eventLoopDelayP95Ms,
    );

    return reasons;
  }

  private addThresholdReason(
    reasons: string[],
    resource: string,
    value: number,
    threshold: {
      degraded: number;
      overloaded: number;
      recovery: number;
    },
  ): void {
    if (value >= threshold.overloaded) {
      reasons.push(`OVERLOADED: ${resource} is ${value.toFixed(2)}.`);
    } else if (value >= threshold.degraded) {
      reasons.push(`DEGRADED: ${resource} is ${value.toFixed(2)}.`);
    }
  }

  private isBelowRecoveryThreshold(snapshot: ResourceSnapshot): boolean {
    const { thresholds } = this.config;

    return (
      snapshot.cpuUsagePercent < thresholds.cpuUsagePercent.recovery &&
      snapshot.rssUsagePercent < thresholds.rssUsagePercent.recovery &&
      snapshot.heapUsagePercent < thresholds.heapUsagePercent.recovery &&
      snapshot.eventLoopDelayP95Ms < thresholds.eventLoopDelayP95Ms.recovery
    );
  }

  private transitionTo(nextState: LoadSheddingState): void {
    if (this.state === nextState) return;

    this.state = nextState;
    this.stateChangedAt = Date.now();

    this.degradationCount = 0;
    this.overloadCount = 0;
  }
}

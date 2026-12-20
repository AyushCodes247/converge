import { z } from "zod";
import type { LoadSheddingConfig } from "./load-shedding.types.js";

const percentageThresholdSchema = z
  .object({
    degraded: z.number().min(1).max(100),
    overloaded: z.number().min(1).max(100),
    recovery: z.number().min(0).max(99),
  })
  .refine(
    (threshold) =>
      threshold.recovery < threshold.degraded &&
      threshold.degraded < threshold.overloaded,
    {
      message: "Thresholds must follow recovery < degraded < overloaded.",
    },
  );

const eventLoopThresholdSchema = z
  .object({
    degraded: z.number().positive(),
    overloaded: z.number().positive(),
    recovery: z.number().nonnegative(),
  })
  .refine(
    (threshold) =>
      threshold.recovery < threshold.degraded &&
      threshold.degraded < threshold.overloaded,
    {
      message: "Thresholds must follow recovery < degraded < overloaded.",
    },
  );

export const loadSheddingConfigSchema = z
  .object({
    samplingIntervalMs: z.number().int().min(500).max(10_000),

    degradationSamples: z.number().int().min(1).max(20),

    overloadSamples: z.number().int().min(1).max(20),

    recoverySamples: z.number().int().min(1).max(100),

    maxSnapshotAgeMs: z.number().int().positive(),

    rssMemoryBudgetBytes: z.number().int().positive(),

    thresholds: z.object({
      cpuUsagePercent: percentageThresholdSchema,

      rssUsagePercent: percentageThresholdSchema,

      heapUsagePercent: percentageThresholdSchema,

      eventLoopDelayP95Ms: eventLoopThresholdSchema,
    }),
  })
  .superRefine((config, ctx) => {
    if (config.maxSnapshotAgeMs <= config.samplingIntervalMs) {
      ctx.addIssue({
        code: "custom",
        path: ["maxSnapshotAgeMs"],
        message: "Snapshot age must exceed the sampling interval.",
      });
    }
  });

const defaultLoadSheddingConfig: LoadSheddingConfig = {
  samplingIntervalMs: 1_000,

  degradationSamples: 3,

  overloadSamples: 2,

  recoverySamples: 5,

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

export const loadSheddingConfig: LoadSheddingConfig =
  loadSheddingConfigSchema.parse(defaultLoadSheddingConfig);

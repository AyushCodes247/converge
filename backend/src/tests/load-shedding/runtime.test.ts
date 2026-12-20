import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";

import {
  startLoadShedding,
  stopLoadShedding,
  loadSheddingController,
  resourceMonitor,
} from "../../load-shedding/runtime.js";

describe("LoadSheddingRuntime", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    stopLoadShedding();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("should start resource monitoring", () => {
    const evaluateSpy = jest.spyOn(loadSheddingController, "evaluate");

    startLoadShedding();

    expect(resourceMonitor.getLatestSnapshot()).toBeNull();
    expect(evaluateSpy).not.toHaveBeenCalled();
  });

  it("should evaluate a snapshot after the sampling interval", () => {
    const evaluateSpy = jest.spyOn(loadSheddingController, "evaluate");

    startLoadShedding();

    jest.advanceTimersByTime(1_000);

    expect(resourceMonitor.getLatestSnapshot()).not.toBeNull();
    expect(evaluateSpy).toHaveBeenCalled();
  });

  it("should not create duplicate monitoring intervals", () => {
    const evaluateSpy = jest.spyOn(loadSheddingController, "evaluate");

    startLoadShedding();
    startLoadShedding();

    jest.advanceTimersByTime(1_000);

    expect(evaluateSpy).toHaveBeenCalledTimes(1);
  });

  it("should stop evaluating resource snapshots after shutdown", () => {
    const evaluateSpy = jest.spyOn(loadSheddingController, "evaluate");

    startLoadShedding();

    jest.advanceTimersByTime(1_000);

    expect(evaluateSpy).toHaveBeenCalledTimes(1);

    stopLoadShedding();

    jest.advanceTimersByTime(2_000);

    expect(evaluateSpy).toHaveBeenCalledTimes(1);
  });

  it("should allow monitoring to restart after shutdown", () => {
    const evaluateSpy = jest.spyOn(loadSheddingController, "evaluate");

    startLoadShedding();

    jest.advanceTimersByTime(1_000);

    expect(evaluateSpy).toHaveBeenCalledTimes(1);

    stopLoadShedding();

    startLoadShedding();

    jest.advanceTimersByTime(1_000);

    expect(evaluateSpy).toHaveBeenCalledTimes(2);
  });

  it("should not fail when stop is called multiple times", () => {
    startLoadShedding();

    expect(() => {
      stopLoadShedding();
      stopLoadShedding();
    }).not.toThrow();
  });

  it("should not fail when stop is called before startup", () => {
    expect(() => {
      stopLoadShedding();
    }).not.toThrow();
  });
});

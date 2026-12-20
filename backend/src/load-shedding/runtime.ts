import {
  loadSheddingConfig,
  LoadSheddingController,
  ResourceMonitor,
} from "./index.js";

const resourceMonitor = new ResourceMonitor(loadSheddingConfig);

const loadSheddingController = new LoadSheddingController(loadSheddingConfig);

let isRunning = false;

export function startLoadShedding(): void {
  if (isRunning) {
    return;
  }

  resourceMonitor.start((snapshot) => {
    loadSheddingController.evaluate(snapshot);
  });

  isRunning = true;
}

export function stopLoadShedding(): void {
  if (!isRunning) {
    return;
  }

  resourceMonitor.stop();

  isRunning = false;
}

export { resourceMonitor, loadSheddingController };

import { build } from "./build.js";
import { findApp, type IosApp } from "./find-app.js";
import * as simulator from "./simulator.js";

/** The user's app, open on Constellation's own simulator. */
export interface RunningApp {
  app: IosApp;
  bundleId: string;
  /** Writes a PNG of the screen to `file`. */
  screenshot(file: string): Promise<void>;
  /** Shuts the simulator down; the simulator is kept for the next run. */
  close(): Promise<void>;
}

/** Builds the app in `folder`, then installs and launches it on Constellation's simulator. */
export async function openApp(folder: string): Promise<RunningApp> {
  const app = await findApp(folder);
  const built = await build(app);
  const udid = await simulator.ownSimulator();
  try {
    await simulator.boot(udid);
    await simulator.installAndLaunch(udid, built.appPath, built.bundleId);
  } catch (error) {
    await simulator.shutdown(udid);
    throw error;
  }
  return {
    app,
    bundleId: built.bundleId,
    screenshot: (file) => simulator.screenshot(udid, file),
    close: () => simulator.shutdown(udid),
  };
}

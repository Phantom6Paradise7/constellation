import { readShowingScreen } from "@codual/constellation-code";
import { type ControllerName, controllerNameSchema } from "@codual/constellation-core";
import { attachDebugger, findAppProcess } from "@codual/constellation-explore";
import type { RunningApp } from "@codual/runner";

/** Whether the running app can be asked which view controller is on screen, and how. */
export type ViewControllers =
  | { kind: "asking"; ask(): Promise<ControllerName | undefined>; stop(): Promise<void> }
  | { kind: "unavailable"; reason: string };

/**
 * Attaches Apple's debugger to the app, so each screen can be tied to the view controller that shows it. Never
 * throws: exploring goes on without it.
 */
export async function askForViewControllers(
  app: Pick<RunningApp, "deviceId" | "appId">,
  signal?: AbortSignal,
): Promise<ViewControllers> {
  try {
    const processId = await findAppProcess(app.deviceId, app.appId, signal);
    if (processId === undefined) return { kind: "unavailable", reason: "The app isn't running." };
    const start = await attachDebugger(processId, signal === undefined ? {} : { signal });
    if (start.kind === "failed") return { kind: "unavailable", reason: start.reason };
    const { appDebugger } = start;
    return {
      kind: "asking",
      ask: async () => {
        const hierarchy = await appDebugger.printHierarchy();
        const screen = hierarchy === undefined ? undefined : readShowingScreen(hierarchy)?.screen;
        // A name the map can't hold, such as an empty one from garbled output, is left out rather than saved.
        return controllerNameSchema.safeParse(screen).data;
      },
      stop: () => appDebugger.detach(),
    };
  } catch (error) {
    return { kind: "unavailable", reason: error instanceof Error ? error.message : String(error) };
  }
}

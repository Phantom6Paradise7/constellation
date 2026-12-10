import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const LIST_TIMEOUT_MS = 15_000;

/** The process id of the app `appId` running on the simulator `deviceId`; undefined when it isn't running. */
export async function findAppProcess(
  deviceId: string,
  appId: string,
  signal?: AbortSignal,
): Promise<number | undefined> {
  const { stdout } = await run("xcrun", ["simctl", "spawn", deviceId, "launchctl", "list"], {
    encoding: "utf8",
    timeout: LIST_TIMEOUT_MS,
    ...(signal === undefined ? {} : { signal }),
  });
  return readAppProcess(stdout, appId);
}

/**
 * Reads the simulator's `launchctl list`, a line per job such as `40548	0	UIKitApplication:com.acme.notes[a308]`:
 * its process id ("-" when not running), last exit status and label.
 */
export function readAppProcess(jobs: string, appId: string): number | undefined {
  const appLabel = `UIKitApplication:${appId}[`;
  for (const job of jobs.split("\n")) {
    const [processId, , label] = job.split("\t");
    if (label?.startsWith(appLabel) && processId !== undefined && /^[1-9]\d{0,9}$/.test(processId)) {
      return Number(processId);
    }
  }
  return undefined;
}

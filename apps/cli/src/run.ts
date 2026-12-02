import path from "node:path";
import { parseArgs } from "node:util";
import { readSecretVariables } from "@codual/constellation-explore";
import { formatScreen } from "@codual/runner";
import { projectFolder } from "./folder.js";
import { runnerFor } from "./runner.js";

/** `constellation run`: opens the app in the folder on Constellation's simulator and prints what is on screen. */
export async function run(args: readonly string[]): Promise<void> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: { screenshot: { type: "string" } },
  });
  const folder = await projectFolder(positionals[0]);
  const runner = runnerFor(await readSecretVariables(folder));
  const stop = new AbortController();
  const interrupt = () => stop.abort(new Error("Stopped."));
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    process.stdout.write(`Building the app and opening it on ${runner.simulatorName}…\n`);
    const running = await runner.openApp(folder, { signal: stop.signal });
    try {
      process.stdout.write(`Opened ${running.bundleId} (scheme ${running.app.scheme}).\n\n`);
      process.stdout.write(`${formatScreen(await running.describeScreen())}\n\n`);
      if (values.screenshot !== undefined) {
        await running.screenshot(path.resolve(values.screenshot));
        process.stdout.write(`Saved a screenshot to ${values.screenshot}.\n`);
      }
    } finally {
      await running.close();
    }
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
}

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { MAP_FOLDER } from "@codual/constellation-core";
import { serveMap } from "@codual/constellation-server";
import { projectFolder } from "./folder.js";

const OPENERS: Readonly<Partial<Record<NodeJS.Platform, readonly string[]>>> = {
  darwin: ["open"],
  win32: ["cmd", "/c", "start", ""],
};
const DEFAULT_OPENER = ["xdg-open"];

/** `constellation map`: shows the project's map in the browser, from a local server, until Ctrl+C. */
export async function map(args: readonly string[]): Promise<void> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: { out: { type: "string" } },
  });
  const folder = await projectFolder(positionals[0]);
  const server = await serveMap({
    mapFolder: path.resolve(values.out ?? path.join(folder, MAP_FOLDER)),
    pageFolder: pageFolder(),
    port: 0,
  });
  process.stdout.write(`Showing the map at ${server.url}\nPress Ctrl+C to stop.\n`);
  openInBrowser(server.url);
  await new Promise<void>((resolve) => {
    const stop = () => {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      resolve();
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });
  await server.close();
}

function pageFolder(): string {
  const require = createRequire(import.meta.url);
  return path.join(path.dirname(require.resolve("@codual/constellation-web/package.json")), "dist");
}

function openInBrowser(url: string) {
  const [command = "", ...rest] = OPENERS[process.platform] ?? DEFAULT_OPENER;
  const opener = spawn(command, [...rest, url], { stdio: "ignore", detached: true });
  opener.on("error", () => process.stdout.write(`Open ${url} in your browser.\n`));
  opener.unref();
}

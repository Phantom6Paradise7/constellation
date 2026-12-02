import path from "node:path";
import { parseArgs } from "node:util";
import { checkProject, formatCheck } from "@codual/constellation-code";
import { MAP_FOLDER } from "@codual/constellation-core";
import { projectFolder } from "./folder.js";

/** `constellation check`: ties the map already in the folder to the app's code there, without exploring. */
export async function check(args: readonly string[]): Promise<void> {
  const { positionals, values } = parseArgs({
    args: [...args],
    allowPositionals: true,
    options: { out: { type: "string" } },
  });
  const folder = await projectFolder(positionals[0]);
  const mapFolder = path.resolve(values.out ?? path.join(folder, MAP_FOLDER));
  process.stdout.write(`${formatCheck(await checkProject(folder, mapFolder))}\n`);
}

import { stat } from "node:fs/promises";
import path from "node:path";

const NOT_THERE: ReadonlySet<unknown> = new Set(["ENOENT", "ENOTDIR"]);

/** The project folder a command was given, or else the current one, as a full path; fails when there's none there. */
export async function projectFolder(typed = "."): Promise<string> {
  const folder = path.resolve(typed);
  const isFolder = await stat(folder).then(
    (found) => found.isDirectory(),
    (error: unknown) => {
      if (error instanceof Error && "code" in error && NOT_THERE.has(error.code)) return false;
      throw new Error(`The folder at ${typed} can't be read. Check its permissions.`, { cause: error });
    },
  );
  if (!isFolder) throw new Error(`There's no folder at ${typed}.`);
  return folder;
}

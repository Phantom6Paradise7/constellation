import { readdir } from "node:fs/promises";
import path from "node:path";

/** Folders of built output or other people's code, never the app's own screens. */
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set([
  "build",
  "Carthage",
  "DerivedData",
  "node_modules",
  "Pods",
]);

/**
 * The Swift files in the folder and the folders inside it, relative to it and sorted. Hidden folders (such as
 * `.build` and Constellation's own `.constellation`) and those of built output or dependencies are skipped, and
 * so are links, so a link back up the folder can't loop. A folder inside it that can't be opened is left out.
 */
export async function listSwiftFiles(folder: string): Promise<string[]> {
  const files: string[] = [];
  const pending = [""];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    // A folder inside it that can't be opened is left out rather than failing the check; the folder itself can't be.
    const entries = await readdir(path.join(folder, next), { withFileTypes: true }).catch(
      (error: unknown) => {
        if (next === "") throw error;
        return [];
      },
    );
    for (const entry of entries) {
      const relative = path.join(next, entry.name);
      if (entry.isDirectory() && isAppFolder(entry.name)) pending.push(relative);
      if (entry.isFile() && entry.name.endsWith(".swift")) files.push(relative);
    }
  }
  return files.sort();
}

const isAppFolder = (name: string) => !name.startsWith(".") && !SKIPPED_FOLDERS.has(name);

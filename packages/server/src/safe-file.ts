import { constants } from "node:fs";
import { type FileHandle, open, realpath, stat } from "node:fs/promises";
import path from "node:path";

/**
 * The real path of the file inside `folder` at `urlPath` (a relative path as written in a URL), or undefined when
 * there is no such file, the path doesn't decode, or the path or a symbolic link on it leads outside the folder.
 */
export async function resolveInside(folder: string, urlPath: string): Promise<string | undefined> {
  const relative = decoded(urlPath);
  if (relative === undefined || !isPlainRelative(relative)) return undefined;
  try {
    const [root, file] = await Promise.all([realpath(folder), realpath(path.join(folder, relative))]);
    if (!file.startsWith(root + path.sep)) return undefined;
    return (await stat(file)).isFile() ? file : undefined;
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/** Opens a file without following a link that replaced it after it was checked; undefined when it's gone or a link. */
export async function openChecked(file: string): Promise<FileHandle | undefined> {
  try {
    return await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (error) {
    if (isMissing(error) || isLink(error)) return undefined;
    throw error;
  }
}

export const isMissing = (error: unknown) =>
  error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");

/** The error opening a symbolic link without following it gives. */
const isLink = (error: unknown) => error instanceof Error && "code" in error && error.code === "ELOOP";

const isPlainRelative = (relative: string) =>
  !relative.includes("\\") &&
  !relative.includes("\0") &&
  !path.isAbsolute(relative) &&
  relative.split("/").every((part) => part !== "" && part !== "." && part !== "..");

function decoded(urlPath: string): string | undefined {
  try {
    return decodeURIComponent(urlPath);
  } catch (error) {
    if (error instanceof URIError) return undefined;
    throw error;
  }
}

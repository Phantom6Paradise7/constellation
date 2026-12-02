import { homedir } from "node:os";
import path from "node:path";
import { createRunner, type Runner } from "@codual/runner";

/** Constellation's own folder for the user: its builds, and the token commands they allowed. */
export const cacheFolder = () =>
  process.env.CONSTELLATION_CACHE_DIR || path.join(homedir(), "Library", "Caches", "codual-constellation");

/** Constellation's own simulator and cache; CONSTELLATION_CACHE_DIR moves the cache. */
export function runnerFor(secretVariables: readonly string[]): Runner {
  return createRunner({ name: "Constellation", cacheDir: cacheFolder(), secretVariables });
}

import { createRunner, type Runner } from "@codual/runner";

/** Constellation's own simulator and cache; CONSTELLATION_CACHE_DIR moves the cache. */
export function runnerFor(secretVariables: readonly string[]): Runner {
  return createRunner({
    name: "Constellation",
    cacheDir: process.env.CONSTELLATION_CACHE_DIR || undefined,
    secretVariables,
  });
}

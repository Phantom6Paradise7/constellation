import { createRunner } from "@codual/runner";

/** Constellation's own simulator and cache; CONSTELLATION_CACHE_DIR moves the cache. */
export const runner = createRunner({
  name: "Constellation",
  cacheDir: process.env.CONSTELLATION_CACHE_DIR || undefined,
});

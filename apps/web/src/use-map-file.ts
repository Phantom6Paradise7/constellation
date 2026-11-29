import { parseMap } from "@codual/constellation-core";
import { ROUTES } from "@codual/constellation-server/routes";
import { useEffect, useState } from "react";
import { type MapModel, mapModel } from "./map-model.js";

const LOAD_TIMEOUT_MS = 10_000;
/** How many times a failed load is tried again, waiting this long, then twice as long each time. */
const RETRIES = 3;
const FIRST_RETRY_MS = 1_000;

export type MapFile =
  | { kind: "loading" }
  | { kind: "missing" }
  /** `isStale` once loading a newer version of the map failed, even after trying again. */
  | { kind: "ready"; model: MapModel; isStale: boolean }
  | { kind: "failed"; message: string };

/** The project's map, loaded again each time the server says the file changed; a failed load is tried again. */
export function useMapFile(): MapFile {
  const [file, setFile] = useState<MapFile>({ kind: "loading" });

  useEffect(() => {
    const stop = new AbortController();
    let latest = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt = 0) => {
      clearTimeout(retry);
      const request = attempt === 0 ? ++latest : latest;
      loadMap(stop.signal).then((loaded) => {
        if (request !== latest || stop.signal.aborted) return;
        if (loaded.kind === "failed" && attempt < RETRIES) {
          retry = setTimeout(() => load(attempt + 1), FIRST_RETRY_MS * 2 ** attempt);
          return;
        }
        setFile((shown) => keepShowing(shown, loaded));
      });
    };
    const loadAfresh = () => load();
    loadAfresh();
    const changes = new EventSource(ROUTES.events);
    changes.onmessage = loadAfresh;
    // After a dropped connection, so a change made while it was down still shows.
    changes.onopen = loadAfresh;
    return () => {
      stop.abort();
      clearTimeout(retry);
      changes.close();
    };
  }, []);
  return file;
}

async function loadMap(signal: AbortSignal): Promise<MapFile> {
  try {
    const response = await fetch(ROUTES.map, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)]),
    });
    if (response.status === 404) return { kind: "missing" };
    const text = await response.text();
    if (!response.ok) return { kind: "failed", message: text };
    return { kind: "ready", model: mapModel(parseMap(text)), isStale: false };
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return { kind: "failed", message: "The map took too long to load." };
    }
    return { kind: "failed", message: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * What to show after a load: the new result, unless it failed while a map is showing. A file caught mid-write or a
 * server briefly gone shouldn't blank a map that was fine; it stays, marked stale, and the next change loads it again.
 */
export const keepShowing = (shown: MapFile, loaded: MapFile): MapFile =>
  loaded.kind === "failed" && shown.kind === "ready" ? { ...shown, isStale: true } : loaded;

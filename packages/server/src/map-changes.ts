import { type Stats, unwatchFile, watchFile } from "node:fs";

// Polling sees a map file that appears later, in a folder that doesn't exist yet, and one replaced by a rename.
const POLL_MS = 500;

export interface MapChanges {
  /** Calls `listener` each time the map file is written, created or removed; returns the call that stops it. */
  subscribe(listener: () => void): () => void;
  close(): void;
}

export function watchMap(mapFile: string): MapChanges {
  const listeners = new Set<() => void>();
  const onStat = (current: Stats, previous: Stats) => {
    if (current.mtimeMs === previous.mtimeMs) return;
    for (const listener of listeners) listener();
  };
  watchFile(mapFile, { interval: POLL_MS }, onStat);
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      unwatchFile(mapFile, onStat);
      listeners.clear();
    },
  };
}

/** The paths the map page asks the local server for. */
export const ROUTES = {
  /** The map, checked against the map format; 404 when there is no map yet, 422 when it can't be read. */
  map: "/api/map",
  /** Server-sent events: a message each time the map file changes. */
  events: "/api/events",
  /** Files in the map's folder, by the path the map gives them, such as `images/<sha-256>.webp`. */
  mapFiles: "/map-files/",
} as const;

/** Where the page loads a file the map names, such as a state's image. */
export const mapFileUrl = (file: string) => `${ROUTES.mapFiles}${file}`;

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { MAP_FILE, parseMap } from "@codual/constellation-core";
import { z } from "zod";
import { type MapChanges, watchMap } from "./map-changes.js";
import { ROUTES } from "./routes.js";
import { openChecked, resolveInside } from "./safe-file.js";

const HOST = "127.0.0.1";
const ASSETS = "/assets/";
const NOT_FOUND = "Not found.";
// Only the format the map stores its images in; nothing that can carry script, such as SVG.
const MAP_FILE_TYPES: Readonly<Record<string, string>> = { ".webp": "image/webp" };
const PAGE_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
};
// The page loads only its own scripts, styles and images, and talks only to this server.
const CONTENT_POLICY =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export interface ServeMapOptions {
  /** The folder holding the map file and its images, such as the project's `.constellation`. */
  mapFolder: string;
  /** The built page: `index.html` and its `assets` folder. */
  pageFolder: string;
  /** 0 for any free port. */
  port: number;
}

export interface MapServer {
  url: string;
  close(): Promise<void>;
}

interface Context extends ServeMapOptions {
  changes: MapChanges;
}

/** Serves the map page, the map and its images on 127.0.0.1, and tells open pages when the map changes. */
export async function serveMap(options: ServeMapOptions): Promise<MapServer> {
  const context: Context = { ...options, changes: watchMap(path.join(options.mapFolder, MAP_FILE)) };
  const server = createServer((request, response) => {
    handle(request, response, context).catch((error: unknown) => fail(response, error));
  });
  try {
    context.port = await listen(server, options.port);
  } catch (error) {
    context.changes.close();
    throw error;
  }
  return {
    url: `http://${HOST}:${context.port}/`,
    close: () =>
      new Promise((resolve) => {
        context.changes.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

async function handle(request: IncomingMessage, response: ServerResponse, context: Context) {
  // Another site the browser has open can point its own name at 127.0.0.1; only this server's names are answered.
  const host = request.headers.host;
  if (host !== `${HOST}:${context.port}` && host !== `localhost:${context.port}`) {
    return sendText(response, 403, "Open the map from the link in your terminal.");
  }
  if (request.method !== "GET") return sendText(response, 405, "The map is read-only.");
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  if (pathname === "/") {
    const page = await resolveInside(context.pageFolder, "index.html");
    if (page === undefined) return sendText(response, 404, "The map page isn't built yet. Run pnpm build.");
    return sendFile(response, page, PAGE_TYPES, CONTENT_POLICY);
  }
  if (pathname === ROUTES.map) return sendMap(response, await resolveInside(context.mapFolder, MAP_FILE));
  if (pathname === ROUTES.events) return streamChanges(request, response, context.changes);
  if (pathname.startsWith(ASSETS)) {
    const file = await resolveInside(path.join(context.pageFolder, "assets"), pathname.slice(ASSETS.length));
    return sendFile(response, file, PAGE_TYPES);
  }
  if (pathname.startsWith(ROUTES.mapFiles)) {
    const file = await resolveInside(context.mapFolder, pathname.slice(ROUTES.mapFiles.length));
    return sendFile(response, file, MAP_FILE_TYPES);
  }
  return sendText(response, 404, NOT_FOUND);
}

/** Sends the map file, which is undefined when there's none in the map folder (a link out of it counts as none). */
async function sendMap(response: ServerResponse, mapFile: string | undefined) {
  const handle = mapFile === undefined ? undefined : await openChecked(mapFile);
  if (handle === undefined) return sendText(response, 404, "There's no map yet.");
  const text = await handle.readFile("utf8").finally(() => handle.close());
  let body: string;
  try {
    body = JSON.stringify(parseMap(text));
  } catch (error) {
    return sendText(response, 422, `The map file can't be read. ${problemOf(error)}`);
  }
  response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(body);
}

function problemOf(error: unknown): string {
  if (error instanceof z.ZodError) return z.prettifyError(error);
  // The parser's message quotes the file, which needn't be repeated back.
  if (error instanceof SyntaxError) return "It isn't valid JSON.";
  return error instanceof Error ? error.message : String(error);
}

function streamChanges(request: IncomingMessage, response: ServerResponse, changes: MapChanges) {
  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
  // A comment line, so the browser sees the stream open before the first change.
  response.write(": open\n\n");
  const stop = changes.subscribe(() => response.write("data: map\n\n"));
  // Whichever side ends the stream first.
  request.on("close", stop);
  response.on("close", stop);
}

async function sendFile(
  response: ServerResponse,
  file: string | undefined,
  types: Readonly<Record<string, string>>,
  contentPolicy?: string,
) {
  const type = file === undefined ? undefined : types[path.extname(file)];
  if (file === undefined || type === undefined) return sendText(response, 404, NOT_FOUND);
  const handle = await openChecked(file);
  if (handle === undefined) return sendText(response, 404, NOT_FOUND);
  response.writeHead(200, {
    "content-type": type,
    "x-content-type-options": "nosniff",
    ...(contentPolicy === undefined ? {} : { "content-security-policy": contentPolicy }),
  });
  await pipeline(handle.createReadStream(), response);
}

function sendText(response: ServerResponse, status: number, message: string) {
  response.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(message);
}

function fail(response: ServerResponse, error: unknown) {
  if (response.headersSent) {
    response.destroy();
    return;
  }
  // The page gets a plain message, since the error can name folders on this machine; the terminal gets the error.
  process.stderr.write(`${problemOf(error)}\n`);
  sendText(response, 500, "The map server couldn't answer that.");
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, HOST, () => {
      server.off("error", reject);
      resolve((server.address() as AddressInfo).port);
    });
  });
}
